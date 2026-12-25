import type { Liquid } from "liquidjs";
import { ordinal } from "#shared/minuta.ts";
import { digitoNit } from "./valores.ts";

const HASTA_29 =
  " UN DOS TRES CUATRO CINCO SEIS SIETE OCHO NUEVE DIEZ ONCE DOCE TRECE CATORCE QUINCE DIECISÉIS DIECISIETE DIECIOCHO DIECINUEVE VEINTE VEINTIÚN VEINTIDÓS VEINTITRÉS VEINTICUATRO VEINTICINCO VEINTISÉIS VEINTISIETE VEINTIOCHO VEINTINUEVE".split(
    " ",
  );
const DECENAS = "TREINTA CUARENTA CINCUENTA SESENTA SETENTA OCHENTA NOVENTA".split(" ");
const CENTENAS =
  "CIENTO DOSCIENTOS TRESCIENTOS CUATROCIENTOS QUINIENTOS SEISCIENTOS SETECIENTOS OCHOCIENTOS NOVECIENTOS".split(
    " ",
  );

function hastaMil(n: number): string {
  if (n === 100) return "CIEN";
  if (n > 100) return `${CENTENAS[Math.floor(n / 100) - 1]} ${hastaMil(n % 100)}`.trim();
  if (n < 30) return HASTA_29[n] ?? "";
  const unidad = n % 10;
  return `${DECENAS[Math.floor(n / 10) - 3]}${unidad ? ` Y ${HASTA_29[unidad]}` : ""}`;
}

function hastaMillon(n: number): string {
  const miles = Math.floor(n / 1000);
  return `${miles ? `${miles === 1 ? "" : hastaMil(miles)} MIL` : ""} ${hastaMil(n % 1000)}`.trim();
}

const cabeEnLetras = (n: number): boolean => Number.isInteger(n) && n >= 1 && n < 1e12;
/** Cantidad en letras, en la forma que va antes de un sustantivo: VEINTIÚN PESOS. */
export function enLetras(n: number): string {
  if (!cabeEnLetras(n)) throw new Error(`No se puede escribir en letras: ${n}`);
  const millones = Math.floor(n / 1e6);
  const escritos = millones ? `${hastaMillon(millones)} ${millones === 1 ? "MILLÓN" : "MILLONES"}` : "";
  return `${escritos} ${hastaMillon(n % 1e6)}`.trim();
}

const cifras = (n: number | string): string => String(n).replace(/\B(?=(\d{3})+$)/g, ".");
/** Un número que no va antes de un sustantivo: VEINTIUNO, TREINTA Y UNO. */
const sueltoEnLetras = (n: number): string =>
  enLetras(n)
    .replace(/VEINTIÚN$/, "VEINTIUNO")
    .replace(/\bUN$/, "UNO");

/** CIENTO OCHENTA MILLONES DE PESOS ($180.000.000) MONEDA CORRIENTE */
export function pesos(valor: string): string {
  const n = Number(valor);
  const unidad = n % 1e6 === 0 ? "DE PESOS" : n === 1 ? "PESO" : "PESOS";
  return `${enLetras(n)} ${unidad} ($${cifras(valor)}) MONEDA CORRIENTE`;
}

const SIGNOS: Record<string, string> = { "-": "GUION", "/": "BARRA", ".": "PUNTO", ",": "COMA" };
/** Dígito por dígito si empieza por cero o es muy largo: así no se pierde ninguno. */
const digitosEnLetras = (d: string): string =>
  /^0|^\d{13}/.test(d)
    ? [...d].map((x) => (x === "0" ? "CERO" : sueltoEnLetras(Number(x)))).join(" ")
    : sueltoEnLetras(Number(d));
