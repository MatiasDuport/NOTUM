// pnpm eval:firmados <carpeta> [--tope 20]: mide la automatización con expedientes que la notaría ya firmó.
//
// Cada subcarpeta es un expediente: `actos.txt` (por ejemplo, "compraventa, hipoteca-abierta"), la escritura
// firmada en `escritura.pdf` o fotos `escritura-1.jpg`…, y los anexos con cualquier otro nombre, en PDF, JPG o PNG.
//   1. La primera vez los procesa y deja en cada subcarpeta `diferencias.csv`.
//   2. Una persona escribe en la columna "acierta" quién tiene razón: notum o escritura.
//   3. Con --cerrar se suma todo en evals/resultados/, sin datos personales.
// Los documentos y las diferencias no salen de esa carpeta, salvo lo que lee Claude.
import { existsSync } from "node:fs";
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { type Catalogo, cargarCatalogo } from "#sdk/catalogo.ts";
import { crearClienteIA, MODELO } from "#sdk/claude.ts";
import { extractDocuments } from "#sdk/extractDocuments.ts";
import { type Abierto, abrirArchivo } from "#sdk/paginas.ts";
import { NOTARIA } from "./casos.ts";
import { type Cotejo, cotejar, type Diferencia, paraEscritura } from "./cotejo.ts";
import { conReintentos, procesar } from "./medir.ts";

const COLUMNAS = ["acierta", "dato", "de quién", "NOTUM", "escritura"];
const celda = (v: string) => `"${v.replaceAll('"', '""')}"`;
/** Con punto y coma y marca de orden: así lo abre Excel en español. */
export const enCsv = (ds: Diferencia[], catalogo: Catalogo): string =>
  `\uFEFF${[
    COLUMNAS,
    ...ds.map((d) => ["", catalogo.campos[d.campo]?.nombre ?? d.campo, d.quien, d.notum, d.escritura]),
  ]
    .map((f) => f.map(celda).join(";"))
    .join("\r\n")}\r\n`;
/** La primera columna de cada fila, aunque Excel haya quitado las comillas. */
export const veredictos = (csv: string): string[] => {
  const filas: string[] = [];
  let [dentro, fila] = [false, ""];
  for (const c of csv.replace(/^\uFEFF/, "")) {
    if (c === '"') dentro = !dentro;
    if (c === "\n" && !dentro) {
      filas.push(fila);
      fila = "";
    } else fila += c;
  }
  if (fila.trim()) filas.push(fila);
  return filas.slice(1).map((f) => (f.split(/[;,]/)[0] ?? "").replaceAll('"', "").trim().toLowerCase());
};

type Guardado = Omit<Cotejo, "diferencias"> & {
  diferencias: Pick<Diferencia, "respaldo" | "de" | "campo">[];
  costo: number;
};

/** Suma los expedientes ya decididos. Solo cuentas: ningún valor. */
export function cerrar(expedientes: { guardado: Guardado; aciertos: string[] }[]) {
  const porRespaldo: Record<string, { total: number; mal: number }> = {};
  const porCampo: Record<string, number> = {};
  let conErrorSinAviso = 0;
  for (const { guardado: g, aciertos } of expedientes) {
    const malas = g.diferencias.filter((_, i) => aciertos[i] === "escritura");
    if (malas.length) conErrorSinAviso++;
    const sumar = (a: Guardado["iguales"][number], que: "total" | "mal") => {
      for (const de of a.de) {
        const k = `${a.respaldo} · ${de}`;
        porRespaldo[k] ??= { total: 0, mal: 0 };
        porRespaldo[k][que]++;
      }
    };
    for (const a of [...g.iguales, ...g.diferencias]) sumar(a, "total");
    for (const a of malas) {
      sumar(a, "mal");
      porCampo[a.campo] = (porCampo[a.campo] ?? 0) + 1;
    }
  }
  return {
    expedientes: expedientes.length,
    conErrorSinAviso,
    sinPreguntas: expedientes.filter((e) => !e.guardado.dudas).length,
    sinVerificar: expedientes.reduce((s, e) => s + e.guardado.sinVerificar, 0),
    costo: expedientes.reduce((s, e) => s + e.guardado.costo, 0),
    porRespaldo: Object.fromEntries(Object.entries(porRespaldo).sort()),
    erroresPorCampo: porCampo,
  };
}

