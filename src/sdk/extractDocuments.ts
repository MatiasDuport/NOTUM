import { z } from "zod";
import type { Documento } from "#shared/caso.ts";
import type { Catalogo } from "./catalogo.ts";
import { type Bloque, type ClienteIA, TOKENS_BARATOS } from "./claude.ts";
import {
  comoTexto,
  describir,
  entidadLeida,
  identificadores,
  imagen,
  REFS,
  reglas,
  revisar,
  texto,
} from "./lectura.ts";
import type { Abierto, Pagina, Recuadro } from "./paginas.ts";
import { TOKENS_IMAGEN } from "./paginas.ts";

export const esquemaLectura = (catalogo: Catalogo) =>
  z.object({
    documentos: z.array(
      z.object({
        tipo: z.enum([...Object.keys(catalogo.documentos), "otro"]),
        titulo: z.string(),
        fecha: z.string().nullable(),
        paginas: z.array(z.object({ n: z.number(), recuadro: z.array(z.number()) })),
        entidades: z.array(entidadLeida(leibles(catalogo))),
      }),
    ),
  });

/** Lo que Claude puede leer; lo demás lo calcula el código o lo escribe una persona. */
const leibles = (catalogo: Catalogo): string[] => [
  ...new Set([
    ...identificadores(catalogo).filter((c) => c !== "anotacion.numero"),
    ...Object.values(catalogo.documentos).flatMap((d) => d.campos),
  ]),
];

export function instrucciones(catalogo: Catalogo): string {
  const tipos = Object.entries(catalogo.documentos)
    .map(([id, d]) => `- ${id}: ${d.nombre}. Responde: ${d.campos.join(", ")}`)
    .join("\n");
  return `${reglas(true)}

Un archivo puede traer un documento, varios, o partes de uno. Separa cada documento, aunque compartan página, y di en qué páginas está; toda página pertenece a algún documento. Los dos lados de una cédula son un solo documento. El reverso de una cédula sin su frente es un documento "identidad" sin entidades.

De cada documento responde:
- "tipo": uno de la lista. Si no es ninguno, "otro", sin entidades.
- "titulo": su encabezado, tal como está escrito.
- "fecha": su fecha de expedición o de firma, AAAA-MM-DD; null si no la dice.
- "paginas": el número de cada página y, en "recuadro", [x1, y1, x2, y2] en píxeles de esa imagen con lo que ocupa el documento; [] si ocupa toda la página o si la página es texto.
- "entidades": ${REFS}

Tipos de documento, y los campos que siempre debes responder en cada entidad de esa clase, con su valor, null o "?":
${tipos}
Además, en cualquier documento, identifica a cada persona, inmueble y título que nombre con: ${identificadores(
    catalogo,
  )
    .filter((c) => c !== "anotacion.numero")
    .join(", ")}.

Campos:
${describir(leibles(catalogo), catalogo)}`;
}

/** Claude no pudo leer el archivo entero: se sube en partes o se llena a mano. */
export class LecturaImposible extends Error {
  constructor() {
    super("No se pudo leer el archivo completo. Súbelo en partes o escribe sus datos.");
    this.name = "LecturaImposible";
  }
}

/** Primera lectura de un PDF o de una tanda de fotos. */
export async function extractDocuments(
  archivo: Abierto,
  catalogo: Catalogo,
  ia: ClienteIA,
): Promise<Documento[]> {
  const { paginas } = archivo;
  const sistema = instrucciones(catalogo);
  // Un token son unas tres letras en español; el margen cubre los rótulos y el esquema.
  const enTexto = [sistema, ...paginas.map((p) => p.texto ?? "")].join("").length / 3 + 8000;
  const imagenes = paginas.filter((p) => p.texto === null).length;
  const porImagen = Math.floor((TOKENS_BARATOS - enTexto) / Math.max(1, imagenes));
  // Con más de unas 60 páginas de imagen, bajar tanto el detalle impediría leer: se paga el precio largo.
  const maxTokens = porImagen >= 1500 ? Math.min(TOKENS_IMAGEN, porImagen) : 2500;

  const contenido: Bloque[] = [];
  const medidas = new Map<number, [number, number]>();
  for (const p of paginas) {
    if (p.texto !== null) contenido.push(comoTexto(p));
    else {
      const { jpeg, ancho, alto } = await p.imagen(maxTokens);
      medidas.set(p.n, [ancho, alto]);
      contenido.push(texto(`[Página ${p.n}, imagen de ${ancho} × ${alto} píxeles]`), imagen(jpeg));
    }
  }
  const leido = await ia.pedir({
    operacion: "leer",
    sistema,
    contenido: [...contenido, texto("Transcribe los documentos de este archivo.")],
    esquema: esquemaLectura(catalogo),
  });
  if (!leido) throw new LecturaImposible();

  const porNumero = new Map(paginas.map((p) => [p.n, p]));
  const documentos = leido.documentos.map(({ tipo, titulo, fecha, paginas: suyas, entidades }): Documento => {
    const propias = suyas.filter((p) => porNumero.has(p.n));
    const visibles = new Map(propias.map((p) => [p.n, porNumero.get(p.n) as Pagina]));
    const sueltas = tipo === "otro" || (tipo === "identidad" && !entidades.length);
    return {
      tipo,
      titulo,
      ...(fecha ? { fecha } : {}),
      lecturas: { tipo: [tipo], fecha: [fecha] },
      paginas: [...visibles.values()].map(({ n, texto: t }) => {
        const recuadro = enFraccion(propias.find((p) => p.n === n)?.recuadro ?? [], medidas.get(n));
        // Claude lo marca desde el título y deja fuera el membrete, que dice quién lo expidió.
        const sola = leido.documentos.filter((d) => d.paginas.some((p) => p.n === n)).length === 1;
        if (recuadro && sola && tipo !== "identidad") recuadro[1] = 0;
        return { n, texto: t !== null, ...(recuadro ? { recuadro } : {}) };
      }),
      entidades: sueltas
        ? []
        : revisar(entidades, catalogo.documentos[tipo]?.campos ?? [], visibles, catalogo),
    };
  });
  const dichas = new Set(documentos.flatMap((d) => d.paginas.map((p) => p.n)));
  const olvidadas = paginas.filter((p) => !dichas.has(p.n));
  if (olvidadas.length)
    documentos.push({
      tipo: "otro",
      titulo: "Páginas sin reconocer",
      paginas: olvidadas.map((p) => ({ n: p.n, texto: p.texto !== null })),
      entidades: [],
    });
  return documentos;
}

/** De píxeles a fracciones, con un margen; nada si ocupa casi toda la página o no tiene sentido. */
function enFraccion(recuadro: number[], medida: [number, number] | undefined): Recuadro | undefined {
  const [x1, y1, x2, y2] = recuadro;
  if (!medida || x1 === undefined || y1 === undefined || x2 === undefined || y2 === undefined) return;
  const [ancho, alto] = medida;
  const f = (v: number, total: number, margen: number) =>
    Math.round(Math.min(1, Math.max(0, v / total + margen)) * 1000) / 1000;
  const r: Recuadro = [f(x1, ancho, -0.03), f(y1, alto, -0.03), f(x2, ancho, 0.03), f(y2, alto, 0.03)];
  const area = (r[2] - r[0]) * (r[3] - r[1]);
  return r[2] - r[0] > 0.08 && r[3] - r[1] > 0.04 && area < 0.8 ? r : undefined;
}