/** Un punto y tres cifras: 20.000. */
const MILES = /(?<![\d.,])[1-9]\d{0,2}\.\d{3}(?!\d|\.\d)/g;
/** Un número o un identificador, leído como está escrito: CINCUENTA C GUION CIENTO DOS. */
const leer = (valor: string, miles = true): string => {
  const orden = /^(\d{1,2})([oaºª])$/.exec(valor);
  if (orden && Number(orden[1]) > 0 && Number(orden[1]) < 60) {
    const femenino = ordinal(Number(orden[1]));
    return /[oº]/.test(orden[2] ?? "") ? femenino.replace(/A\b/g, "O") : femenino;
  }
  return (
    valor
      // 51.234.567 y 20.000 son un solo número. Un porcentaje de 33.333 % sí tiene decimales.
      .replace(/(?<!\d)\d{1,3}([.,])\d{3}(?:\1\d{3})+(?!\d)/g, (n) => n.replace(/\D/g, ""))
      .replace(MILES, (n) => (miles ? n.replace(".", "") : n))
      .replace(/\d+|[-/.,]/g, (x) => ` ${SIGNOS[x] ?? digitosEnLetras(x)} `)
      .trim()
      .replace(/ {2,}/g, " ")
  );
};

/** Un número de escritura en letras y cifras; un radicado o un número con letras lo escribe `enLetrasYCifras`. */
export const numero = (valor: string): string =>
  /^\d{1,6}$/.test(valor) && Number(valor) > 0
    ? `${sueltoEnLetras(Number(valor))} (${cifras(valor)})`
    : valor;

const MESES =
  "enero febrero marzo abril mayo junio julio agosto septiembre octubre noviembre diciembre".split(" ");
/** diez (10) de marzo de dos mil quince (2015) */
export function fecha(valor: string): string {
  const [a = 0, m = 0, d = 0] = valor.split("-").map(Number);
  const dia = d === 1 ? "primero" : sueltoEnLetras(d).toLowerCase();
  return `${dia} (${d}) de ${MESES[m - 1]} de ${sueltoEnLetras(a).toLowerCase()} (${a})`;
}

const CLASES: Record<string, string> = {
  cc: "cédula de ciudadanía número",
  ce: "cédula de extranjería número",
  ti: "tarjeta de identidad número",
  rc: "registro civil de nacimiento con NUIP",
  pa: "pasaporte número",
  nit: "NIT",
};
export function documento(valor: string): string {
  const [clase = "", n = ""] = valor.split("-");
  const dv = clase === "nit" ? `-${digitoNit(n)}` : "";
  return `${CLASES[clase] ?? clase} ${leer(n + dv)} (${/^\d+$/.test(n) ? cifras(n) : n}${dv})`;
}

/** Años cumplidos en una fecha. */
export const edad = (nacio: string, hoy: string): number =>
  Number(hoy.slice(0, 4)) - Number(nacio.slice(0, 4)) - (hoy.slice(5) < nacio.slice(5) ? 1 : 0);

const UNA_MEDIDA =
  /(?<![\d.,])[1-9]\d{0,2}\.\d{3}(?![\d.,]*\d)\s*(?:m\b|m[2²]|mts?\b|mts?[2²]|ml\b|metros?\b|h[aá]s?\b|hect[aá]reas?\b)/i;
/** Una medida como 12.500 metros: no se sabe si son miles o decimales. Da la primera y el texto en cada caso. */
export function medidaDudosa(texto: string): { medida: string; opciones: string[] } | undefined {
  const medida = UNA_MEDIDA.exec(texto)?.[0];
  if (!medida) return undefined;
  const opciones = ["", ","].map((signo) => texto.replace(UNA_MEDIDA, medida.replace(".", signo)));
  return { medida, opciones };
}

/** SETENTA Y DOS PUNTO CINCUENTA METROS CUADRADOS (72,50 M2); si no entiende el área, la deja igual. */
export function area(valor: string): string {
  const m = /^(\d+|\d{1,3}(?:\.\d{3})+)(?:([.,])(\d{1,3}))?\s*(?:M2|M²|MTS2|MTS²|METROS CUADRADOS)\.?$/i.exec(
    valor.trim(),
  );
  const [, entera = "", separador, decimales = ""] = m ?? [];
  // 1.250 no se sabe si son miles o decimales: `validateCase` lo pregunta.
  const dudoso = (!separador && /^\d+\.\d{3}$/.test(entera)) || (separador === "." && decimales.length === 3);
  const entero = Number(entera.replaceAll(".", ""));
  if (!m || dudoso || !cabeEnLetras(entero)) return valor;
  const parte = Number(decimales);
  const ceros = "CERO ".repeat(/^0*/.exec(decimales)?.[0].length ?? 0);
  const letras = parte
    ? `${sueltoEnLetras(entero)} PUNTO ${ceros}${sueltoEnLetras(parte)}`
    : enLetras(entero);
  return `${letras} METROS CUADRADOS (${entera}${decimales ? `,${decimales}` : ""} M2)`;
}

