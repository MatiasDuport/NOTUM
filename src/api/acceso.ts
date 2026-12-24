// Usuarios y sesiones. Se consultan antes de saber la notaría, así que RLS no los cubre: solo este archivo los toca.
import { argon2, createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { and, count, eq, gt, lt, sql } from "drizzle-orm";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import type { BD, Tx } from "#db/contexto.ts";
import { notarias, sesiones, usuarios } from "#db/schema.ts";
import type { Enlace, PersonaVista, Rol } from "#shared/api.ts";
import { cifrar, descifrar } from "./cifrado.ts";
import { ErrorApi, noExiste } from "./errores.ts";
import { verificarTotp } from "./totp.ts";

export type Usuario = {
  id: string;
  nombre: string;
  rol: Rol;
  notariaId: string | null;
  notaria: string | null;
};

declare module "fastify" {
  interface FastifyRequest {
    usuario: Usuario | null;
  }
  interface FastifyContextConfig {
    /** Quiénes pueden usar la ruta; "nadie" = no pide sesión. Toda ruta de la API lo declara. */
    roles?: Rol[] | "nadie";
  }
}

const COOKIE = "__Host-notum";
const HORAS_SESION = 12;
const HORAS_ENLACE = 72;

// --- Claves ---------------------------------------------------------------------------------------

const derivar = promisify(argon2);
const ARGON = { parallelism: 1, tagLength: 32, memory: 19_456, passes: 2 };

export async function hashClave(clave: string): Promise<string> {
  const nonce = randomBytes(16);
  const h = await derivar("argon2id", { ...ARGON, message: clave, nonce });
  return `argon2id$${nonce.toString("base64url")}$${h.toString("base64url")}`;
}

async function esClave(clave: string, guardada: string): Promise<boolean> {
  const [, nonce = "", h = ""] = guardada.split("$");
  const bueno = Buffer.from(h, "base64url");
  const dado = await derivar("argon2id", {
    ...ARGON,
    message: clave,
    nonce: Buffer.from(nonce, "base64url"),
  });
  return bueno.length === dado.length && timingSafeEqual(bueno, dado);
}
/** Para tardar lo mismo cuando el correo no existe. */
const NINGUNA = hashClave(randomBytes(16).toString("hex"));

// --- Intentos -------------------------------------------------------------------------------------

const VENTANA = 15 * 60_000;
// shortcut: en memoria, vale mientras haya un solo proceso; con dos, llevarlo a PostgreSQL.
class Intentos {
  readonly #fallos = new Map<string, { n: number; hasta: number }>();
  /** Cuenta antes de comprobar: así varias peticiones a la vez no se saltan el límite. */
  contar(clave: string, maximo: number): void {
    const ahora = Date.now();
    if (this.#fallos.size > 10_000)
      for (const [k, f] of this.#fallos) if (f.hasta < ahora) this.#fallos.delete(k);
    const previo = this.#fallos.get(clave);
    const f = previo && previo.hasta > ahora ? previo : { n: 0, hasta: ahora + VENTANA };
    if (f.n >= maximo)
      throw new ErrorApi(429, "intentos", "Demasiados intentos. Espera 15 minutos y vuelve a probar.");
    f.n++;
    this.#fallos.set(clave, f);
  }
  olvidar(clave: string): void {
    this.#fallos.delete(clave);
  }
}

// --- Sesiones -------------------------------------------------------------------------------------

const hashToken = (t: string) => createHash("sha256").update(t).digest("base64url");
const enHoras = (h: number) => new Date(Date.now() + h * 3_600_000);

async function crearToken(bd: BD | Tx, usuarioId: string, tipo: "sesion" | "enlace"): Promise<Enlace> {
  const token = randomBytes(32).toString("base64url");
  const vence = enHoras(tipo === "sesion" ? HORAS_SESION : HORAS_ENLACE);
  await bd.insert(sesiones).values({ hash: hashToken(token), usuarioId, tipo, vence });
  return { token, vence: vence.toISOString() };
}

/** Un enlace de un solo uso para poner la clave. El anterior deja de servir. */
export async function crearEnlace(bd: BD | Tx, usuarioId: string): Promise<Enlace> {
  await bd.delete(sesiones).where(eq(sesiones.usuarioId, usuarioId));
  return crearToken(bd, usuarioId, "enlace");
}

const ponerCookie = (res: FastifyReply, token: string, segundos: number) =>
  res.header(
    "set-cookie",
    `${COOKIE}=${token}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${segundos}`,
  );
const leerCookie = (req: FastifyRequest): string | undefined =>
  req.headers.cookie
    ?.split(/;\s*/)
    .find((c) => c.startsWith(`${COOKIE}=`))
    ?.slice(COOKIE.length + 1);

const suspendida = () =>
  new ErrorApi(403, "suspendida", "El acceso de esta notaría está suspendido. Escribe a soporte de NOTUM.");

const fila = {
  id: usuarios.id,
  nombre: usuarios.nombre,
  rol: usuarios.rol,
  notariaId: usuarios.notariaId,
  notaria: sql<string | null>`${notarias.datos}->>'nombre'`,
  estado: notarias.estado,
};
const quien = ({ estado: _, ...u }: Usuario & { estado: string | null }): Usuario => u;

async function usuarioDe(bd: BD, token: string): Promise<Usuario | null> {
  const [u] = await bd
    .select(fila)
    .from(sesiones)
    .innerJoin(usuarios, eq(usuarios.id, sesiones.usuarioId))
    .leftJoin(notarias, eq(notarias.id, usuarios.notariaId))
    .where(
      and(
        eq(sesiones.hash, hashToken(token)),
        eq(sesiones.tipo, "sesion"),
        gt(sesiones.vence, new Date()),
        eq(usuarios.activo, true),
      ),
    );
  if (!u) return null;
  if (u.estado === "suspendida") throw suspendida();
  return quien(u);
}

export const borrarVencidas = (bd: BD) => bd.delete(sesiones).where(lt(sesiones.vence, new Date()));

/** Exige que cada ruta diga quién puede usarla y lo hace cumplir. */
export type Ruta = { method: string; url: string; config: { roles: Rol[] | "nadie" } };
export function protegerRutas(app: FastifyInstance, bd: BD): Ruta[] {
  const rutas: Ruta[] = [];
  app.decorateRequest("usuario", null);
  app.addHook("onRoute", (r) => {
    if (!r.url.startsWith("/api")) return;
    const roles = r.config?.roles;
    if (!roles) throw new Error(`${r.url} no declara sus roles`);
    for (const method of [r.method].flat())
      if (method !== "HEAD") rutas.push({ method, url: r.url, config: { roles } });
  });
  app.addHook("onRequest", async (req, res) => {
    const { roles } = req.routeOptions.config;
    if (!roles) return;
    res.header("cache-control", "no-store");
    // La cookie es SameSite=Strict; esto cierra además lo que venga de un subdominio.
    if (req.method !== "GET" && req.method !== "HEAD") {
      const origen = req.headers.origin;
      if (!origen || !URL.canParse(origen) || new URL(origen).host !== req.host)
        throw new ErrorApi(403, "origen", "La petición no viene de NOTUM.");
    }
    if (roles === "nadie") return;
    const token = leerCookie(req);
    req.usuario = token ? await usuarioDe(bd, token) : null;
    if (!req.usuario) throw new ErrorApi(401, "sesion", "Tu sesión terminó. Vuelve a entrar.");
    if (!roles.includes(req.usuario.rol)) throw noExiste();
  });
  return rutas;
}

// --- Entrar, salir y activar ----------------------------------------------------------------------

export function crearAcceso(bd: BD, llave: Buffer) {
  const intentos = new Intentos();
  const pasosUsados = new Map<string, number>();
  const invalido = () => new ErrorApi(401, "acceso", "El correo o la clave no son correctos.");

  return {
    async entrar(
      req: FastifyRequest,
      res: FastifyReply,
      d: { correo: string; clave: string; codigo?: string | undefined },
    ): Promise<Usuario> {
      const correo = d.correo.toLowerCase();
      intentos.contar(`ip ${req.ip}`, 40);
      // Por dirección, para que nadie bloquee una cuenta ajena; y en total, para frenar a quien use muchas.
      const suyos = `cuenta ${correo} ${req.ip}`;
      intentos.contar(suyos, 6);
      intentos.contar(`cuenta ${correo}`, 60);
      const [u] = await bd
        .select({ ...fila, clave: usuarios.clave, totp: usuarios.totp })
        .from(usuarios)
        .leftJoin(notarias, eq(notarias.id, usuarios.notariaId))
        .where(and(sql`lower(${usuarios.correo}) = ${correo}`, eq(usuarios.activo, true)));
      const bien = await esClave(d.clave, u?.clave ?? (await NINGUNA));
      if (!u?.clave || !bien) throw invalido();
      const { clave: _, totp, ...resto } = u;
      if (totp) {
        // Sin olvidar los intentos: si no, quien sepa la clave podría probar códigos sin límite.
        if (!d.codigo)
          throw new ErrorApi(401, "codigo", "Escribe el código de tu aplicación de verificación.");
        const paso = verificarTotp(descifrar(totp, llave, `totp:${u.id}`), d.codigo);
        // Un código sirve una sola vez.
        if (paso === null || paso <= (pasosUsados.get(u.id) ?? 0))
          throw new ErrorApi(401, "codigo", "El código no es correcto o ya se usó.");
        pasosUsados.set(u.id, paso);
      }
      if (u.estado === "suspendida") throw suspendida();
      intentos.olvidar(suyos);
      intentos.olvidar(`cuenta ${correo}`);
      const { token } = await crearToken(bd, u.id, "sesion");
      ponerCookie(res, token, HORAS_SESION * 3600);
      return quien(resto);
    },

    async salir(req: FastifyRequest, res: FastifyReply): Promise<void> {
      const token = leerCookie(req);
      if (token) await bd.delete(sesiones).where(eq(sesiones.hash, hashToken(token)));
      ponerCookie(res, "", 0);
    },

    /** Pone la clave con un enlace, que se gasta aquí; al abrirlo no. Cierra las sesiones que hubiera. */
    async activar(req: FastifyRequest, d: { token: string; clave: string }): Promise<void> {
      intentos.contar(`ip ${req.ip}`, 40);
      const clave = await hashClave(d.clave);
      await bd.transaction(async (tx) => {
        const [s] = await tx
          .delete(sesiones)
          .where(
            and(
              eq(sesiones.hash, hashToken(d.token)),
              eq(sesiones.tipo, "enlace"),
              gt(sesiones.vence, new Date()),
            ),
          )
          .returning();
        const [u] = s
          ? await tx
              .update(usuarios)
              .set({ clave })
              .where(and(eq(usuarios.id, s.usuarioId), eq(usuarios.activo, true)))
              .returning({ id: usuarios.id })
          : [];
        if (!u)
          throw new ErrorApi(
            410,
            "enlace",
            "El enlace ya se usó o venció. Pide uno nuevo a quien te lo envió.",
          );
        await tx.delete(sesiones).where(eq(sesiones.usuarioId, u.id));
      });
    },
  };
}

// --- Personas de una notaría ----------------------------------------------------------------------

export type NuevoUsuario = {
  notariaId: string | null;
  rol: Rol;
  nombre: string;
  correo: string;
  clave?: string;
};
export async function crearUsuario(bd: BD | Tx, u: NuevoUsuario): Promise<string> {
  const { clave, ...datos } = u;
  const [r] = await bd
    .insert(usuarios)
    .values({ ...datos, ...(clave ? { clave: await hashClave(clave) } : {}) })
    .onConflictDoNothing()
    .returning({ id: usuarios.id });
  if (!r)
    throw new ErrorApi(
      409,
      "correo",
      "Ese correo no se puede usar. Prueba con otro o escribe a quien administra NOTUM.",
    );
  return r.id;
}

export async function ponerTotp(bd: BD, usuarioId: string, secreto: string, llave: Buffer): Promise<void> {
  await bd
    .update(usuarios)
    .set({ totp: cifrar(secreto, llave, `totp:${usuarioId}`) })
    .where(eq(usuarios.id, usuarioId));
}

export async function personasDe(
  bd: BD,
  notariaId: string,
  rol: "notario" | "trabajador",
): Promise<PersonaVista[]> {
  return bd
    .select({
      id: usuarios.id,
      nombre: usuarios.nombre,
      correo: usuarios.correo,
      activo: usuarios.activo,
      entro: sql<boolean>`${usuarios.clave} is not null`,
    })
    .from(usuarios)
    .where(and(eq(usuarios.notariaId, notariaId), eq(usuarios.rol, rol)))
    .orderBy(usuarios.nombre);
}

/** Cuenta con la fila de la notaría bloqueada, para que dos altas a la vez no pasen el cupo. */
async function exigirCupo(tx: Tx, notariaId: string): Promise<void> {
  const [n] = await tx
    .select({ cupo: notarias.cupo })
    .from(notarias)
    .where(eq(notarias.id, notariaId))
    .for("update");
  const [t] = await tx
    .select({ n: count() })
    .from(usuarios)
    .where(and(eq(usuarios.notariaId, notariaId), eq(usuarios.rol, "trabajador"), eq(usuarios.activo, true)));
  if ((t?.n ?? 0) >= (n?.cupo ?? 0))
    throw new ErrorApi(
      409,
      "cupo",
      "No quedan cupos de trabajadores. Revoca un acceso o pide ampliar el cupo.",
    );
}

export const crearTrabajador = (
  bd: BD,
  notariaId: string,
  d: { nombre: string; correo: string },
): Promise<Enlace> =>
  bd.transaction(async (tx) => {
    await exigirCupo(tx, notariaId);
    return crearEnlace(tx, await crearUsuario(tx, { ...d, notariaId, rol: "trabajador" }));
  });

/** Un enlace nuevo; a quien se le había revocado, le devuelve el acceso. */
export const restablecer = (
  bd: BD,
  notariaId: string,
  usuarioId: string,
  rol: "notario" | "trabajador",
): Promise<Enlace> =>
  bd.transaction(async (tx) => {
    const suyo = and(eq(usuarios.id, usuarioId), eq(usuarios.notariaId, notariaId), eq(usuarios.rol, rol));
    const [u] = await tx.select({ activo: usuarios.activo }).from(usuarios).where(suyo);
    if (!u) throw noExiste();
    if (!u.activo) {
      if (rol === "trabajador") await exigirCupo(tx, notariaId);
      await tx.update(usuarios).set({ activo: true }).where(suyo);
    }
    return crearEnlace(tx, usuarioId);
  });

/** Corta el acceso y cierra sus sesiones y enlaces. */
export const revocar = (bd: BD, notariaId: string, usuarioId: string): Promise<void> =>
  bd.transaction(async (tx) => {
    const [u] = await tx
      .update(usuarios)
      .set({ activo: false, clave: null })
      .where(
        and(eq(usuarios.id, usuarioId), eq(usuarios.notariaId, notariaId), eq(usuarios.rol, "trabajador")),
      )
      .returning({ id: usuarios.id });
    if (!u) throw noExiste();
    await tx.delete(sesiones).where(eq(sesiones.usuarioId, u.id));
  });
