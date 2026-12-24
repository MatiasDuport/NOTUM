import { readFileSync } from "node:fs";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import PizZip from "pizzip";
import { beforeAll, describe, expect, test } from "vitest";
import { type Bloque, enParrafos } from "#shared/minuta.ts";
import { armarCaso, automatico, NOTARIA } from "../../evals/casos.ts";
import { exportMinute } from "./exportMinute.ts";
import { generateMinute } from "./generateMinute.ts";

const GOTENBERG = process.env.GOTENBERG_URL ?? "http://127.0.0.1:3080";
const catalogo = automatico();
const bloque = (id: string, base: string): Bloque => ({
  id,
  base,
  parrafos: enParrafos(base),
  editado: false,
  revisar: false,
});
const minuta = (expediente: number, actos = ["compraventa"]) =>
  generateMinute(armarCaso({ actos, expediente }, catalogo), catalogo, NOTARIA);
const docx = (b: Bloque[], borrador = false) =>
  exportMinute(b, { formato: "docx", borrador, gotenberg: GOTENBERG });
const parte = (archivo: Buffer, nombre: string) => new PizZip(archivo).file(nombre)?.asText() ?? "";
const parrafos = (xml: string) =>
  (xml.match(/<w:p[ >].*?<\/w:p>/gs) ?? []).map((p) => ({
    estilo: p.match(/w:pStyle w:val="(\w+)"/)?.[1],
    texto: [...p.matchAll(/<w:t(?: [^>]*)?>([^<]*)<\/w:t>|(<w:tab\/>)/g)]
      .map((m) => (m[2] ? "\t" : m[1]))
      .join(""),
  }));

describe("Word", () => {
  test("la hoja y los estilos son los de la Resolución 15912", async () => {
    const archivo = await docx(minuta(36));
    const xml = parte(archivo, "word/document.xml");
    expect(xml).toContain('<w:pgSz w:w="12240" w:h="15840"/>');
    expect(xml).toMatch(/w:top="1701" w:right="1134" w:bottom="510" w:left="1701"/);
    expect(parte(archivo, "word/settings.xml")).toContain("<w:mirrorMargins/>");
    const estilos = parte(archivo, "word/styles.xml");
    expect(estilos).toMatch(/w:ascii="Arial".*<w:sz w:val="24"\/>.*w:line="360" w:lineRule="auto"/s);
    expect(estilos).toMatch(
      /w:styleId="Cuerpo".*?w:val="right" w:leader="hyphen" w:pos="9405".*?<w:jc w:val="both"\/>/s,
    );
  });
  test("cada párrafo cierra con su tabulador y ninguno queda vacío", async () => {
    const todos = parrafos(parte(await docx(minuta(36)), "word/document.xml"));
    const cuerpo = todos.filter((p) => p.estilo === "Cuerpo");
    expect(cuerpo.length).toBeGreaterThan(30);
    for (const p of cuerpo) expect(p.texto).toMatch(/^[^\t]+\t$/);
    for (const p of todos.filter((p) => p.estilo === "Titulo")) expect(p.texto).toMatch(/^\t[^\t]+\t$/);
    expect(todos.map((p) => p.texto).join()).not.toMatch(/undefined|[{}]/);
  });
  test("numera las cláusulas y respeta la negrita, los pendientes y los símbolos", async () => {
    const xml = parte(
      await docx([
        bloque("a/titulo", "Venta <A> & B"),
        bloque("a/uno", "**OBJETO:** Vende\tel\n lote [PENDIENTE: área] {hoy}"),
        bloque("a/dos", "Dos"),
        bloque("a/vacia", ""),
      ]),
      "word/document.xml",
    );
    expect(
      parrafos(xml)
        .map((p) => p.texto)
        .filter(Boolean),
    ).toEqual([
      "\tVenta &lt;A&gt; &amp; B\t",
      "PRIMERA. OBJETO: Vende el lote [PENDIENTE: área] {hoy}\t",
      "SEGUNDA. Dos\t",
    ]);
    expect(xml).toMatch(/<w:highlight w:val="yellow"\/><\/w:rPr><w:t[^>]*>\[PENDIENTE: área\]/);
    expect(xml).toMatch(/<w:rPr><w:b\/><\/w:rPr><w:t[^>]*>OBJETO:/);
  });
  test("la cláusula de firma a ruego va en el texto, no con las firmas", async () => {
    const xml = parte(
      await docx([bloque("cierre/firma-ruego/p1", "**FIRMA A RUEGO:** Rogó")]),
      "word/document.xml",
    );
    expect(parrafos(xml).map((p) => p.texto)).toContain("FIRMA A RUEGO: Rogó\t");
  });
  test("solo el borrador lo dice", async () => {
    expect(parte(await docx(minuta(36), true), "word/header1.xml")).toContain("BORRADOR");
    expect(parte(await docx(minuta(36)), "word/header1.xml")).not.toContain("BORRADOR");
  });
});

// En GitHub siempre corre; en un equipo sin Docker se salta y Vitest lo dice.
const hay = await fetch(`${GOTENBERG}/health`).then(
  (r) => r.ok,
  () => false,
);
if (process.env.CI && !hay) throw new Error("Falta Gotenberg: docker compose up -d gotenberg");