function claseDeTitulo(despacho: string): [clase: string, de: string] {
  if (/^notar[ií]a/i.test(despacho)) return ["la escritura pública", `otorgada en la ${despacho}`];
  if (/^(juzgado|tribunal)/i.test(despacho)) return ["la providencia judicial", `del ${despacho}`];
  if (/^(incora|incoder|agencia nacional de tierras)\b/i.test(despacho))
    return ["la resolución", `de ${despacho}`];
  return ["el título", `de ${despacho}`];
}

/** La forma de pago de una promesa, dicha en la escritura. */
export const formaPago = (valor: string): string =>
  valor.replace(/\b(la|esta|dicha) promesa\b(?! de)/gi, "la promesa de compraventa");

// Lo que ya está en letras: una sola cifra entre paréntesis, con su unidad. También lo que está pendiente.
const ESCRITO = String.raw`\(\$?(?=[^()\s]*\d)[^()\s]+(?: ?(?:M2|%))?\)|\[PENDIENTE:[^\]]*\]`;
const PLATA = String.raw`\$\s?(\d{1,3}(?:[.,]\d{3})+|\d+)(?:[.,]00)?(?![\d.,]*\d)`;
const NUMERO = String.raw`((?=[\p{L}/-]*\d)[\p{L}\d]+(?:(?:[-/]|(?<=\d)[.,](?=\d))[\p{L}\d]+)*)( ?%)?`;
const UNIDAD = /^(m|mt|mts)[23]$/i;
const enExpresion = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Todo número de una cláusula, en letras y la cifra entre paréntesis (Decreto 960 de 1970, art. 19). La norma no
 * exceptúa identificadores ni direcciones. `intactos`: nombres y textos que se copian tal cual.
 */
export function enLetrasYCifras(texto: string, intactos: string[] = []): string {
  const tal = intactos.toSorted((a, b) => b.length - a.length).map((s) => `${enExpresion(s)}(?![\\p{L}\\d])`);
  const buscar = new RegExp(`(?<![\\p{L}\\d])(?:(${[...tal, ESCRITO].join("|")})|${PLATA}|${NUMERO})`, "gu");
  return texto.replace(buscar, (todo, igual?: string, plata?: string, n?: string, por?: string) => {
    if (igual || UNIDAD.test(n ?? "")) return todo;
    if (plata) {
      const valor = plata.replace(/\D/g, "");
      return cabeEnLetras(Number(valor)) ? pesos(valor) : todo;
    }
    return `${leer(n ?? "", !por)}${por ? " POR CIENTO" : ""} (${todo})`;
  });
}

/** Un porcentaje, un saldo o una cantidad sin cifras: no se sabe cuánto suma. */
const SIN_CIFRA =
  /%|\b(usd|d[oó]lares|salarios)\b|\b(saldo|resto|restante|excedente|mill[oó]n|millones)\b(?![^;$]*\$)/i;
/** ¿Hay cantidades y ninguna combinación de ellas da el total? Con muchas no opina: cada una duplica las combinaciones. */
export function noSuma(texto: string, total: number): boolean {
  if (SIN_CIFRA.test(texto)) return false;
  const cantidades = [...texto.matchAll(/\$\s?(\d{1,3}(?:[.,]\d{3})+|\d+)/g)].map((m) =>
    Number(m[1]?.replace(/\D/g, "")),
  );
  if (cantidades.length > 12) return false;
  let sumas = new Set([0]);
  for (const c of cantidades) sumas = new Set([...sumas, ...[...sumas].map((s) => s + c)]);
  return cantidades.length > 0 && !sumas.has(total);
}

