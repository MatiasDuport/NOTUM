import { type ChildProcess, fork } from "node:child_process";
import { fileURLToPath } from "node:url";
import sharp, { type Sharp } from "sharp";
import type { PedidoPdf, RespuestaPdf } from "./pdf.ts";
import { Turnos } from "./turnos.ts";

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
  /** Un recorte pequeño, agrandado; `v` elige uno de tres tonos. */
  ampliada(recuadro: Recuadro, v: number): Promise<Buffer>;
};
export type Abierto = { paginas: Pagina[]; cerrar(): Promise<void> };

export const LIMITES = { mb: 50, paginas: 200, fotos: 12, megapixeles: 64 };
const MOTIVOS = {
  clave: "El PDF tiene clave. Quítala y vuelve a subirlo.",
  danado: "El PDF está dañado o incompleto. Descárgalo o escanéalo de nuevo.",
  pesado: "El PDF es demasiado complejo para abrirlo. Imprímelo o escanéalo como PDF nuevo y súbelo.",
  paginas: `El PDF tiene más de ${LIMITES.paginas} páginas. Súbelo en partes.`,
  tamano: `El archivo pesa más de ${LIMITES.mb} MB. Súbelo en partes.`,
  formato: "La foto no es JPEG ni PNG. Cambia el formato en el teléfono o toma la foto desde NOTUM.",
  pixeles: `La foto tiene más de ${LIMITES.megapixeles} megapíxeles. Bájale la resolución en la cámara y repítela.`,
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

/** Lo que llega de fuera: una imagen que pesa poco puede ocupar gigas al abrirla. */
const deFuera = (b: Buffer): Sharp => sharp(b, { limitInputPixels: LIMITES.megapixeles * 1_000_000 });

/** Qué tan nítida es una foto; se mide a un tamaño fijo para poder comparar teléfonos. */
export async function nitidez(foto: Buffer): Promise<number> {
  const reducida = await deFuera(foto).rotate().resize(1200, 1200, { fit: "inside" }).grayscale().toBuffer();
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
    async ampliada(recuadro, v) {
      const { jpeg, ancho } = await sacar(recuadro, "original");
      const grande = sharp(jpeg).resize({ width: Math.min(1600, ancho * 3), kernel: "lanczos3" });
      const tono = (["original", "gris", "nitida"] as const)[v % 3] ?? "original";
      return conTono(grande, tono).jpeg({ quality: 92 }).toBuffer();
    },
    version(v, recuadro = TODA) {
      const { mitades, tono } = VERSIONES[v % VERSIONES.length] as (typeof VERSIONES)[number];
      const [x1, y1, x2, y2] = recuadro;
      const a = (p: number) => y1 + (y2 - y1) * p;
      // Las mitades se montan para no partir un renglón. Van con el detalle de la página entera: con más, cuestan más y no aciertan más.
      const maximo = mitades ? TOKENS_IMAGEN * 0.55 : TOKENS_IMAGEN;
      const partes: Recuadro[] = mitades ? [[x1, y1, x2, a(0.55)], [x1, a(0.45), x2, y2]] : [recuadro]; // biome-ignore format: se lee mejor junto
      return Promise.all(partes.map(async (p) => (await sacar(p, tono, maximo)).jpeg));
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
      // Solo la cabecera: el tope se comprueba aquí, con su motivo.
      const { format, width, height } = await sharp(c, { limitInputPixels: false })
        .metadata()
        .catch(() => ({ format: null, width: 0, height: 0 }));
      if (format !== "jpeg" && format !== "png") throw new ArchivoRechazado("formato");
      if (width * height > LIMITES.megapixeles * 1_000_000) throw new ArchivoRechazado("pixeles");
      return pagina(i + 1, null, () =>
        deFuera(c).rotate().flatten({ background: "#fff" }).jpeg({ quality: 92 }).toBuffer(),
      );
    }),
  );
  return { paginas, cerrar: async () => {} };
}

/** El proceso de cada PDF: lo que puede ocupar y tardar. Uno hecho para agotar el servidor se corta aquí. */
const PDF = { heapMb: 512, aLaVez: 3, abrirMs: 45_000, dibujarMs: 30_000 };
const turnosPdf = new Turnos(PDF.aLaVez);

async function abrirPdf(contenido: Buffer, solo?: number[]): Promise<Abierto> {
  // Sin las variables del servidor: si un PDF lograra ejecutar algo, no encuentra claves.
  const { PATH = "", SystemRoot = "" } = process.env;
  let hijo: ChildProcess | undefined;
  const esperas = new Map<number, (r: RespuestaPdf) => void>();
  let vivo = true;
  const cortar = () => {
    vivo = false;
    hijo?.kill("SIGKILL");
    for (const [n, responder] of esperas) responder({ n, motivo: "pesado" });
  };
  const crear = (): ChildProcess => {
    const nuevo = fork(fileURLToPath(new URL("./pdf.ts", import.meta.url)), {
      execArgv: [`--max-old-space-size=${PDF.heapMb}`],
      env: { PATH, SystemRoot },
      serialization: "advanced",
      stdio: ["ignore", "ignore", "ignore", "ipc"],
    });
    nuevo.on("message", (r: RespuestaPdf) => esperas.get(r.n)?.(r));
    nuevo.on("error", cortar);
    nuevo.on("exit", cortar);
    return nuevo;
  };

  const pedir = (p: PedidoPdf, ms: number) =>
    turnosPdf.usar(async () => {
      if (!vivo) throw new ArchivoRechazado("pesado");
      // Se crea ya con turno: si no, muchos PDF a la vez serían otros tantos procesos.
      hijo ??= crear();
      const suyo = hijo;
      const reloj = setTimeout(cortar, ms);
      try {
        const r = await new Promise<RespuestaPdf>((ok) => {
          esperas.set(p.n, ok);
          suyo.send(p, (e) => e && cortar());
        });
        if ("motivo" in r) throw new ArchivoRechazado(r.motivo);
        return r;
      } finally {
        clearTimeout(reloj);
        esperas.delete(p.n);
      }
    });
  try {
    const { paginas = [] } = await pedir(
      { n: 0, contenido, maximo: LIMITES.paginas, ...(solo ? { solo } : {}) },
      PDF.abrirMs,
    );
    return {
      paginas: paginas.map(({ n, texto }) =>
        pagina(n, texto, async () => Buffer.from((await pedir({ n }, PDF.dibujarMs)).jpeg ?? [])),
      ),
      cerrar: async () => cortar(),
    };
  } catch (e) {
    cortar();
    throw e;
  }
}
