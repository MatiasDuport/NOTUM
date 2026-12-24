// Se ejecuta con el rol dueño, aparte de la aplicación: crea las tablas, la cola y el rol sin privilegios que usa la app.
import { join } from "node:path";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import pg from "pg";
import { PgBoss } from "pg-boss";
import { COLAS } from "./colas.ts";

export async function migrar(dueno: string, app: string): Promise<void> {
  const { username, password } = new URL(app);
  const rol = pg.escapeIdentifier(decodeURIComponent(username));
  const clave = pg.escapeLiteral(decodeURIComponent(password));
  const cliente = new pg.Client({ connectionString: dueno });
  await cliente.connect();
  try {
    await migrate(drizzle(cliente), { migrationsFolder: join(import.meta.dirname, "migraciones") });
    const boss = new PgBoss({ connectionString: dueno, supervise: false, schedule: false });
    boss.on("error", () => {});
    await boss.start();
    for (const { name, ...opciones } of COLAS) {
      await boss.createQueue(name, opciones);
      const { policy: _, ...cambiables } = opciones;
      await boss.updateQueue(name, cambiables);
    }
    await boss.stop({ graceful: false });

    const existe = await cliente.query("select 1 from pg_roles where rolname = $1", [
      decodeURIComponent(username),
    ]);
    const atributos = "login nosuperuser nobypassrls nocreatedb nocreaterole";
    await cliente.query(
      `${existe.rowCount ? "alter" : "create"} role ${rol} with ${atributos} password ${clave}`,
    );
    for (const s of ["public", "pgboss"])
      await cliente.query(`
        grant usage on schema ${s} to ${rol};
        grant select, insert, update, delete on all tables in schema ${s} to ${rol};
        grant usage on all sequences in schema ${s} to ${rol};
        grant execute on all functions in schema ${s} to ${rol};`);
  } finally {
    await cliente.end();
  }
}

if (import.meta.main) {
  const { DATABASE_URL_DUENO, DATABASE_URL } = process.env;
  if (!DATABASE_URL_DUENO || !DATABASE_URL) throw new Error("Faltan DATABASE_URL_DUENO y DATABASE_URL");
  await migrar(DATABASE_URL_DUENO, DATABASE_URL);
  console.log("Base de datos al día.");
}
