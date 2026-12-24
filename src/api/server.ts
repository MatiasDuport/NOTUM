import { existsSync } from "node:fs";
import { join } from "node:path";
import helmet from "@fastify/helmet";
import multipart from "@fastify/multipart";
import estaticos from "@fastify/static";
import { sql } from "drizzle-orm";
import Fastify, { type FastifyInstance, LogController } from "fastify";
import { conectar } from "#db/contexto.ts";
import { type Catalogo, cargarCatalogo } from "#sdk/catalogo.ts";
import { crearClienteIA, probarClave } from "#sdk/claude.ts";
import { LIMITES } from "#sdk/paginas.ts";
import { crearAcceso, protegerRutas, type Ruta } from "./acceso.ts";
import { abrirAlmacen } from "./almacen.ts";
import type { Config } from "./config.ts";
import { ErrorApi, manejarError, sanear } from "./errores.ts";
import { rutasDesarrollador } from "./rutas/desarrollador.ts";
import { rutasNotario } from "./rutas/notario.ts";
import { rutasSesion } from "./rutas/sesion.ts";
import { rutasSolicitudes } from "./rutas/solicitudes.ts";
import { type CrearIA, crearTrabajos } from "./trabajos.ts";

const WEB = join(import.meta.dirname, "../../dist");

export type Servicios = ReturnType<typeof crearServicios>;
function crearServicios(config: Config, op: Opciones, avisar: (e: unknown, donde: string) => void) {
  const { bd, cerrar } = conectar(config.DATABASE_URL);
  const almacen = abrirAlmacen(config, config.S3_BUCKET);
  const copias = abrirAlmacen(config, config.S3_BUCKET_COPIAS);
  const catalogo = op.catalogo ?? cargarCatalogo();
  const llave = config.CLAVE_MAESTRA;
  const trabajos = crearTrabajos({
    bd,
    url: config.DATABASE_URL,
    almacen,
    catalogo,
    llave,
    crearIA: op.crearIA ?? crearClienteIA,
    avisar,
  });
  return {
    config,
    bd,
    almacen,
    copias,
    catalogo,
    llave,
    trabajos,
    acceso: crearAcceso(bd, llave),
    probarClave: op.probarClave ?? probarClave,
    cerrar,
  };
}

export type Opciones = {
  crearIA?: CrearIA;
  probarClave?: typeof probarClave;
  catalogo?: Catalogo;
  /** Sin registros en las pruebas; `destino` los recoge. */
  destino?: { write(linea: string): void };
};

export async function crearApp(
  config: Config,
  op: Opciones = {},
): Promise<{ app: FastifyInstance; servicios: Servicios & { rutas: Ruta[] } }> {
  const app = Fastify({
    // La petición completa no se anota: su dirección y su cuerpo pueden traer datos.
    logController: new LogController({ disableRequestLogging: true }),
    logger: { level: "info", ...(op.destino ? { stream: op.destino } : {}) },
    trustProxy: config.PROXY ?? false,
    bodyLimit: 2 * 1024 * 1024,
  });
  const servicios = crearServicios(config, op, (e, donde) =>
    app.log.error({ donde, error: sanear(e) }, "fallo"),
  );
  const { bd, almacen, trabajos } = servicios;

  app.setErrorHandler(manejarError);
  app.addHook("onResponse", (req, res, listo) => {
    const ruta = req.routeOptions.url;
    if (ruta?.startsWith("/api") && ruta !== "/api/salud")
      req.log.info({ metodo: req.method, ruta, estado: res.statusCode, ms: Math.round(res.elapsedTime) });
    listo();
  });
  await app.register(helmet, {
    contentSecurityPolicy: {
      useDefaults: false,
      directives: {
        defaultSrc: ["'none'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'"],
        // TipTap y las posiciones de los recortes ponen estilos en el elemento.
        styleSrcAttr: ["'unsafe-inline'"],
        imgSrc: ["'self'", "blob:"],
        fontSrc: ["'self'"],
        connectSrc: ["'self'"],
        manifestSrc: ["'self'"],
        baseUri: ["'none'"],
        formAction: ["'self'"],
        frameAncestors: ["'none'"],
      },
    },
    referrerPolicy: { policy: "no-referrer" },
  });
  await app.register(multipart, {
    limits: {
      fileSize: LIMITES.mb * 1024 * 1024,
      files: LIMITES.fotos + 1,
      fields: 2,
      parts: LIMITES.fotos + 3,
    },
  });
  const rutas = protegerRutas(app, bd);

  // Es pública: por mucho que la llamen, comprueba la base y los archivos una vez cada 10 segundos.
  let salud = { hasta: 0, prueba: Promise.resolve<unknown>(null) };
  app.get("/api/salud", { config: { roles: "nadie" } }, async () => {
    if (salud.hasta < Date.now())
      salud = {
        hasta: Date.now() + 10_000,
        prueba: Promise.all([bd.execute(sql`select 1`), almacen.responde()]),
      };
    await salud.prueba;
    return { bien: true };
  });
  rutasSesion(app, servicios);
  rutasSolicitudes(app, servicios);
  rutasNotario(app, servicios);
  rutasDesarrollador(app, servicios);

  const hayWeb = existsSync(join(WEB, "index.html"));
  if (hayWeb)
    await app.register(estaticos, {
      root: WEB,
      setHeaders: (res, ruta) =>
        res.header(
          "cache-control",
          /[\\/]assets[\\/]/.test(ruta) ? "public, max-age=31536000, immutable" : "no-cache",
        ),
    });
  app.setNotFoundHandler((req, res) => {
    // Las pantallas tienen dirección propia: todas son la misma página.
    if (hayWeb && req.method === "GET" && !req.url.startsWith("/api")) return res.sendFile("index.html");
    throw new ErrorApi(404, "no-existe", "No existe.");
  });

  app.addHook("onClose", async () => {
    await trabajos.detener();
    await servicios.cerrar();
    almacen.cerrar();
    servicios.copias.cerrar();
  });
  return { app, servicios: { ...servicios, rutas } };
}
