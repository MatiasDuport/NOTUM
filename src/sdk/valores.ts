import { ILEGIBLE } from "#shared/caso.ts";

export const TIPOS = [
  "texto",
  "nombre",
  "direccion",
  "documento",
  "matricula",
  "dinero",
  "fecha",
  "entero",
  "codigo",
  "numero",
  "catastral",
  "booleano",
  "literal",
  "persona",
  "inmueble",
  "titulo",
] as const;
export type TipoCampo = (typeof TIPOS)[number];

const SEPARADOR = " | ";
export const partir = (valor: string): string[] => (valor === "" ? [] : valor.split(SEPARADOR));
export const juntar = (valores: string[]): string => [...new Set(valores)].sort().join(SEPARADOR);

/** Dígito de verificación de un NIT (Orden Administrativa DIAN 4 de 1989). */
export function digitoNit(numero: string): string {
  const pesos = [3, 7, 13, 17, 19, 23, 29, 37, 41, 43];
  const suma = [...numero].reverse().reduce((s, d, i) => s + Number(d) * (pesos[i] ?? 0), 0);
  const resto = suma % 11;
  return String(resto < 2 ? resto : 11 - resto);
}

const DOCUMENTO =
  /^(c\.?c|c\.?e|t\.?i|r\.?c|pasaporte|p\.?a|n\.?i\.?t)(?![a-z])[\s.:-]*(?:(?:n[°º]|(?:no|nro|n[uú]m(?:ero)?)(?=[\s.:]))[\s.:]*)?(.+)$/i;

function documento(v: string): string {
  if (v.includes(SEPARADOR)) {
    const [uno = ILEGIBLE, ...otros] = new Set(partir(v).map(documento));
    return otros.length ? ILEGIBLE : uno;
  }
  // La X suelta del certificado de tradición marca al titular actual; no es del número.
  const m = DOCUMENTO.exec(v.replace(/[–—]/g, "-").replace(/\s+X$/, ""));
  if (!m?.[1] || !m[2]) return ILEGIBLE;
  const clase = m[1].toLowerCase().replaceAll(".", "").replace("pasaporte", "pa");
  if (clase === "pa") {
    const n = m[2].replace(/[\s.-]/g, "").toUpperCase();
    return /^[A-Z0-9]{4,15}$/.test(n) ? `pa-${n}` : ILEGIBLE;
  }
  if (clase === "nit") return nit(m[2]);
  const n = m[2].replace(/[\s.,]/g, "");
  return /^\d{3,11}$/.test(n) ? `${clase}-${BigInt(n)}` : ILEGIBLE;
}

/** Al NIT de una empresa con un dígito tapado, el de verificación no le deja más que una posibilidad. */
function completarNit(v: string): string {
  if (!/^nit\b.*-\s?\d$/i.test(v) || v.split(ILEGIBLE).length !== 2) return v;
  const caben = [...Array(10).keys()]
    .map((d) => v.replace(ILEGIBLE, String(d)))
    .filter((x) => documento(x).startsWith("nit-"));
  return caben.length === 1 ? (caben[0] ?? v) : v;
}

function nit(v: string): string {
  // Una sola cifra suelta al final es el dígito de verificación; en una sociedad, también la décima.
  const n = v
    .replace(/(?<=\d{3})[\s.-]+(\d)$/, "-$1")
    .replace(/[\s.,]/g, "")
    .replace(/^([89]\d{8})(\d)$/, "$1-$2");
  const [, base, digito] = /^(\d{6,10})(?:-(\d))?$/.exec(n) ?? [];
  if (!base || (digito !== undefined && digito !== digitoNit(base))) return ILEGIBLE;
  if (/^[89]\d{8}$/.test(base)) return `nit-${base}`;
  // El NIT de una persona natural es su cédula: así no se cuenta como otra persona.
  return base.length === 9 || /^[^1]\d{9}$/.test(base) ? ILEGIBLE : `cc-${BigInt(base)}`;
}

function fecha(v: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return ILEGIBLE;
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().startsWith(v) ? v : ILEGIBLE;
}

/** Miles con punto o con coma, sin mezclarlos. Con centavos distintos de cero, o desde un billón, queda ilegible. */
function dinero(v: string): string {
  const n = v.replace(/^\$\s*/, "").replace(/\s*(M\/?CTE\.?|COP|PESOS)$/i, "");
  const m = /^(?:(\d{1,3}(?:\.\d{3})+|\d{1,3}(?:,\d{3})+)(?:[.,](?:00|oo))?|(\d+)(?:,(?:00|oo))?)$/i.exec(n);
  const entero = BigInt((m?.[1] ?? m?.[2] ?? "0").replace(/[.,]/g, ""));
  return entero > 0n && entero < 10n ** 12n ? String(entero) : ILEGIBLE;
}

function matricula(v: string): string {
  const m = /^0?(?:(\d{2}[A-Z])-?|(\d{3})-)0*([1-9]\d*)$/.exec(
    v.replace(/\s/g, "").replace(/[–—]/g, "-").toUpperCase(),
  );
  return m ? `${m[1] ?? m[2]}-${m[3]}` : ILEGIBLE;
}

