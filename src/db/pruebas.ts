// Una base de datos propia para cada archivo de pruebas, con su rol sin privilegios.
import { randomBytes } from "node:crypto";
import pg from "pg";
import { conectar } from "./contexto.ts";
import { migrar } from "./migrar.ts";

const DUENO = process.env.DATABASE_URL_DUENO ?? "postgres://notum_dueno:desarrollo@127.0.0.1:5433/notum";

const ejecutar = async (...consultas: string[]) => {
  const c = new pg.Client({ connectionString: DUENO, connectionTimeoutMillis: 3000 });
  await c.connect();
  try {
    for (const q of consultas) await c.query(q);
  } finally {
    await c.end();
  }
};

/** Sin Docker se saltan las pruebas que lo necesitan; en GitHub, nunca. */
export const hayBD =
  Boolean(process.env.CI) ||
  (await ejecutar("select 1").then(
    () => true,
    () => false,
  ));

export async function bdDePrueba() {
  const nombre = `prueba_${randomBytes(6).toString("hex")}`;
  await ejecutar(`create database ${nombre}`);
  const dueno = new URL(DUENO);
  dueno.pathname = nombre;
  const app = new URL(dueno);
  app.username = nombre;
  app.password = "prueba";
  await migrar(dueno.href, app.href);
  const { bd, cerrar } = conectar(app.href);
  return {
    bd,
    url: app.href,
    async cerrar() {
      await cerrar();
      await ejecutar(`drop database ${nombre} with (force)`, `drop role ${nombre}`);
    },
  };
}
