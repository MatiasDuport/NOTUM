// Abre un PDF en un proceso aparte (paginas.ts lo crea): si agota la memoria o se cuelga, muere solo él.
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { getDocument, OPS, type PDFDocumentProxy, type PDFPageProxy } from "pdfjs-dist/legacy/build/pdf.mjs";

/** El pedido 0 abre el PDF; los demás dibujan esa página. */
export type PedidoPdf = { n: number; contenido?: Uint8Array; maximo?: number; solo?: number[] };
export type RespuestaPdf =
  | { n: number; paginas?: { n: number; texto: string | null }[]; jpeg?: Uint8Array }
  | { n: number; motivo: "clave" | "danado" | "paginas" | "pesado" };

const RECURSOS = join(dirname(fileURLToPath(import.meta.resolve("pdfjs-dist/package.json"))), "/");
/** Lado mayor con que se dibuja una página: más que lo que ve Claude, para que una mitad gane detalle. */
const LADO = 3300;

let doc: PDFDocumentProxy | undefined;

async function abrir({
  n,
  contenido = new Uint8Array(),
  maximo = 0,
  solo,
}: PedidoPdf): Promise<RespuestaPdf> {
  try {
    doc = await getDocument({
      data: new Uint8Array(contenido),
      verbosity: 0,
      maxImageSize: 100_000_000,
      cMapUrl: `${RECURSOS}cmaps/`,
      standardFontDataUrl: `${RECURSOS}standard_fonts/`,
      wasmUrl: `${RECURSOS}wasm/`,
    }).promise;
  } catch (e) {
    return { n, motivo: (e as Error).name === "PasswordException" ? "clave" : "danado" };
  }
  if (doc.numPages > maximo) return { n, motivo: "paginas" };
  const paginas = [];
  for (let i = 1; i <= doc.numPages; i++) {
    if (solo && !solo.includes(i)) continue;
    const p = await doc.getPage(i);
    paginas.push({ n: i, texto: await textoVisible(p) });
    p.cleanup();
  }
  return { n, paginas };
}

process.on("message", async (p: PedidoPdf) => {
  const r = await (p.contenido ? abrir(p) : dibujar(p.n)).catch(
    (): RespuestaPdf => ({ n: p.n, motivo: "danado" }),
  );
  process.send?.(r);
});
// Si al contenedor le falta memoria, Linux corta primero este proceso y no el servicio.
if (process.platform === "linux") writeFileSync("/proc/self/oom_score_adj", "1000");

async function dibujar(n: number): Promise<RespuestaPdf> {
  if (!doc) return { n, motivo: "danado" };
  const p = await doc.getPage(n);
  const { width, height } = p.getViewport({ scale: 1 });
  const viewport = p.getViewport({ scale: LADO / Math.max(width, height) });
  // biome-ignore lint/suspicious/noExplicitAny: pdfjs no declara la fábrica de lienzos de Node
  const lienzo = (doc.canvasFactory as any).create(viewport.width, viewport.height);
  await p.render({ canvas: null, canvasContext: lienzo.context, viewport, background: "#fff" }).promise;
  p.cleanup();
  return { n, jpeg: lienzo.canvas.toBuffer("image/jpeg", 92) };
}

type Matriz = [number, number, number, number, number, number];

/** El texto de la página, o null si es un escaneo: el texto de un OCR trae sus errores. */
async function textoVisible(p: PDFPageProxy): Promise<string | null> {
  const { items } = await p.getTextContent();
  const texto = items.map((i) => ("str" in i ? i.str + (i.hasEOL ? "\n" : " ") : "")).join("");
  if (texto.replace(/\s/g, "").length < 20) return null;

  const { fnArray, argsArray } = await p.getOperatorList();
  const por = (a: Matriz, b: number[]): Matriz => {
    const [c0 = 1, c1 = 0, c2 = 0, c3 = 1] = b;
    return [a[0] * c0 + a[2] * c1, a[1] * c0 + a[3] * c1, a[0] * c2 + a[2] * c3, a[1] * c2 + a[3] * c3, 0, 0];
  };
  let actual: Matriz = [1, 0, 0, 1, 0, 0];
  const pila: Matriz[] = [];
  let cubierto = 0;
  for (const [i, op] of fnArray.entries()) {
    const args = argsArray[i];
    if (op === OPS.save) pila.push(actual);
    else if (op === OPS.restore) actual = pila.pop() ?? actual;
    else if (op === OPS.transform) actual = por(actual, args);
    else if (op === OPS.paintFormXObjectBegin) {
      pila.push(actual);
      if (args?.[0]) actual = por(actual, args[0]);
    } else if (op === OPS.paintFormXObjectEnd) actual = pila.pop() ?? actual;
    // Texto invisible: la capa de un OCR.
    else if (op === OPS.setTextRenderingMode && args?.[0] === 3) return null;
    else if (op === OPS.paintImageXObject || op === OPS.paintInlineImageXObject)
      cubierto += Math.abs(actual[0] * actual[3] - actual[1] * actual[2]);
  }
  const [x1 = 0, y1 = 0, x2 = 0, y2 = 0] = p.view;
  return cubierto >= 0.5 * (x2 - x1) * (y2 - y1) ? null : texto;
}
