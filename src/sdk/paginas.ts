import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { getDocument, OPS, type PDFDocumentProxy, type PDFPageProxy } from "pdfjs-dist/legacy/build/pdf.mjs";
import sharp, { type Sharp } from "sharp";

export type Archivo = { clase: "pdf"; contenido: Buffer } | { clase: "fotos"; contenidos: Buffer[] };

/** x1, y1, x2, y2, de 0 a 1 sobre la página. */
export type Recuadro = [number, number, number, number];

export type Pagina = {
  n: number;
  /** null = hay que leerla como imagen. */
  texto: string | null;
  /** JPEG de la página entera, sin pasar de esos tokens. */
  imagen(maxTokens?: number): Promise<{ jpeg: Buffer; ancho: number; alto: number }>;
  /** La página para una relectura: `v` elige una de seis versiones distintas. */
  version(v: number, recuadro?: Recuadro): Promise<Buffer[]>;
  recorte(recuadro: Recuadro): Promise<Buffer>;
};
export type Abierto = { paginas: Pagina[]; cerrar(): Promise<void> };

export const LIMITES = { mb: 50, paginas: 200, fotos: 12 };
const MOTIVOS = {
  clave: "El PDF tiene clave. Quítala y vuelve a subirlo.",
  danado: "El PDF está dañado o incompleto. Descárgalo o escanéalo de nuevo.",
  paginas: `El PDF tiene más de ${LIMITES.paginas} páginas. Súbelo en partes.`,
  tamano: `El archivo pesa más de ${LIMITES.mb} MB. Súbelo en partes.`,
  formato: "La foto no es JPEG ni PNG. Cambia el formato en el teléfono o toma la foto desde NOTUM.",
  cantidad: `Son más de ${LIMITES.fotos} fotos. Súbelas en dos grupos.`,
};
export class ArchivoRechazado extends Error {
  readonly motivo: keyof typeof MOTIVOS;
  constructor(motivo: keyof typeof MOTIVOS) {
    super(MOTIVOS[motivo]);
    this.name = "ArchivoRechazado";
    this.motivo = motivo;
  }
}

// Lo más que Claude ve de una imagen; una mayor la reduce él y los recuadros dejan de coincidir.
const LADO = 2576;
export const TOKENS_IMAGEN = 4784;
export const tokensDe = (ancho: number, alto: number): number => Math.ceil(ancho / 28) * Math.ceil(alto / 28);

function medida(ancho: number, alto: number, maxTokens: number): [number, number] {
  let escala = Math.min(1, LADO / Math.max(ancho, alto), Math.sqrt((maxTokens * 784) / (ancho * alto)));
  const a = (n: number) => Math.max(1, Math.floor(n * escala));
  while (tokensDe(a(ancho), a(alto)) > maxTokens) escala *= 0.99;
  return [a(ancho), a(alto)];
}

/** Qué tan nítida es una foto; se mide a un tamaño fijo para poder comparar teléfonos. */
export async function nitidez(foto: Buffer): Promise<number> {
  const reducida = await sharp(foto).rotate().resize(1200, 1200, { fit: "inside" }).grayscale().toBuffer();
  return (await sharp(reducida).stats()).sharpness;
}

type Tono = "original" | "clara" | "nitida" | "gris";
const VERSIONES: { mitades: boolean; tono: Tono }[] = [
  { mitades: false, tono: "clara" },
  { mitades: true, tono: "nitida" },
  { mitades: false, tono: "gris" },
  { mitades: true, tono: "clara" },
  { mitades: true, tono: "gris" },
  { mitades: false, tono: "nitida" },
];
const conTono = (s: Sharp, tono: Tono): Sharp => {
  if (tono === "clara") return s.linear(1.12, 12);
  if (tono === "nitida") return s.sharpen({ sigma: 1.2 });
  return tono === "gris" ? s.grayscale().normalise() : s;
};

