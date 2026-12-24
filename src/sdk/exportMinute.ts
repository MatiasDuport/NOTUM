// Escribe la minuta en catalogo/base.docx, que trae todo el formato oficial en sus estilos. Aquí solo hay texto.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import Docxtemplater from "docxtemplater";
import PizZip from "pizzip";
import { type Bloque, ordinales, type Parrafo } from "#shared/minuta.ts";

const BASE = readFileSync(join(import.meta.dirname, "../../catalogo/base.docx"));
const HUECO = /(\[PENDIENTE:[^\]]*\])/;

type Trozo = { texto: string; negrita: boolean; pendiente: boolean; normal: boolean };

/** Los tabuladores y saltos los pone la plantilla: los del texto romperían los renglones rellenos. */
function trozos(parrafo: Parrafo): Trozo[] {
  return parrafo.flatMap(({ texto, negrita }) =>
    texto
      .replace(/\s+/g, " ")
      // Word no abre un archivo con caracteres de control.
      .replace(/\p{Cc}/gu, "")
      .split(HUECO)
      .filter(Boolean)
      .map((t) => {
        const pendiente = HUECO.test(t);
        return { texto: t, pendiente, negrita: negrita && !pendiente, normal: !negrita && !pendiente };
      }),
  );
}
const escrito = (p: Parrafo): boolean => p.some((t) => t.texto.trim());

function contenido(bloques: Bloque[], borrador: boolean) {
  const orden = ordinales(bloques);
  const parrafos: { titulo?: { texto: string }; cuerpo?: { trozos: Trozo[] } }[] = [];
  const firmas: { lineas: { trozos: Trozo[] }[] }[] = [];
  bloques.forEach((b, i) => {
    const suyos = b.parrafos.filter(escrito);
    const [primero, ...resto] = suyos;
    if (!primero) return;
    if (b.id.startsWith("cierre/firma")) firmas.push({ lineas: suyos.map((p) => ({ trozos: trozos(p) })) });
    else if (b.id.endsWith("/titulo"))
      for (const p of suyos)
        parrafos.push({
          titulo: {
            texto: trozos(p)
              .map((t) => t.texto)
              .join(""),
          },
        });
    else {
      const conOrdinal = orden[i] ? [{ texto: `${orden[i]}. `, negrita: true }, ...primero] : primero;
      for (const p of [conOrdinal, ...resto]) parrafos.push({ cuerpo: { trozos: trozos(p) } });
    }
  });
  return { parrafos, firmas, borrador: borrador ? "BORRADOR" : "" };
}

export type OpcionesExportar = { formato: "docx" | "pdf"; borrador: boolean; gotenberg: string };

/** `gotenberg`: dirección del servicio que convierte a PDF. */
export async function exportMinute(bloques: Bloque[], op: OpcionesExportar): Promise<Buffer> {
  const doc = new Docxtemplater(new PizZip(BASE), {
    paragraphLoop: true,
    nullGetter: (parte) => {
      if (parte.module) return "";
      throw new Error(`Falta ${parte.value} en la plantilla`);
    },
  });
  doc.render(contenido(bloques, op.borrador));
  const docx = doc.getZip().generate({ type: "nodebuffer", compression: "DEFLATE" }) as Buffer;
  return op.formato === "docx" ? docx : enPdf(docx, op.gotenberg);
}

async function enPdf(docx: Buffer, gotenberg: string): Promise<Buffer> {
  const cuerpo = new FormData();
  cuerpo.append("files", new Blob([new Uint8Array(docx)]), "minuta.docx");
  const r = await fetch(`${gotenberg}/forms/libreoffice/convert`, {
    method: "POST",
    body: cuerpo,
    signal: AbortSignal.timeout(60_000),
  });
  if (!r.ok) throw new Error(`No se pudo crear el PDF (${r.status})`);
  return Buffer.from(await r.arrayBuffer());
}
