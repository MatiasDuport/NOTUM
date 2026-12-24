import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { type BD, withDesarrollador, withNotaria } from "./contexto.ts";
import { bdDePrueba, hayBD } from "./pruebas.ts";
import { consumo, documentos, eventos, notarias, solicitudes } from "./schema.ts";

const datos = {
  nombre: "Notaría X",
  municipio: "Cali",
  departamento: "Valle",
  notario: "Ana",
  cargo: "Notaria",
};
const caso = { actos: [], correcciones: {}, decisiones: [], cerrados: [] };

describe.skipIf(!hayBD)("aislamiento entre notarías", () => {
  let bd: BD;
  let cerrar: () => Promise<void>;
  let a = "";
  let b = "";
  beforeAll(async () => {
    ({ bd, cerrar } = await bdDePrueba());
    const [x, y] = await bd.insert(notarias).values([{ datos }, { datos }]).returning({ id: notarias.id });
    a = x?.id ?? "";
    b = y?.id ?? "";
    for (const notariaId of [a, b])
      await withNotaria(bd, notariaId, async (tx) => {
        const [s] = await tx.insert(solicitudes).values({ notariaId, caso }).returning();
        const solicitudId = s?.id ?? "";
        await tx.insert(documentos).values({
          notariaId,
          solicitudId,
          nombre: "x.pdf",
          clase: "pdf",
          claves: ["k"],
          sha256: "s",
          paginas: 1,
        });
        await tx.insert(eventos).values({ notariaId, tipo: "prueba" });
        await tx.insert(consumo).values({
          notariaId,
          operacion: "leer",
          entrada: 1,
          salida: 1,
          costo: 0.5,
          ms: 1,
          resultado: "bien",
        });
      });
  }, 60_000);
  afterAll(() => cerrar());

  test.each([solicitudes, documentos, consumo, eventos])(
    "sin filtro en la consulta, cada una ve solo lo suyo",
    async (tabla) => {
      const filas = await withNotaria(bd, a, (tx) => tx.select({ n: tabla.notariaId }).from(tabla));
      expect(filas).toEqual([{ n: a }]);
      expect(await bd.select().from(tabla)).toEqual([]);
    },
  );
  test("no puede cambiar, borrar ni crear lo de otra", async () => {
    await withNotaria(bd, a, async (tx) => {
      expect((await tx.update(solicitudes).set({ titulo: "x" }).returning()).length).toBe(1);
      expect((await tx.delete(documentos).returning()).length).toBe(1);
    });
    expect((await withNotaria(bd, b, (tx) => tx.select().from(documentos))).length).toBe(1);
    await expect(
      withNotaria(bd, a, (tx) => tx.insert(solicitudes).values({ notariaId: b, caso })),
    ).rejects.toThrow();
  });
  test("la notaría no pasa a la siguiente transacción", async () => {
    await withNotaria(bd, a, (tx) => tx.select().from(solicitudes));
    for (let i = 0; i < 12; i++) expect(await bd.select().from(solicitudes)).toEqual([]);
  });
  test("el Desarrollador suma el consumo de todas, pero no ve expedientes ni puede cambiarlo", async () => {
    await withDesarrollador(bd, async (tx) => {
      expect((await tx.select().from(consumo)).length).toBe(2);
      expect((await tx.select().from(eventos)).length).toBe(2);
      expect(await tx.select().from(solicitudes)).toEqual([]);
      expect(await tx.select().from(documentos)).toEqual([]);
      expect(await tx.delete(consumo).returning()).toEqual([]);
    });
  });
  test("la aplicación no puede quitar la barrera", async () => {
    await expect(bd.execute(sql`alter table solicitudes disable row level security`)).rejects.toThrow();
    const r = await bd.execute<{ x: boolean }>(
      sql`select rolsuper or rolbypassrls as x from pg_roles where rolname = current_user`,
    );
    expect(r.rows).toEqual([{ x: false }]);
  });
});
