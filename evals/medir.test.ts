import { expect, test } from "vitest";
import { cargarCatalogo } from "#sdk/catalogo.ts";
import { azar } from "#sdk/muestras.ts";
import type { Abierto, Pagina } from "#sdk/paginas.ts";
import type { Documento } from "#shared/caso.ts";
import { automatico, NOTARIA } from "./casos.ts";
import { type Expediente, expediente } from "./expediente.ts";
import { comparar, type Entregado, enMinuta, mismoTexto, procesar } from "./medir.ts";
import { equivocarse, type Falla, iaSimulada } from "./simulado.ts";

const catalogo = cargarCatalogo();
const conTodo = automatico();
const vacia = Buffer.from("x");
const pagina = (n: number): Pagina => ({
  n,
  texto: null,
  imagen: async () => ({ jpeg: vacia, ancho: 100, alto: 100 }),
  version: async () => [vacia],
  recorte: async () => vacia,
  ampliada: async () => vacia,
});

/** Cada documento en su archivo, de una página en blanco: aquí no se prueba la vista de Claude. */
const entregar = (e: Expediente): Entregado[] =>
  e.piezas.map(({ verdad }) => ({
    entrada: "foto",
    documentos: [{ ...verdad, paginas: [{ n: 1, texto: false }] } as Documento],
    abierto: { paginas: [pagina(1)], cerrar: async () => {} } satisfies Abierto,
  }));

async function medir(semilla: number, falla?: Falla) {
  const entregados = entregar(expediente(semilla));
  const llamadas: string[] = [];
  const r = await procesar(entregados, catalogo, (e) => {
    const ia = iaSimulada(e.documentos, falla);
    return {
      pedir(p) {
        llamadas.push(p.operacion);
        return ia.pedir(p);
      },
    };
  });
  return {
    ...comparar(r.caso, entregados, catalogo),
    minuta: enMinuta(r.caso, entregados, conTodo, NOTARIA),
    llamadas,
  };
}
const semillas = Array.from({ length: 60 }, (_, i) => i).filter((i) => i % 27 !== 0);

test.each(semillas)("si Claude lee bien, nada queda mal ni en duda: expediente %i", async (s) => {
  const { errores, dudas, llamadas, lecturas, minuta } = await medir(s);
  expect({ s, ...minuta }).toMatchObject({ s, preguntas: [], avisosPerdidos: [], distinta: [] });
  const malas = lecturas.filter((l) => l.mal || l.ilegibles);
  expect({ s, errores, dudas, malas }).toEqual({ s, errores: [], dudas: [], malas: [] });
  expect(llamadas.filter((l) => l === "releer").length).toBeGreaterThan(0);
});

test("si Claude se equivoca a veces, ningún error se acepta sin preguntar", async () => {
  const r = azar(5);
  let [dudas, total, malas] = [0, 0, 0];
  for (const s of semillas) {
    const m = await medir(s, equivocarse(r, 0.03));
    expect({ s, errores: m.errores }).toEqual({ s, errores: [] });
    for (const l of m.lecturas) {
      total += l.lecturas;
      malas += l.mal + l.ilegibles;
    }
    if (m.dudas.length) dudas++;
  }
  expect(malas / total).toBeGreaterThan(0.02);
  expect(malas / total).toBeLessThan(0.05);
  expect(dudas).toBeLessThan(semillas.length / 2);
}, 30_000);

test("un dato de contacto en blanco no es un error; uno distinto, sí", () => {
  const era = "En nombre propio\n\nDirección: CL 1 Teléfono: 300\n\nCorreo: a@b.co Ocupación: docente";
  expect(mismoTexto(era.replace("300", "________"), era)).toBe(true);
  expect(mismoTexto(era.replace("300", "301"), era)).toBe(false);
  expect(mismoTexto(era.replace("propio", "ajeno"), era)).toBe(false);
});

test("un error que se repite en todas las lecturas sí se cuenta como error", async () => {
  const mismo: Falla = (v, campo) => (campo === "negocio.precio" ? "999000000" : v);
  const { errores, lecturas, minuta } = await medir(1, mismo);
  expect(minuta.distinta.length + minuta.preguntas.length).toBeGreaterThan(0);
  expect(errores).toMatchObject([{ campo: "negocio.precio", respaldo: "relectura" }]);
  expect(lecturas.find((l) => l.campo === "negocio.precio")).toMatchObject({ mal: 4, repetido: 4 });
});

test("lo que Claude calla en todas las lecturas se pregunta", async () => {
  const { errores, dudas } = await medir(1, (v, campo) => (campo === "negocio.precio" ? "?" : v));
  expect(errores).toEqual([]);
  expect(dudas).toMatchObject([{ entidad: "negocio", campo: "negocio.precio" }]);
});