/** Número de escritura. Lo que no tiene esa forma, como un radicado judicial, queda igual. */
function numero(v: string): string {
  const m = /^(?:(?:n[°º]|no|nro)[\s.]*)?(\d{1,6}|\d{1,3}\.\d{3})$/i.exec(v);
  return m?.[1] ? String(BigInt(m[1].replace(".", ""))) : v;
}

/** Los códigos vigentes tienen 30 cifras, o 25 sin departamento ni municipio; los anteriores, 20 o menos. */
function catastral(v: string): string {
  const junto = v.replace(/(?<=\d)\s+(?=\d)/g, "");
  const n = junto.replace(/[\s.-]/g, "");
  return /^\d{21,}$/.test(n) && n.length !== 25 && n.length !== 30 ? ILEGIBLE : junto;
}

function uno(tipo: TipoCampo, v: string): string {
  switch (tipo) {
    case "documento":
      return documento(v);
    case "fecha":
      return fecha(v);
    case "dinero":
      return dinero(v);
    case "matricula":
      return matricula(v);
    case "numero":
      return numero(v);
    case "catastral":
      return catastral(v);
    case "entero":
      return /^\d+$/.test(v) ? String(BigInt(v)) : ILEGIBLE;
    case "codigo":
      return /^\d{3,5}$/.test(v) ? v.padStart(4, "0") : ILEGIBLE;
    case "booleano":
      return v === "true" || v === "false" ? v : ILEGIBLE;
    case "texto":
      // Claude separa así las partes de una lista; en un texto corrido, como los pagos, se lee mal.
      // "El inmueble hace parte de la sociedad" dice lo mismo sin el sujeto, que unas lecturas copian y otras no.
      return v.replaceAll(" | ", "; ").replace(/^(el )?inmueble (?=(no )?hace parte )/i, "");
    default:
      return v;
  }
}

/** Deja un valor en su forma única. Lo que no cumple el formato de su tipo pasa a ILEGIBLE. */
export function normalizar(tipo: TipoCampo, multiple: boolean, valor: string | null): string | null {
  if (valor === null) return null;
  if (tipo === "literal") {
    const parrafos = valor
      .normalize("NFC")
      // Claude a veces escribe el salto con sus dos caracteres.
      .split(/\r?\n|\\n/)
      .map((p) => p.replace(/\s+/g, " ").trim());
    return parrafos.filter(Boolean).join("\n") || ILEGIBLE;
  }
  const junto = valor.normalize("NFC").replace(/\s+/g, " ").trim();
  const limpio = tipo === "documento" && !multiple ? completarNit(junto) : junto;
  if (limpio.includes(ILEGIBLE)) return ILEGIBLE;
  if (!multiple) return limpio === "" ? ILEGIBLE : uno(tipo, limpio);
  const partes = partir(limpio).map((p) => uno(tipo, p.trim()));
  return partes.includes(ILEGIBLE) ? ILEGIBLE : juntar(partes);
}

const VIAS: Record<string, string> = {
  CALLE: "CL",
  CLL: "CL",
  KRA: "KR",
  CARRERA: "KR",
  CRA: "KR",
  CR: "KR",
  AVENIDA: "AV",
  AVE: "AV",
  DIAGONAL: "DG",
  DIAG: "DG",
  TRANSVERSAL: "TV",
  TRANSV: "TV",
  APARTAMENTO: "AP",
  APTO: "AP",
  APT: "AP",
  CASA: "CS",
  TORRE: "TO",
  INTERIOR: "IN",
  INT: "IN",
  GARAJE: "GJ",
  GAR: "GJ",
  BLOQUE: "BL",
  LOTE: "LT",
};

/** Palabras sin tildes ni signos; la ñ se conserva porque distingue apellidos. */
export function palabras(texto: string): string[] {
  return (
    texto
      .toUpperCase()
      .replaceAll("Ñ", "\u0001")
      .normalize("NFD")
      .replace(/\p{M}/gu, "")
      .replaceAll("\u0001", "Ñ")
      .match(/[A-ZÑ]+|\d+/g) ?? []
  );
}

/** Dos valores con la misma clave son el mismo valor. */
export function clave(tipo: TipoCampo, valor: string): string {
  switch (tipo) {
    case "nombre":
      // "S. A. S." y "SAS" son la misma sigla.
      return palabras(valor)
        .join(" ")
        .replace(/(?<= |^)([A-ZÑ]) (?=[A-ZÑ]( |$))/g, "$1")
        .split(" ")
        .sort()
        .join(" ");
    case "direccion":
      return palabras(valor.replace(/(?<![A-ZÑ])N\s*\.?\s*[°º]/gi, " "))
        .filter((p) => !["NO", "NRO", "NUM", "NUMERO"].includes(p))
        .map((p) => VIAS[p] ?? p)
        .join(" ");
    case "catastral":
      return palabras(valor).join("");
    case "texto":
    case "literal":
    case "numero":
      return palabras(valor).join(" ");
    default:
      return valor;
  }
}

export const mismoValor = (tipo: TipoCampo, a: string, b: string): boolean =>
  clave(tipo, a) === clave(tipo, b);