if (import.meta.main) {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: { tope: { type: "string", default: "20" }, cerrar: { type: "boolean", default: false } },
  });
  const [carpeta] = positionals;
  if (!carpeta) throw new Error("Uso: pnpm eval:firmados <carpeta> [--tope 20] [--cerrar]");
  const tope = Number(values.tope);
  if (!(tope > 0)) throw new Error("--tope debe ser un número positivo");
  const catalogo = cargarCatalogo();
  const suyas = (await readdir(carpeta, { withFileTypes: true })).filter((d) => d.isDirectory());

  if (values.cerrar) {
    const listos = [];
    const faltan: string[] = [];
    for (const { name } of suyas) {
      const aqui = (f: string) => join(carpeta, name, f);
      if (!existsSync(aqui("cotejo.json"))) {
        faltan.push(`${name}: sin procesar`);
        continue;
      }
      const guardado: Guardado = JSON.parse(await readFile(aqui("cotejo.json"), "utf8"));
      const aciertos = veredictos(await readFile(aqui("diferencias.csv"), "utf8"));
      const vacias = guardado.diferencias.filter((_, i) => !/^(notum|escritura)$/.test(aciertos[i] ?? ""));
      if (vacias.length || aciertos.length !== guardado.diferencias.length)
        faltan.push(`${name}: ${vacias.length} sin decidir`);
      else listos.push({ guardado, aciertos });
    }
    if (faltan.length) throw new Error(`Falta decidir quién acierta:\n${faltan.join("\n")}`);
    const resumen = { fecha: new Date().toISOString().slice(0, 10), modelo: MODELO, ...cerrar(listos) };
    const destino = join(import.meta.dirname, "resultados", `firmados-${resumen.fecha}.json`);
    await mkdir(join(destino, ".."), { recursive: true });
    await writeFile(destino, `${JSON.stringify(resumen, null, 2)}\n`);
    console.log(resumen);
  } else {
    const apiKey = process.env.ANTHROPIC_API_KEY;
    if (!apiKey) throw new Error("Falta ANTHROPIC_API_KEY en el archivo .env.");
    let gastado = 0;
    for (const { name } of suyas) {
      const aqui = (f: string) => join(carpeta, name, f);
      // Lo ya procesado no se vuelve a pagar ni pisa lo que alguien decidió.
      if (existsSync(aqui("cotejo.json"))) continue;
      const antes = gastado;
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
      const actos = (await readFile(aqui("actos.txt"), "utf8")).split(/[\s,]+/).filter(Boolean);
      for (const a of actos) if (!catalogo.actos[a]) throw new Error(`${name}: no existe el acto ${a}`);
      const archivos = (await readdir(join(carpeta, name)))
        .filter((f) => /\.(pdf|jpe?g|png)$/i.test(f))
        .sort();
      const abiertos: Abierto[] = [];
      const abrir = async (nombres: string[]): Promise<Abierto> => {
        const contenidos = await Promise.all(nombres.map((f) => readFile(aqui(f))));
        const abierto = await abrirArchivo(
          /\.pdf$/i.test(nombres[0] ?? "")
            ? { clase: "pdf", contenido: contenidos[0] as Buffer }
            : { clase: "fotos", contenidos },
        );
        abiertos.push(abierto);
        return abierto;
      };
      try {
        const firmada = archivos.filter((f) => /^escritura[.-]/i.test(f));
        const anexos = archivos.filter((f) => !firmada.includes(f));
        if (!firmada.length || !anexos.length) throw new Error("falta la escritura o los anexos");
        const entregados = [];
        for (const f of anexos)
          entregados.push({ entrada: "foto" as const, abierto: await abrir([f]), documentos: [] });
        const [{ caso }, escritura] = await Promise.all([
          procesar(entregados, catalogo, () => ia),
          abrir(firmada).then((a) => extractDocuments(a, paraEscritura(catalogo), ia)),
        ]);
        const leido = { ...caso, actos: actos.map((id) => ({ id })) };
        const { diferencias, ...resto } = cotejar(leido, escritura, catalogo, NOTARIA);
        const guardado: Guardado = {
          ...resto,
          diferencias: diferencias.map(({ respaldo, de, campo }) => ({ respaldo, de, campo })),
          costo: gastado - antes,
        };
        await writeFile(aqui("diferencias.csv"), enCsv(diferencias, catalogo));
        await writeFile(aqui("cotejo.json"), JSON.stringify(guardado));
        console.log(`${name}: ${resto.iguales.length} iguales, ${diferencias.length} por decidir`);
      } catch (e) {
        console.error(`${name}: ${(e as Error).message}`);
        if (gastado >= tope) break;
      } finally {
        await Promise.all(abiertos.map((a) => a.cerrar()));
      }
    }
    console.log(`Gastado: US$${gastado.toFixed(2)}. Decide cada diferencia y vuelve con --cerrar.`);
  }
}
