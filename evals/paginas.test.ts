// Vive en evals/ porque abre archivos de la imprenta, que necesita un navegador.
import sharp from "sharp";
import { afterAll, beforeAll, expect, test } from "vitest";
import { type Abierto, abrirArchivo, tokensDe } from "#sdk/paginas.ts";
import { CASOS, expediente } from "./expediente.ts";
import { type Archivo, abrirImprenta, type Entrada } from "./imprimir.ts";

const archivos: Archivo[] = [];
const abiertos: Abierto[] = [];
beforeAll(async () => {
  const imprenta = await abrirImprenta();
  const semillas = [1, CASOS.indexOf("ocr-equivocado") * 3, CASOS.indexOf("pdf-mixto") * 3];
  archivos.push(...(await Promise.all(semillas.map((s) => imprenta.imprimir(expediente(s))))).flat());
  await imprenta.cerrar();
}, 60_000);
afterAll(() => Promise.all(abiertos.map((a) => a.cerrar())));

const abrir = async (a: Archivo) => {
  const abierto = await abrirArchivo(
    a.entrada === "foto"
      ? { clase: "fotos", contenidos: a.contenidos }
      : { clase: "pdf", contenido: a.contenidos[0] as Buffer },
  );
  abiertos.push(abierto);
  return abierto;
};
const de = (entrada: Entrada) => archivos.find((a) => a.entrada === entrada) as Archivo;

test.concurrent("distingue las páginas con texto de las que son imagen, también con OCR o mezcladas", async () => {
  for (const entrada of ["pdf", "escaneo", "ocr", "mixto", "foto"] as const) {
    const archivo = de(entrada);
    const { paginas } = await abrir(archivo);
    const dichas = new Map(archivo.documentos.flatMap((d) => d.paginas.map((p) => [p.n, p.texto])));
    expect(new Map(paginas.map((p) => [p.n, p.texto !== null])), entrada).toEqual(dichas);
  }
}, 60_000);

test.concurrent("el texto conserva lo que dice la página", async () => {
  const archivo = de("pdf");
  const { paginas } = await abrir(archivo);
  const inmueble = archivo.documentos[0]?.entidades.find((e) => e.clase === "inmueble");
  const matricula = inmueble?.datos.find((d) => d.campo === "inmueble.matricula")?.valor as string;
  expect(paginas.map((p) => p.texto).join("\n")).toContain(matricula);
}, 60_000);

test.concurrent("cada imagen cabe en lo que Claude admite, y cada versión es distinta", async () => {
  const { paginas } = await abrir(de("escaneo"));
  const pagina = paginas[0];
  if (!pagina) throw new Error("sin página");
  const versiones = await Promise.all([0, 1, 2, 3, 4, 5].map((v) => pagina.version(v)));
  const todas = [[(await pagina.imagen()).jpeg], ...versiones];
  for (const imagen of todas.flat()) {
    const { width, height } = await sharp(imagen).metadata();
    expect(Math.max(width, height)).toBeLessThanOrEqual(2576);
    expect(tokensDe(width, height)).toBeLessThanOrEqual(4784);
  }
  expect(versiones.map((v) => v.length)).toEqual([1, 2, 1, 2, 2, 1]);
  // Las dos mitades cuestan casi lo mismo que la página entera.
  for (const v of versiones) {
    const tokens = await Promise.all(
      v.map(async (jpeg) => {
        const { width, height } = await sharp(jpeg).metadata();
        return tokensDe(width, height);
      }),
    );
    expect(tokens.reduce((a, b) => a + b)).toBeLessThanOrEqual(4784 * 1.1);
  }
  expect(new Set(todas.map((v) => Buffer.concat(v).toString("base64"))).size).toBe(7);
  const { width, height } = await sharp((await pagina.imagen(600)).jpeg).metadata();
  expect(tokensDe(width, height)).toBeLessThanOrEqual(600);
}, 60_000);

test.concurrent("un recorte amplía solo esa parte", async () => {
  const { paginas } = await abrir(de("escaneo"));
  const recorte = await paginas[0]?.recorte([0.1, 0.1, 0.5, 0.2]);
  const { width, height } = await sharp(recorte).metadata();
  expect(width / height).toBeGreaterThan(2);
  const ampliadas = await Promise.all([0, 1, 2].map((v) => paginas[0]?.ampliada([0.1, 0.1, 0.2, 0.12], v)));
  const chico = await sharp(await paginas[0]?.recorte([0.1, 0.1, 0.2, 0.12])).metadata();
  expect((await sharp(ampliadas[0]).metadata()).width).toBeGreaterThan(chico.width * 2);
  expect(new Set(ampliadas.map((b) => b?.toString("base64"))).size).toBe(3);
}, 60_000);