/** Sin saber el género se escriben las dos formas. */
export const estadoCivil = (valor: string): string =>
  /^(solter|casad|divorciad|viud)o$/i.test(valor) ? `${valor.toLowerCase()}(a)` : valor.toLowerCase();

const enLista = (xs: unknown[]): string => {
  const textos = xs.map(String);
  return textos.length < 2 ? (textos[0] ?? "") : `${textos.slice(0, -1).join(", ")} y ${textos.at(-1)}`;
};

/** Un dato que falta pasa por cualquier filtro sin cambiar. */
export function registrarFiltros(liquid: Liquid, falta: (v: unknown) => boolean): void {
  const registrar = (nombre: string, f: (v: string) => string) =>
    liquid.registerFilter(nombre, (v: unknown) =>
      falta(v) || v === null || v === undefined ? v : f(String(v)),
    );
  registrar("pesos", pesos);
  registrar("numero", numero);
  registrar("fecha", fecha);
  registrar("documento", documento);
  registrar("area", area);
  // La clase de título no se lee del certificado: la dice el despacho que lo expidió.
  liquid.registerFilter("titulo", (t: { liquidMethodMissing(c: string): unknown }) => {
    const dato = (campo: string, f: (v: string) => string) => {
      const v = t.liquidMethodMissing(campo);
      return falta(v) ? String((v as { valueOf(): unknown }).valueOf()) : f(String(v));
    };
    const [clase, de] = claseDeTitulo(dato("despacho", String));
    return `${clase} número ${dato("numero", numero)} del ${dato("fecha", fecha)}, ${de}`;
  });
  registrar("estado_civil", estadoCivil);
  registrar("mayusculas", (v) => v.toLocaleUpperCase("es"));
  registrar("forma_pago", formaPago);
  registrar("parrafos", (v) => v.replaceAll("\n", "\n\n"));
  // Para condiciones: si alguna entidad de la lista tiene ese dato en "sí", y comparar cantidades.
  liquid.registerFilter("alguno", (xs: { liquidMethodMissing(c: string): unknown }[], campo: string) =>
    xs.map((x) => x.liquidMethodMissing(campo)).includes(true),
  );
  liquid.registerFilter(
    "ninguno",
    (xs: { liquidMethodMissing(c: string): unknown }[], campo: string) =>
      !xs.map((x) => x.liquidMethodMissing(campo)).includes(true),
  );
  // Lo que se copia de un documento viene con sus propias palabras: se busca dentro.
  const dice = (v: unknown, x: string) =>
    String(v ?? "")
      .toLowerCase()
      .includes(x);
  liquid.registerFilter("dice", dice);
  // Un texto que falta no "no dice" algo: se pregunta.
  liquid.registerFilter("no_dice", (v: unknown, x: string) => !falta(v) && Boolean(v) && !dice(v, x));
  liquid.registerFilter("mayor_que", (v: unknown, otro: unknown) => Number(v) > Number(otro));
  liquid.registerFilter(
    "no_suma",
    (v: unknown, total: unknown) =>
      !falta(v) && !falta(total) && Boolean(v) && noSuma(String(v), Number(total)),
  );
  liquid.registerFilter("edad", (v: unknown, hoy: string) => (falta(v) || !v ? v : edad(String(v), hoy)));
  // ¿La fecha es posterior a la otra más tantos años y meses? AAAA-MM-DD se compara como texto.
  liquid.registerFilter("despues_de", (v: unknown, otra: unknown, anios = 0, meses = 0) => {
    if (falta(v) || falta(otra) || !v || !otra) return false;
    const [anio, mes, dia] = String(otra).split("-");
    const total = (Number(anio) + anios) * 12 + Number(mes) - 1 + meses;
    return String(v) > `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, "0")}-${dia}`;
  });
  liquid.registerFilter(
    "menos_de_la_mitad_de",
    (v: unknown, total: unknown) => Number(v) * 2 < Number(total),
  );
  liquid.registerFilter("lista", (v: unknown) =>
    Array.isArray(v) ? enLista(v.map((x) => x?.valueOf())) : v,
  );
}