type Renglon = { texto: string; y: number; desde: number; hasta: number };
async function medir(bloques: Bloque[]) {
  const pdf = await exportMinute(bloques, { formato: "pdf", borrador: false, gotenberg: GOTENBERG });
  const carga = getDocument({ data: new Uint8Array(pdf), verbosity: 0 });
  const doc = await carga.promise;
  const paginas: { ancho: number; alto: number; renglones: Renglon[] }[] = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const p = await doc.getPage(n);
    const { width, height } = p.getViewport({ scale: 1 });
    const porY = new Map<number, Renglon>();
    for (const i of (await p.getTextContent()).items) {
      if (!("str" in i) || !i.str.trim()) continue;
      const [x, y] = [i.transform[4] as number, Math.round(i.transform[5] as number)];
      const r = porY.get(y) ?? { texto: "", y, desde: x, hasta: x };
      r.texto += i.str;
      r.desde = Math.min(r.desde, x);
      r.hasta = Math.max(r.hasta, x + i.width);
      porY.set(y, r);
    }
    paginas.push({ ancho: width, alto: height, renglones: [...porY.values()].sort((a, b) => b.y - a.y) });
  }
  await carga.destroy();
  return paginas;
}

describe.skipIf(!hay)("PDF", () => {
  const DIFICIL = [
    bloque("compraventa/titulo", "W".repeat(30)),
    // Largos de renglón distintos: alguno termina justo en el margen.
    ...Array.from({ length: 90 }, (_, i) => bloque(`compraventa/c${i}`, `${"ii ".repeat(90 + i)}fin.`)),
    bloque("compraventa/banco", "Texto del banco\n\n\n\n \t \n\ncon\t\ttabuladores   y saltos\nde línea"),
    ...Array.from({ length: 9 }, (_, i) =>
      bloque(`cierre/firma/${i}`, `**PERSONA ${i}**\n\nC.C. ${i}00\n\nCorreo: ________`),
    ),
  ];
  const paginas: Record<string, Awaited<ReturnType<typeof medir>>> = {};
  beforeAll(async () => {
    const [simple, varios, dificil] = await Promise.all([
      medir(minuta(36)),
      medir(minuta(19, ["cancelacion-hipoteca", "compraventa"])),
      medir(DIFICIL),
    ]);
    Object.assign(paginas, { simple, varios, dificil });
  }, 60_000);

  test("carta, con márgenes que se invierten en el reverso", () => {
    for (const hojas of Object.values(paginas))
      hojas.forEach((h, i) => {
        expect([h.ancho, h.alto]).toEqual([612, 792]);
        const izquierdo = i % 2 ? 56.7 : 85.05;
        expect(Math.min(...h.renglones.map((r) => r.desde))).toBeCloseTo(izquierdo, 0);
        expect(Math.max(...h.renglones.map((r) => r.hasta))).toBeLessThan(izquierdo + 471.5);
        expect(h.renglones[0]?.y).toBeLessThan(792 - 85);
        expect(h.renglones.at(-1)?.y).toBeGreaterThan(25);
      });
  });
  test("cada página de texto completa tiene al menos 32 renglones, sin huecos", () => {
    for (const hojas of Object.values(paginas)) {
      const conFirmas = hojas.findIndex((h) => h.renglones.some((r) => r.texto.startsWith("Correo:")));
      expect(conFirmas).toBeGreaterThan(1);
      // La anterior a la primera firma puede quedar corta.
      for (const h of hojas.slice(0, conFirmas - 1)) {
        expect(h.renglones.length).toBeGreaterThanOrEqual(32);
        const saltos = h.renglones.slice(1).map((r, i) => (h.renglones[i]?.y ?? 0) - r.y);
        expect(Math.max(...saltos)).toBeLessThan(23);
      }
    }
  });
  test("todo renglón llega hasta el margen derecho", () => {
    for (const hojas of Object.values(paginas))
      hojas.slice(0, 2).forEach((h, i) => {
        const derecho = (i % 2 ? 56.7 : 85.05) + 470.25;
        for (const r of h.renglones)
          expect({ r, falta: derecho - r.hasta > 6 }).toMatchObject({ falta: false });
      });
  });
  test("ninguna firma se parte entre dos páginas", () => {
    const firmas = (paginas.dificil ?? []).map((h) => {
      const t = h.renglones.map((r) => r.texto).join("\n");
      return ["PERSONA", "C.C.", "Correo:"].map((x) => t.split(x).length - 1);
    });
    for (const [a, b, c] of firmas) expect([b, c]).toEqual([a, a]);
    expect(firmas.reduce((n, [a = 0]) => n + a, 0)).toBe(9);
  });
  test("un título de 50 caracteres cabe en un renglón", async () => {
    const [h] = await medir([bloque("a/titulo", "Cancelación de patrimonio de familia inembargable x")]);
    expect(h?.renglones).toHaveLength(1);
    expect(h?.renglones[0]?.texto).toMatch(/^-+CANCELACIÓN.*X-+$/);
  });
  test("el servicio caído da un error claro", async () => {
    await expect(
      exportMinute([bloque("a/uno", "x")], { formato: "pdf", borrador: false, gotenberg: `${GOTENBERG}/no` }),
    ).rejects.toThrow("No se pudo crear el PDF (404)");
  });
});

test("la plantilla no trae datos de quien la editó", () => {
  const nombres = Object.keys(new PizZip(readFileSync("catalogo/base.docx")).files);
  expect(nombres.filter((n) => n.startsWith("docProps"))).toEqual([]);
});
