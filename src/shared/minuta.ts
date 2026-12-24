import { z } from "zod";

/** Lo que cada notaría aporta a sus minutas. */
export const DatosNotaria = z.strictObject({
  /** Como se escribe en la escritura: "Notaría Primera del Círculo de Cali". */
  nombre: z.string().min(3).max(120),
  municipio: z.string().min(2).max(80),
  departamento: z.string().min(2).max(80),
  notario: z.string().min(3).max(120),
  /** "Notario Primero", "Notaria encargada"… */
  cargo: z.string().min(3).max(120),
});
export type DatosNotaria = z.infer<typeof DatosNotaria>;
/** Con qué se arma una minuta además del caso. `hoy` (AAAA-MM-DD) se fija en las pruebas. */
export type Entorno = DatosNotaria & { hoy?: string };

export const Parrafo = z.array(z.strictObject({ texto: z.string(), negrita: z.boolean() }));
export type Parrafo = z.infer<typeof Parrafo>;

export const Bloque = z.strictObject({
  /** 'acto/clausula[/entidad]', o 'apertura/…', 'constancia/…' y 'cierre/…'. */
  id: z.string(),
  /** Texto que generó el código, sin el ordinal: `**negrita**` y una línea en blanco entre párrafos. */
  base: z.string(),
  parrafos: z.array(Parrafo),
  editado: z.boolean(),
  /** Cambió `base` con el bloque editado, o cambió el catálogo. */
  revisar: z.boolean(),
});
export type Bloque = z.infer<typeof Bloque>;

/** Lo que se llena en la notaría: no es un pendiente. */
export const POR_LLENAR = "________";

export const enParrafos = (texto: string): Parrafo[] =>
  texto
    .split("\n\n")
    .filter(Boolean)
    .map((p) =>
      p
        .split("**")
        .map((t, i) => ({ texto: t, negrita: i % 2 === 1 }))
        .filter((t) => t.texto),
    );

const ORDINALES =
  "PRIMERA SEGUNDA TERCERA CUARTA QUINTA SEXTA SÉPTIMA OCTAVA NOVENA DÉCIMA UNDÉCIMA DUODÉCIMA".split(" ");
const DECENAS = ["", "DÉCIMA", "VIGÉSIMA", "TRIGÉSIMA", "CUADRAGÉSIMA", "QUINCUAGÉSIMA"];
export const ordinal = (n: number): string =>
  ORDINALES[n - 1] ?? `${DECENAS[Math.floor(n / 10)]} ${ORDINALES[(n % 10) - 1] ?? ""}`.trim();

const SIN_ORDINAL = new Set(["apertura", "constancia", "cierre"]);

/** El ordinal de cada bloque, que vuelve a empezar en cada acto; null si no lo lleva. */
export function ordinales(bloques: { id: string }[]): (string | null)[] {
  const cuentas = new Map<string, number>();
  return bloques.map(({ id }) => {
    const [parte = "", clausula] = id.split("/");
    if (SIN_ORDINAL.has(parte) || clausula === "titulo") return null;
    const n = (cuentas.get(parte) ?? 0) + 1;
    cuentas.set(parte, n);
    return ordinal(n);
  });
}

/** Un espacio para firmar. La cláusula `firma-ruego` empieza parecido, pero es texto corrido. */
export const esFirma = (id: string): boolean => /^cierre\/firma(-notario)?(\/|$)/.test(id);
