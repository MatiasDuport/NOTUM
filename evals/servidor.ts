// La aplicación completa con su base de datos y su almacén, y Claude simulado. La usan las pruebas de la API y e2e.
import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import sharp from "sharp";
import { crearUsuario } from "#api/acceso.ts";
import { leerConfig } from "#api/config.ts";
import { crearNotaria, ponerClaveIA } from "#api/rutas/desarrollador.ts";
import { crearApp } from "#api/server.ts";
import { huellaArchivo } from "#api/solicitudes.ts";
import type { CrearIA } from "#api/trabajos.ts";
import { bdDePrueba } from "#db/pruebas.ts";
import type { Catalogo } from "#sdk/catalogo.ts";
import type { Peticion } from "#sdk/claude.ts";
import type { Rol } from "#shared/api.ts";
import type { Documento } from "#shared/caso.ts";
import { automatico, NOTARIA } from "./casos.ts";
import { type Falla, iaSimulada } from "./simulado.ts";

export const CLAVE = "clave de prueba";

/** Una foto con el título del documento. `documentos` es lo que Claude, simulado, dirá que trae. */
export async function foto(titulo: string, documentos: Documento[], ancho = 800): Promise<Buffer> {
  const texto = titulo.replace(/[<&]/g, "");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${ancho}" height="500"><rect width="100%" height="100%" fill="#fff"/><text x="30" y="80" font-size="26">MUESTRA SIN VALOR</text><text x="30" y="160" font-size="22">${texto}</text></svg>`;
  const jpeg = await sharp(Buffer.from(svg)).jpeg().toBuffer();
  LO_QUE_DICE.set(huellaArchivo([jpeg]), documentos);
  return jpeg;
}
const LO_QUE_DICE = new Map<string, Documento[]>();
export const enUnaFoto = (d: Documento): Documento => ({ ...d, paginas: [{ n: 1, texto: false }] });

export type Control = {
  falla?: Falla;
  /** Se ejecuta antes de cada respuesta: puede esperar o lanzar un error. */
  antes?: (p: Peticion<unknown>) => Promise<void> | void;
  hallazgos: { mensaje: string; cita_a: string; cita_b: string; incompatibles: boolean }[];
  llamadas: string[];
  /** Lo que Claude, simulado, redacta. */
  redaccion?: string;
};

export async function servidorDePrueba(op: { catalogo?: Catalogo; puerto?: number } = {}) {
  const base = await bdDePrueba();
  const config = leerConfig({
    ...parseEnv(readFileSync(new URL("../.env.example", import.meta.url), "utf8")),
    DATABASE_URL: base.url,
    S3_BUCKET: "pruebas",
    S3_BUCKET_COPIAS: "pruebas-copias",
    ...(op.puerto ? { PUERTO: String(op.puerto) } : {}),
  });
  const control: Control = { hallazgos: [], llamadas: [] };
  const registros: string[] = [];
  const crearIA: CrearIA = ({ archivo, autorizar, registrar }) => {
    const ia = iaSimulada(LO_QUE_DICE.get(archivo?.sha256 ?? "") ?? [], (v, c) =>
      (control.falla ?? ((x) => x))(v, c),
    );
    return {
      async pedir(p) {
        await autorizar();
        control.llamadas.push(p.operacion);
        await control.antes?.(p as Peticion<unknown>);
        const r =
          p.operacion === "revisar"
            ? p.esquema.parse({ hallazgos: control.hallazgos })
            : p.operacion === "redactar"
              ? p.esquema.parse({ texto: control.redaccion ?? "" })
              : await ia.pedir(p);
        await registrar({
          operacion: p.operacion,
          entrada: 1000,
          salida: 100,
          costo: 0.001,
          ms: 1,
          resultado: "bien",
        });
        return r;
      },
    };
  };
  const arrancar = async () => {
    const r = await crearApp(config, {
      crearIA,
      catalogo: op.catalogo ?? automatico(),
      probarClave: async (clave) => !clave.includes("mala"),
      destino: { write: (l) => void registros.push(l) },
    });
    await r.servicios.almacen.crearSiFalta();
    await r.servicios.copias.crearSiFalta();
    await r.servicios.trabajos.iniciar();
    return r;
  };
  let actual = await arrancar();

  const { hoy: _, ...datos } = NOTARIA;
  let n = 0;
  return {
    control,
    registros,
    config,
    get app() {
      return actual.app;
    },
    get servicios() {
      return actual.servicios;
    },
    /** Una notaría con una persona por rol, todas con la misma clave. */
    async notaria(nombre = datos.nombre) {
      const { bd, llave } = actual.servicios;
      const k = ++n;
      const { id } = await crearNotaria(bd, {
        datos: { ...datos, nombre },
        correo: `notario-${k}@notum.test`,
        limiteUsd: 20,
        cupo: 5,
        conservacionDias: 90,
      });
      await ponerClaveIA(bd, llave, id, "sk-de-mentira");
      const correo = `trabajador-${k}@notum.test`;
      const trabajador = await crearUsuario(bd, {
        notariaId: id,
        rol: "trabajador",
        nombre: "Persona de Prueba",
        correo,
        clave: CLAVE,
      });
      return { id, trabajador, correo, correoNotario: `notario-${k}@notum.test` };
    },
    usuario: (rol: Rol, notariaId: string | null, correo: string) =>
      crearUsuario(actual.servicios.bd, {
        notariaId,
        rol,
        nombre: "Persona de Prueba",
        correo,
        clave: CLAVE,
      }),
    async reiniciar() {
      await actual.app.close();
      actual = await arrancar();
    },
    async cerrar() {
      await actual.app.close();
      await base.cerrar();
    },
  };
}
export type Servidor = Awaited<ReturnType<typeof servidorDePrueba>>;
