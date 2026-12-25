// Muchos expedientes con lecturas equivocadas: una minuta que sale sin nada pendiente es la correcta.
import { expect, test } from "vitest";
import { generateMinute } from "#sdk/generateMinute.ts";
import { azar } from "#sdk/muestras.ts";
import { responder } from "#sdk/responder.ts";
import { validateCase } from "#sdk/validateCase.ts";
import type { Caso, Pendiente } from "#shared/caso.ts";
import { armarCaso, automatico, NOTARIA } from "./casos.ts";
import { mismoTexto } from "./medir.ts";
import { modelo } from "./modelo.ts";
import { equivocarse } from "./simulado.ts";

const catalogo = automatico();
// Para probar miles: varios procesos a la vez, cada uno con su DESDE.
const DESDE = Number(process.env.DESDE ?? 1);
const EXPEDIENTES = Number(process.env.EXPEDIENTES ?? 300);
const texto = (c: Caso) => generateMinute(c, catalogo, NOTARIA).map((b) => b.base);
const bloquean = (c: Caso) => validateCase(c, catalogo, NOTARIA).filter((p) => p.efecto === "bloquea");

const LEGALES = /^(sugiere\/cancelacion-afectacion|requisito\/(usufructo-vigente|patrimonio-con-hipoteca))\//;
const RESPUESTAS: Record<string, string> = {
  "persona.sociedad_conyugal": "Es un bien propio y no hace parte de ella",
  "persona.poder_vivienda_familiar": "true",
  "persona.hijos_menores": "false",
  "persona.mayor_edad": "true",
  "negocio.vivienda_familiar": "No se destina a la vivienda de la familia",
  "negocio.otro_inmueble_afectado": "false",
  "negocio.interes_social": "true",
  "inmueble.linderos": "POR EL NORTE, EN 6 METROS, CON EL LOTE 2",
};
/**
 * Una persona contesta lo que ningún documento trae; aclarar quién es alguien puede abrir otra pregunta.
 * Con lecturas equivocadas solo contesta lo que `faltan` en el expediente limpio: lo demás tendría que mirarlo.
 */
function contestar(caso: Caso, faltan: Set<string>, tapada = false): { c: Caso; quedan: Pendiente[] } {
  let c = caso;
  for (let ronda = 0; ; ronda++) {
    const quedan = bloquean(c);
    const previo = c;
    for (const { entidad, campo, opciones } of quedan) {
      if (tapada && entidad && campo) faltan.add(entidad + campo);
      // Un número a medio tapar en la cédula: se confirma el que trae otro documento.
      const valor =
        RESPUESTAS[campo ?? ""] ?? (tapada && campo === "persona.numero" ? opciones?.[0] : undefined);
      if (entidad && campo && valor !== undefined && (tapada || faltan.has(entidad + campo)))
        c = responder(c, catalogo, { entidad, campo }, [valor]);
    }
    if (c === previo || ronda === 3) return { c, quedan };
  }
}

/** Cada lectura se equivoca por su cuenta. */
function ensuciar(c: Caso, semilla: number, tasa: number): Caso {
  const falla = equivocarse(azar(semilla), tasa);
  const documentos = structuredClone(c.documentos);
  for (const d of Object.values(documentos))
    for (const e of d.entidades)
      for (const x of e.datos) {
        x.lecturas = (x.lecturas ?? []).map((l) => (l === null ? l : falla(l, x.campo)));
        x.valor = x.lecturas[0] ?? null;
      }
  return { ...c, documentos };
}

test("ninguna minuta equivocada sale sin aviso", () => {
  const cuenta = { completas: 0, salen: 0, frenadas: 0 };
  for (let s = DESDE; s < DESDE + EXPEDIENTES; s++) {
    const { vendedores, compradores } = modelo(s);
    // Vivienda de interés social que vende una entidad: exige constituirlo. Quien compra en común no puede.
    if (!vendedores[0]?.natural && compradores.length > 1 && compradores[0]?.natural) continue;
    const patrimonio = !vendedores[0]?.natural && compradores[0]?.natural;
    const actos = ["compraventa", ...(patrimonio ? ["patrimonio-familia"] : [])];
    const limpio = armarCaso({ actos, expediente: s }, catalogo);
    const faltan = new Set<string>();
    const { c: verdad, quedan } = contestar(limpio, faltan, true);
    // Sin errores de lectura, solo frena lo que la ley obliga a resolver antes.
    const otras = quedan.filter((p) => !LEGALES.test(p.id));
    expect({ s, otras }).toEqual({ s, otras: [] });
    if (quedan.length) continue;
    cuenta.completas++;

    const { c: sucio, quedan: dudas } = contestar(
      ensuciar(limpio, s, [0.0005, 0.002, 0.02][s % 3] ?? 0),
      faltan,
    );
    if (dudas.length) {
      cuenta.frenadas++;
      continue;
    }
    cuenta.salen++;
    const [sale, vale] = [texto(sucio), texto(verdad)];
    expect({ s, bloques: sale.length }).toEqual({ s, bloques: vale.length });
    for (const [i, t] of sale.entries())
      if (!mismoTexto(t, vale[i] ?? "")) expect({ s, t }).toEqual({ s, t: vale[i] });
    expect(texto(sucio).join()).not.toContain("[PENDIENTE");
  }
  for (const n of Object.values(cuenta))
    expect({ cuenta, basta: n > EXPEDIENTES / 5 }).toMatchObject({ basta: true });
}, 120_000);
