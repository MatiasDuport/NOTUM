// Todo acceso a los datos de una notaría pasa por aquí.
import { sql } from "drizzle-orm";
import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import pg from "pg";
import * as schema from "./schema.ts";

export type BD = NodePgDatabase<typeof schema>;
export type Tx = Parameters<Parameters<BD["transaction"]>[0]>[0];

export function conectar(url: string): { bd: BD; cerrar: () => Promise<void> } {
  const pool = new pg.Pool({ connectionString: url, max: 10 });
  // Una conexión inactiva que se cae no debe tumbar el proceso: la siguiente consulta abre otra.
  pool.on("error", (e) => console.error("postgres", (e as NodeJS.ErrnoException).code));
  return { bd: drizzle(pool, { schema }), cerrar: () => pool.end() };
}

/**
 * `true` en set_config: vale solo en esta transacción; con SET lo heredaría la siguiente petición.
 * Con "leer", todas las consultas ven el mismo instante: sin eso, una solicitud puede llegar con su estado
 * viejo y sus documentos nuevos.
 */
export const withNotaria = <T>(
  bd: BD,
  notariaId: string,
  fn: (tx: Tx) => Promise<T>,
  para?: "leer",
): Promise<T> =>
  bd.transaction(async (tx) => {
    await tx.execute(sql`select set_config('notum.notaria', ${notariaId}, true)`);
    return fn(tx);
  }, para && { isolationLevel: "repeatable read", accessMode: "read only" });

/** Consumo y eventos de todas las notarías, solo para leer. */
export const withDesarrollador = <T>(bd: BD, fn: (tx: Tx) => Promise<T>): Promise<T> =>
  bd.transaction(async (tx) => {
    await tx.execute(sql`select set_config('notum.rol', 'desarrollador', true)`);
    return fn(tx);
  });
