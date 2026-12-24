// pnpm eval:revision [--cuantos 20] [--desde 1] [--tope 1] [--ver]: cuántas contradicciones sembradas hallan las reglas y la
// revisión con IA, y cuántas inventan en casos limpios o con trampas. La meta es hallar al menos el 90 % y no inventar ninguna.
import { parseArgs } from "node:util";
import { crearClienteIA } from "#sdk/claude.ts";
import { reviewCase } from "#sdk/reviewCase.ts";
import { automatico, NOTARIA } from "./casos.ts";
import { type Prueba, pruebas } from "./contradicciones.ts";
import { conReintentos } from "./medir.ts";

const { values } = parseArgs({
  options: {
    cuantos: { type: "string", default: "20" },
    desde: { type: "string", default: "1" },
    tope: { type: "string", default: "1" },
    ver: { type: "boolean", default: false },
  },
});
const apiKey = process.env.ANTHROPIC_API_KEY;
if (!apiKey) throw new Error("Falta ANTHROPIC_API_KEY en el archivo .env.");
const tope = Number(values.tope);
const catalogo = automatico();
// El círculo y el municipio de la notaría de muestra no coinciden, y eso sí sería una contradicción.
const notaria = { ...NOTARIA, nombre: "Notaría Primera del Círculo de Cali" };
let gastado = 0;
const ia = conReintentos(
  crearClienteIA({
    apiKey,
    autorizar: async () => {
      if (gastado >= tope) throw new Error(`Se llegó al tope de US$${tope}`);
    },
    registrar: async (u) => {
      gastado += u.costo;
    },
  }),
);

const cola = pruebas(Number(values.cuantos), Number(values.desde));
const total = cola.length;
const mal: string[] = [];
const cuenta = { sembradas: 0, reglas: 0, ia: 0, limpios: 0, inventadas: 0 };
const porTipo: Record<string, { de: number; reglas: number; ia: number }> = {};
const medir = async ({ semilla, siembra, trampa, caso, avisos }: Prueba) => {
  const tipo = siembra ?? `sin contradicción: ${trampa ?? "limpio"}`;
  porTipo[tipo] ??= { de: 0, reglas: 0, ia: 0 };
  const suyo = porTipo[tipo];
  suyo.de++;
  // Lo que ya avisa el código no necesita a la IA.
  const hallazgos = avisos.length ? [] : await reviewCase(caso, catalogo, notaria, ia);
  const dichos = avisos.length ? avisos : (hallazgos?.map((h) => h.mensaje) ?? []);
  if (dichos.length) suyo[avisos.length ? "reglas" : "ia"]++;
  if (values.ver && dichos.length) console.log(`${semilla} ${tipo} → ${dichos.join(" / ")}`);
  if (siembra) {
    cuenta.sembradas++;
    if (dichos.length) cuenta[avisos.length ? "reglas" : "ia"]++;
    else mal.push(`${semilla}: no vio "${siembra}"`);
  } else {
    cuenta.limpios++;
    if (!hallazgos || dichos.length) {
      cuenta.inventadas++;
      mal.push(`${semilla} ${tipo}: inventó ${dichos.join(" / ") || "(sin respuesta)"}`);
    }
  }
};
await Promise.all(
  Array.from({ length: 16 }, async () => {
    for (let p = cola.shift(); p; p = cola.shift()) await medir(p);
  }),
);
const halladas = cuenta.reglas + cuenta.ia;
console.table(porTipo);
console.log(`${total} casos, US$${gastado.toFixed(3)}.
Halló ${halladas} de ${cuenta.sembradas} contradicciones: ${cuenta.reglas} las reglas y ${cuenta.ia} la IA. Inventó en ${cuenta.inventadas} de ${cuenta.limpios} casos sin contradicción.
${mal.join("\n")}`);
process.exitCode = halladas >= 0.9 * cuenta.sembradas && !cuenta.inventadas ? 0 : 1;
