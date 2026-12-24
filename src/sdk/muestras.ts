// Constructores de documentos ficticios para las pruebas.
import type { Caso, Dato, Documento, Entidad } from "#shared/caso.ts";

/** Generador con semilla (mulberry32): el mismo número repite el mismo expediente. */
export function azar(semilla: number) {
  let s = semilla;
  const siguiente = () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
  const entero = (n: number) => Math.floor(siguiente() * n);
  const si = (p: number) => siguiente() < p;
  const uno = <T>(lista: T[]): T => lista[entero(lista.length)] as T;
  const mezclar = <T>(lista: T[]): T[] =>
    lista
      .map((v) => [siguiente(), v] as const)
      .sort((a, b) => a[0] - b[0])
      .map((p) => p[1]);
  return { entero, si, uno, mezclar };
}
export type Azar = ReturnType<typeof azar>;

type Valores = Record<string, string | null>;

/** Dato leído `veces` veces con el mismo resultado. */
export const leido = (campo: string, valor: string | null, veces = 1): Dato => ({
  campo,
  valor,
  lecturas: Array(veces).fill(valor),
});

/** Dato que escribió una persona. */
export const escrito = (campo: string, valor: string | null): Dato => ({ campo, valor });

export const entidad = (clase: Entidad["clase"], ref: string, valores: Valores, veces = 1): Entidad => ({
  ref,
  clase,
  datos: Object.entries(valores).map(([c, v]) => leido(`${clase}.${c}`, v, veces)),
});

const TITULOS: Record<string, string> = {
  identidad: "CÉDULA DE CIUDADANÍA",
  "certificado-tradicion": "CERTIFICADO DE TRADICIÓN",
  "promesa-compraventa": "PROMESA DE COMPRAVENTA",
  predial: "IMPUESTO PREDIAL",
  "escritura-anterior": "ESCRITURA PÚBLICA",
  "registro-civil": "REGISTRO CIVIL DE NACIMIENTO",
  "carta-banco": "APROBACIÓN DE CRÉDITO",
  poder: "PODER ESPECIAL",
  rut: "REGISTRO ÚNICO TRIBUTARIO",
  "existencia-representacion": "CERTIFICADO DE EXISTENCIA Y REPRESENTACIÓN LEGAL",
};

export function documento(tipo: string, entidades: Entidad[], fecha?: string): Documento {
  return {
    tipo,
    ...(TITULOS[tipo] ? { titulo: TITULOS[tipo] } : {}),
    ...(fecha ? { fecha, lecturas: { tipo: [tipo], fecha: Array(5).fill(fecha) } } : {}),
    paginas: [{ n: 1, texto: false }],
    entidades,
  };
}

export const cedula = (numero: string, nombre: string, veces = 1): Documento =>
  documento("identidad", [entidad("persona", "p1", { numero, nombre }, veces)]);

export type Anotacion = {
  codigo: string;
  nombre: string;
  de?: string[];
  a?: string[];
  cancela?: number[];
  titulo?: string;
  valor?: string;
};

/** `personas`: ref → [número, nombre]. Los títulos se llaman t1, t2… según la anotación. */
export function certificado(
  personas: Record<string, [string, string]>,
  anotaciones: Anotacion[],
  { fecha = "2026-12-01", veces = 5, total = anotaciones.length, matricula = "50C-100" } = {},
): Documento {
  return documento(
    "certificado-tradicion",
    [
      entidad(
        "inmueble",
        "i1",
        { matricula, direccion: "CL 1 2 3 AP 502", total_anotaciones: String(total) },
        veces,
      ),
      ...Object.entries(personas).map(([ref, [numero, nombre]]) =>
        entidad("persona", ref, { numero, nombre }, veces),
      ),
      ...anotaciones.flatMap((an, i) => {
        const n = i + 1;
        return [
          entidad(
            "titulo",
            `t${n}`,
            { numero: an.titulo ?? String(1000 + n), fecha: `20${10 + n}-01-15`, despacho: "NOTARIA 1" },
            veces,
          ),
          entidad(
            "anotacion",
            `a${n}`,
            {
              numero: String(n),
              codigo: an.codigo,
              nombre: an.nombre,
              titulo: `t${n}`,
              valor: an.valor ?? null,
              de: (an.de ?? []).join(" | "),
              a: (an.a ?? []).join(" | "),
              cancela: (an.cancela ?? []).join(" | "),
            },
            veces,
          ),
        ];
      }),
    ],
    fecha,
  );
}

export const caso = (documentos: Record<string, Documento>, resto: Partial<Caso> = {}): Caso => ({
  actos: [{ id: "compraventa" }],
  documentos,
  correcciones: {},
  decisiones: [],
  cerrados: [],
  ...resto,
});
