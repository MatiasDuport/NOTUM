// pnpm eval:revision [--cuantos 20] [--desde 1] [--tope 1]: cuántas contradicciones sembradas halla la revisión con IA y cuántas
// inventa en casos limpios. La meta es hallar al menos el 90 % y no inventar ninguna.
import { parseArgs } from "node:util";
import { crearClienteIA } from "#sdk/claude.ts";
import { reviewCase } from "#sdk/reviewCase.ts";
import { automatico, NOTARIA } from "./casos.ts";
import { type Prueba, pruebas } from "./contradicciones.ts";

const { values } = parseArgs({
  options: {
    cuantos: { type: "string", default: "20" },
    desde: { type: "string", default: "1" },
    tope: { type: "string", default: "1" },
  },
});
const apiKey = process.env.ANTHROPIC_API_KEY;
if (!apiKey) throw new Error("Falta ANTHROPIC_API_KEY en el archivo .env.");
const tope = Number(values.tope);
const catalogo = automatico();
let gastado = 0;
const ia = crearClienteIA({
  apiKey,
  autorizar: async () => {
    if (gastado >= tope) throw new Error(`Se llegó al tope de US$${tope}`);
  },
  registrar: async (u) => {
    gastado += u.costo;
  },
});

const cola = pruebas(Number(values.cuantos), Number(values.desde));
const total = cola.length;
const mal: string[] = [];
const cuenta = { sembradas: 0, halladas: 0, limpios: 0, inventadas: 0 };
const medir = async ({ semilla, siembra, caso }: Prueba) => {
  const hallazgos = await reviewCase(caso, catalogo, NOTARIA, ia);
  if (siembra) {
    cuenta.sembradas++;
    if (hallazgos?.length) cuenta.halladas++;
    else mal.push(`${semilla}: no vio "${siembra}"`);
  } else {
    cuenta.limpios++;
    if (hallazgos?.length !== 0) {
      cuenta.inventadas++;
      mal.push(`${semilla}: inventó ${hallazgos?.map((h) => h.mensaje).join(" / ") ?? "(sin respuesta)"}`);
    }
  }
};
await Promise.all(
  Array.from({ length: 6 }, async () => {
    for (let p = cola.shift(); p; p = cola.shift()) await medir(p);
  }),
);
console.log(`${total} revisiones, US$${gastado.toFixed(3)}.
Halló ${cuenta.halladas} de ${cuenta.sembradas} contradicciones; inventó en ${cuenta.inventadas} de ${cuenta.limpios} casos limpios.
${mal.join("\n")}`);
process.exitCode = cuenta.halladas >= 0.9 * cuenta.sembradas && !cuenta.inventadas ? 0 : 1;