/** Una página a partir de su imagen original, que solo se produce si hace falta. */
function pagina(n: number, texto: string | null, original: () => Promise<Buffer>): Pagina {
  let guardada: Promise<{ datos: Buffer; ancho: number; alto: number }> | undefined;
  const base = () => {
    guardada ??= original().then(async (datos) => {
      const { width, height } = await sharp(datos).metadata();
      return { datos, ancho: width, alto: height };
    });
    return guardada;
  };
  const sacar = async ([x1, y1, x2, y2]: Recuadro, tono: Tono, maxTokens = TOKENS_IMAGEN) => {
    const { datos, ancho, alto } = await base();
    const left = Math.floor(x1 * ancho);
    const top = Math.floor(y1 * alto);
    const width = Math.max(1, Math.min(ancho - left, Math.ceil((x2 - x1) * ancho)));
    const height = Math.max(1, Math.min(alto - top, Math.ceil((y2 - y1) * alto)));
    const [w, h] = medida(width, height, maxTokens);
    const recortada = sharp(datos).extract({ left, top, width, height }).resize(w, h, { fit: "fill" });
    return { jpeg: await conTono(recortada, tono).jpeg({ quality: 88 }).toBuffer(), ancho: w, alto: h };
  };
  const TODA: Recuadro = [0, 0, 1, 1];
  return {
    n,
    texto,
    imagen: (maxTokens) => sacar(TODA, "original", maxTokens),
    recorte: async (recuadro) => (await sacar(recuadro, "original")).jpeg,
    version(v, recuadro = TODA) {
      const { mitades, tono } = VERSIONES[v % VERSIONES.length] as (typeof VERSIONES)[number];
      const [x1, y1, x2, y2] = recuadro;
      const a = (p: number) => y1 + (y2 - y1) * p;
      // Las mitades se montan para no partir un renglón.
      const partes: Recuadro[] = mitades ? [[x1, y1, x2, a(0.55)], [x1, a(0.45), x2, y2]] : [recuadro]; // biome-ignore format: se lee mejor junto
      return Promise.all(partes.map(async (p) => (await sacar(p, tono)).jpeg));
    },
  };
}

/** `solo`: las páginas de un PDF que hacen falta, para no recorrerlo entero. */
export async function abrirArchivo(archivo: Archivo, solo?: number[]): Promise<Abierto> {
  const contenidos = archivo.clase === "pdf" ? [archivo.contenido] : archivo.contenidos;
  if (contenidos.reduce((s, c) => s + c.length, 0) > LIMITES.mb * 1024 * 1024)
    throw new ArchivoRechazado("tamano");
  return archivo.clase === "pdf" ? abrirPdf(archivo.contenido, solo) : abrirFotos(archivo.contenidos);
}

async function abrirFotos(contenidos: Buffer[]): Promise<Abierto> {
  if (contenidos.length > LIMITES.fotos) throw new ArchivoRechazado("cantidad");
  const paginas = await Promise.all(
    contenidos.map(async (c, i) => {
      const { format } = await sharp(c)
        .metadata()
        .catch(() => ({ format: null }));
      if (format !== "jpeg" && format !== "png") throw new ArchivoRechazado("formato");
      return pagina(i + 1, null, () =>
        sharp(c).rotate().flatten({ background: "#fff" }).jpeg({ quality: 92 }).toBuffer(),
      );
    }),
  );
  return { paginas, cerrar: async () => {} };
}

const RECURSOS = join(dirname(fileURLToPath(import.meta.resolve("pdfjs-dist/package.json"))), "/");
/** Lado mayor con que se dibuja una página: más que lo que ve Claude, para que una mitad gane detalle. */
const LADO_ORIGINAL = 3300;

async function abrirPdf(contenido: Buffer, solo?: number[]): Promise<Abierto> {
  const carga = getDocument({
    data: new Uint8Array(contenido),
    verbosity: 0,
    cMapUrl: `${RECURSOS}cmaps/`,
    standardFontDataUrl: `${RECURSOS}standard_fonts/`,
    wasmUrl: `${RECURSOS}wasm/`,
  });
  let doc: PDFDocumentProxy;
  try {
    doc = await carga.promise;
  } catch (e) {
    await carga.destroy();
    throw new ArchivoRechazado((e as Error).name === "PasswordException" ? "clave" : "danado");
  }
  const cerrar = () => carga.destroy();
  try {
    if (doc.numPages > LIMITES.paginas) throw new ArchivoRechazado("paginas");
    const paginas: Pagina[] = [];
    for (let n = 1; n <= doc.numPages; n++) {
      if (solo && !solo.includes(n)) continue;
      const p = await doc.getPage(n);
      paginas.push(pagina(n, await textoVisible(p), () => dibujar(doc, p)));
    }
    return { paginas, cerrar };
  } catch (e) {
    await cerrar();
    throw e instanceof ArchivoRechazado ? e : new ArchivoRechazado("danado");
  }
}

async function dibujar(doc: PDFDocumentProxy, p: PDFPageProxy): Promise<Buffer> {
  const { width, height } = p.getViewport({ scale: 1 });
  const viewport = p.getViewport({ scale: LADO_ORIGINAL / Math.max(width, height) });
  // biome-ignore lint/suspicious/noExplicitAny: pdfjs no declara la fábrica de lienzos de Node
  const lienzo = (doc.canvasFactory as any).create(viewport.width, viewport.height);
  await p.render({ canvas: null, canvasContext: lienzo.context, viewport, background: "#fff" }).promise;
  p.cleanup();
  return lienzo.canvas.toBuffer("image/jpeg", 92);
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
