import { expect, test } from "vitest";
import type { Documento } from "#shared/caso.ts";
import { automatico, NOTARIA } from "./casos.ts";
import { cotejar } from "./cotejo.ts";
import { expediente } from "./expediente.ts";
import { cerrar, enCsv, veredictos } from "./firmados.ts";
import { procesar } from "./medir.ts";
import { iaSimulada } from "./simulado.ts";

const catalogo = automatico();
const vacia = Buffer.from("x");
const pagina = {
  n: 1,
  texto: null,
  imagen: async () => ({ jpeg: vacia, ancho: 100, alto: 100 }),
  version: async () => [vacia],
  recorte: async () => vacia,
  ampliada: async () => vacia,
};

/** Un expediente ficticio y su escritura: todo lo que dicen sus documentos, junto. */
async function preparar(cambiar: (d: Documento) => void = () => {}) {
  const piezas = expediente(55).piezas.map((p) => ({ ...p.verdad, paginas: [{ n: 1, texto: false }] }));
  const { caso } = await procesar(
    piezas.map((d) => ({
      entrada: "foto" as const,
      documentos: [d],
      abierto: { paginas: [pagina], cerrar: async () => {} },
    })),
    catalogo,
    (e) => iaSimulada(e.documentos),
  );
  const escritura = {
    tipo: "escritura",
    paginas: [],
    entidades: structuredClone(
      piezas.flatMap((d, i) =>
        d.entidades
          .filter((e) => e.clase !== "anotacion")
          .map((e) => ({
            ...e,
            ref: `${i}${e.ref}`,
            datos: e.datos.map((x) => {
              const apunta = ["persona", "inmueble", "titulo"].includes(catalogo.campos[x.campo]?.tipo ?? "");
              return {
                campo: x.campo,
                valor:
                  apunta && x.valor
                    ? x.valor
                        .split(" | ")
                        .map((r) => `${i}${r}`)
                        .join(" | ")
                    : x.valor,
              };
            }),
          })),
      ),
    ),
  } as Documento;
  cambiar(escritura);
  return cotejar({ ...caso, actos: [{ id: "compraventa" }] }, [escritura], catalogo, NOTARIA);
}
const quitar = (d: Documento, campo: string) => {
  for (const e of d.entidades) e.datos = e.datos.filter((x) => x.campo !== campo);
};

test("si la escritura dice lo mismo, no hay nada que decidir", async () => {
  const c = await preparar();
  expect(c).toMatchObject({ diferencias: [], dudas: 0 });
  expect(c.iguales.length).toBeGreaterThan(20);
  expect(c.iguales.filter((a) => a.respaldo === "papeles").map((a) => a.campo)).toEqual([
    "inmueble",
    "transferente",
    "adquirente",
  ]);
});

test("lo distinto se decide y lo que la escritura calla no cuenta como acierto", async () => {
  const antes = await preparar();
  const c = await preparar((d) => {
    quitar(d, "inmueble.linderos");
    for (const x of d.entidades.flatMap((e) => e.datos)) if (x.campo === "negocio.precio") x.valor = "1";
  });
  expect(c.diferencias).toMatchObject([{ campo: "negocio.precio", quien: "negocio", escritura: "1" }]);
  expect(c.sinVerificar).toBe(antes.sinVerificar + 1);

  // Lo que se guarda en el repositorio son cuentas, sin valores ni personas.
  const csv = enCsv(
    [{ ...(c.diferencias[0] as (typeof c.diferencias)[number]), quien: 'a"; b\nc' }],
    catalogo,
  );
  expect(veredictos(csv)).toEqual([""]);
  expect(veredictos(csv.replace('\r\n"";', "\r\nEscritura;"))).toEqual(["escritura"]);
  const resumen = cerrar([
    { guardado: { ...c, costo: 0.1 }, aciertos: ["escritura"] },
    { guardado: { ...c, costo: 0.1 }, aciertos: ["notum"] },
  ]);
  expect(resumen).toMatchObject({
    expedientes: 2,
    conErrorSinAviso: 1,
    erroresPorCampo: { "negocio.precio": 1 },
  });
  expect(resumen.porRespaldo["relectura · promesa-compraventa"]?.mal).toBe(1);
  expect(JSON.stringify(resumen)).not.toMatch(/cc-|GALVIS|300-/);
});
