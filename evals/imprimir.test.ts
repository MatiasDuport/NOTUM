import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import { afterAll, beforeAll, expect, test } from "vitest";
import { CASOS, type CasoDificil, expediente } from "./expediente.ts";
import { type Archivo, abrirImprenta, type Imprenta } from "./imprimir.ts";

let imprenta: Imprenta;
beforeAll(async () => {
  imprenta = await abrirImprenta();
  // Se imprimen a la vez; cada prueba espera los suyos.
  for (const semilla of [1, 2, 4, 5]) imprimir(semilla).catch(() => {});
}, 60_000);
afterAll(() => imprenta?.cerrar());

const entregas = new Map<number, Promise<Archivo[]>>();
const imprimir = (semilla: number) => {
  const ya = entregas.get(semilla) ?? imprenta.imprimir(expediente(semilla));
  entregas.set(semilla, ya);
  return ya;
};
const con = (caso: CasoDificil) => imprimir(CASOS.indexOf(caso) * 3);

async function paginas(pdf: Buffer): Promise<string[]> {
  const doc = await getDocument({ data: new Uint8Array(pdf), verbosity: 0 }).promise;
  const textos: string[] = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const { items } = await (await doc.getPage(n)).getTextContent();
    textos.push(items.map((i) => ("str" in i ? i.str : "")).join(" "));
  }
  return textos;
}
const primero = (a: Archivo) => a.contenidos[0] as Buffer;
const esJpeg = (b: Buffer) => b.subarray(0, 3).toString("hex") === "ffd8ff";

test.concurrent("cada archivo trae las páginas que dice su respuesta, y ninguna queda sin documento", async () => {
  for (const semilla of [1, 2, 4, 5]) {
    for (const a of await imprimir(semilla)) {
      const dichas = new Set(a.documentos.flatMap((d) => d.paginas.map((p) => p.n)));
      const esPdf = a.entrada !== "foto";
      const hay = esPdf ? (await paginas(primero(a))).length : a.contenidos.length;
      expect([...dichas].sort((x, y) => x - y)).toEqual(Array.from({ length: hay }, (_, i) => i + 1));
      if (!esPdf) expect(a.contenidos.every(esJpeg)).toBe(true);
    }
  }
}, 60_000);

test.concurrent("un PDF con texto lo trae y lleva la marca; un escaneo o fotocopia no trae texto", async () => {
  const archivos = (await Promise.all([1, 2, 4, 5].map(imprimir))).flat();
  for (const entrada of ["pdf", "escaneo", "fotocopia", "foto"])
    expect(
      archivos.some((a) => a.entrada === entrada),
      entrada,
    ).toBe(true);
  for (const a of archivos.filter((x) => x.entrada !== "foto"))
    for (const texto of await paginas(primero(a)))
      if (a.entrada === "pdf") expect(texto).toContain("MUESTRA SIN VALOR");
      else expect(texto.trim()).toBe("");
}, 60_000);

test.concurrent("todo en un PDF: un solo archivo con todos los documentos", async () => {
  const archivos = await con("todo-en-un-pdf");
  expect(archivos).toHaveLength(1);
  expect(archivos[0]?.documentos).toHaveLength(expediente(CASOS.indexOf("todo-en-un-pdf") * 3).piezas.length);
}, 60_000);

test.concurrent("PDF mixto: páginas con texto y páginas de imagen", async () => {
  const mixto = (await con("pdf-mixto")).find((a) => a.entrada === "mixto") as Archivo;
  const textos = await paginas(primero(mixto));
  const segun = mixto.documentos.flatMap((d) => d.paginas);
  for (const p of segun) expect(textos[p.n - 1]?.trim() !== "").toBe(p.texto);
  expect(new Set(segun.map((p) => p.texto))).toEqual(new Set([true, false]));
}, 60_000);

test.concurrent("PDF con clave: no se puede abrir", async () => {
  const cerrado = (await con("pdf-con-clave")).find((a) => a.rechazo === "clave") as Archivo;
  await expect(paginas(primero(cerrado))).rejects.toMatchObject({ name: "PasswordException" });
}, 60_000);

test.concurrent("escaneo con OCR equivocado: trae texto, pero con cifras cambiadas, y cuenta como imagen", async () => {
  const semilla = CASOS.indexOf("ocr-equivocado") * 3;
  const a = (await imprimir(semilla)).find((x) => x.entrada === "ocr") as Archivo;
  const texto = (await paginas(primero(a))).join(" ");
  const matricula = a.documentos[0]?.entidades
    .find((e) => e.clase === "inmueble")
    ?.datos.find((d) => d.campo === "inmueble.matricula")?.valor as string;
  expect(texto).toContain("CERTIFICADO DE TRADICION");
  expect(texto).not.toContain(matricula);
  expect(a.documentos.flatMap((d) => d.paginas).some((p) => p.texto)).toBe(false);
}, 60_000);

test.concurrent("cédulas: dos en una foto, y los frentes aparte de los reversos", async () => {
  const juntas = (await con("dos-cedulas-en-una-foto")).find((a) => a.documentos[0]?.tipo === "identidad");
  expect(juntas?.documentos.slice(0, 2).map((d) => d.paginas.map((p) => p.n))).toEqual([[1], [1]]);
  const aparte = (await con("frentes-y-reversos")).find((a) => a.documentos[0]?.tipo === "identidad");
  expect((aparte?.documentos.length ?? 0) > 1).toBe(true);
  for (const d of aparte?.documentos ?? []) expect(d.paginas.map((p) => p.n)).toEqual([1, 2]);
}, 60_000);
