// pnpm muestras [--desde 0] [--cuantos 50]: guarda expedientes ficticios en evals/muestras/<semilla>/.
// Para ajustar se usan las semillas 0 a 49; para demostrar, otras que no se hayan visto (usadas: 1000 a 1257 y 2000 a 2299).
import { mkdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { expediente } from "./expediente.ts";
import { abrirImprenta } from "./imprimir.ts";

const { values } = parseArgs({
  options: { desde: { type: "string", default: "0" }, cuantos: { type: "string", default: "50" } },
});
const [desde, cuantos] = [Number(values.desde), Number(values.cuantos)];
if (!Number.isInteger(desde) || desde < 0 || !Number.isInteger(cuantos) || cuantos < 1)
  throw new Error("--desde y --cuantos deben ser enteros positivos");

const destino = join(import.meta.dirname, "muestras");
const semillas = Array.from({ length: cuantos }, (_, i) => desde + i);
const imprenta = await abrirImprenta();
let archivos = 0;

async function guardar(semilla: number): Promise<void> {
  const e = expediente(semilla);
  const carpeta = join(destino, String(semilla));
  await rm(carpeta, { recursive: true, force: true });
  await mkdir(carpeta, { recursive: true });
  const indice = [];
  for (const [i, { contenidos, ...resto }] of (await imprenta.imprimir(e)).entries()) {
    const nombres = contenidos.map((_, j) =>
      resto.entrada === "foto" ? `${i + 1}-${j + 1}.jpg` : `${i + 1}.pdf`,
    );
    await Promise.all(contenidos.map((c, j) => writeFile(join(carpeta, nombres[j] as string), c)));
    indice.push({ nombres, ...resto });
    archivos += nombres.length;
  }
  const respuesta = { semilla, casos: e.casos, estado: e.estado, archivos: indice };
  await writeFile(join(carpeta, "respuesta.json"), JSON.stringify(respuesta, null, 1));
}

try {
  await Promise.all(
    Array.from({ length: imprenta.aLaVez }, async () => {
      for (let s = semillas.shift(); s !== undefined; s = semillas.shift()) await guardar(s);
    }),
  );
  console.log(`${cuantos} expedientes, ${archivos} archivos, en ${destino}`);
} finally {
  await imprenta.cerrar();
}
