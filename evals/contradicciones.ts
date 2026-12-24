// Contradicciones sembradas que las reglas de código no pueden ver: miden la revisión con IA.
import { validateCase } from "#sdk/validateCase.ts";
import type { Caso } from "#shared/caso.ts";
import { armarCaso, automatico, NOTARIA } from "./casos.ts";
import { expediente } from "./expediente.ts";

const catalogo = automatico();

const cambiar = (caso: Caso, campo: string, fn: (v: string) => string): Caso => {
  const c = structuredClone(caso);
  for (const d of Object.values(c.documentos).flatMap((x) => x.entidades.flatMap((e) => e.datos)))
    if (d.campo === campo && d.valor) {
      const nuevo = fn(d.valor);
      d.valor = nuevo;
      if (d.lecturas) d.lecturas = d.lecturas.map(() => nuevo);
    }
  return c;
};

const SIEMBRAS: Record<string, (c: Caso) => Caso> = {
  "el pago no suma el precio": (c) =>
    cambiar(c, "negocio.forma_pago", () => "la suma de $37.000.000 de contado, como pago total del precio"),
  "se paga otro inmueble": (c) =>
    cambiar(c, "negocio.forma_pago", (v) => `${v}, por la compra del lote rural La Esperanza de Pasto`),
  "los linderos son de otra unidad": (c) =>
    cambiar(
      c,
      "inmueble.linderos",
      (v) => `${v} Estos linderos corresponden al local comercial 118 del primer piso.`,
    ),
  "ya no quiere vender": (c) =>
    cambiar(c, "negocio.forma_pago", (v) => `${v}; el inmueble no se vende, solo se entrega en arriendo`),
};

export type Prueba = { semilla: number; siembra: string | null; caso: Caso };

/** Casos sin pendientes, cada uno limpio y con cada contradicción que el código deja pasar. */
export function pruebas(cuantos: number, desde = 1): Prueba[] {
  const salida: Prueba[] = [];
  const pasa = (c: Caso) => validateCase(c, catalogo, NOTARIA).length === 0;
  for (let semilla = desde, hechos = 0; hechos < cuantos; semilla++) {
    if (expediente(semilla).casos.length) continue;
    const caso = armarCaso({ actos: ["compraventa"], expediente: semilla }, catalogo);
    if (!pasa(caso)) continue;
    hechos++;
    salida.push({ semilla, siembra: null, caso });
    for (const [siembra, fn] of Object.entries(SIEMBRAS)) {
      const con = fn(caso);
      if (pasa(con)) salida.push({ semilla, siembra, caso: con });
    }
  }
  return salida;
}
