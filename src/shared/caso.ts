import { z } from "zod";

/** Lectura que no se distingue o que el código descartó: no cuenta para nada. */
export const ILEGIBLE = "?";

const lectura = z.string().nullable();

export const Dato = z.strictObject({
  /** Clave de campos.yaml. */
  campo: z.string(),
  /**
   * Normalizado; null = el documento no lo dice. En campos de tipo persona o titulo, el `ref` de esa
   * entidad. En campos `multiple`, los elementos separados por ` | `; vacío = ninguno.
   */
  valor: lectura,
  pagina: z.int().positive().optional(),
  cita: z.string().optional(),
  /**
   * Lo que dio cada lectura, en orden; la primera es la del archivo entero.
   * Un dato sin `lecturas` ni `calculo` lo escribió o confirmó una persona.
   */
  lecturas: z.array(lectura).min(1).max(7).optional(),
  /** Lo obtuvo `comprobar` de otros datos; se recalcula siempre, no se guarda. */
  calculo: z.boolean().optional(),
});
export type Dato = z.infer<typeof Dato>;

export const Entidad = z.strictObject({
  ref: z.string().min(1),
  clase: z.enum(["persona", "inmueble", "titulo", "anotacion", "negocio"]),
  datos: z.array(Dato),
});
export type Entidad = z.infer<typeof Entidad>;

export const Documento = z.strictObject({
  /** Clave de documentos.yaml, u 'otro'. */
  tipo: z.string(),
  /** Encabezado transcrito: se compara con el `ancla` del tipo. */
  titulo: z.string().optional(),
  /** De expedición: decide cuál de dos documentos del mismo tipo es el más reciente. */
  fecha: z.string().optional(),
  lecturas: z.strictObject({ tipo: z.array(z.string()), fecha: z.array(lectura) }).optional(),
  paginas: z.array(
    z.strictObject({
      n: z.int().positive(),
      texto: z.boolean(),
      /** Qué ampliar: x1, y1, x2, y2, de 0 a 1 sobre la página. */
      recuadro: z.array(z.number()).length(4).optional(),
    }),
  ),
  entidades: z
    .array(Entidad)
    .refine(
      (es) => new Set(es.map((e) => `${e.clase} ${e.ref}`)).size === es.length,
      "hay dos entidades iguales",
    ),
});
export type Documento = z.infer<typeof Documento>;

/** Solo lo que una persona escribió o confirmó: reemplaza a lo leído. Una entidad sin datos quita la leída. */
export const Correccion = Documento.omit({ lecturas: true, titulo: true }).partial({
  tipo: true,
  paginas: true,
});
export type Correccion = z.infer<typeof Correccion>;

export const Decision = z.strictObject({
  entidad: z.string(),
  campo: z.string(),
  valores: z.array(z.string()),
  /** Lo que decía cada documento al decidir. */
  vistos: z.record(z.string(), z.array(z.string())),
});
export type Decision = z.infer<typeof Decision>;

export const Pendiente = z.strictObject({
  /** 'regla/entidad/valores que lo causaron' o 'ia/n': si cambian esos valores es otro pendiente. */
  id: z.string(),
  efecto: z.enum(["bloquea", "constancia", "advierte"]),
  mensaje: z.string(),
  fuente: z.string().optional(),
  entidad: z.string().optional(),
  campo: z.string().optional(),
  documento: z.string().optional(),
  acto: z.string().optional(),
  papel: z.string().optional(),
  opciones: z.array(z.string()).optional(),
});
export type Pendiente = z.infer<typeof Pendiente>;

/** Documento reservado para los datos que una persona escribió y no salen de ningún documento. */
export const MANO = "mano";

export const Caso = z.strictObject({
  /** El primero es el tipo de minuta. En `papeles`, solo los que una persona cambió. */
  actos: z.array(
    z.strictObject({ id: z.string(), papeles: z.record(z.string(), z.array(z.string())).optional() }),
  ),
  /** Por id 'archivo/n'. */
  documentos: z.record(z.string(), Documento),
  correcciones: z.record(z.string(), Correccion),
  decisiones: z.array(Decision),
  cerrados: z.array(z.string()),
  /** Ausente = la revisión única con IA aún no se ha hecho. */
  hallazgosIA: z.array(Pendiente).optional(),
});
export type Caso = z.infer<typeof Caso>;

/**
 * Lo que se sabe después de unir los documentos. Un hecho solo se usa sin preguntar si constan y tienen
 * respaldo la identidad de su entidad (persona.numero, inmueble.matricula, titulo.numero y .fecha) y la
 * de las entidades que nombra en `valores`. Toda identidad sin respaldo se relee o se pregunta, se use o no.
 */
export type Hecho = {
  /** 'persona:cc-123' · 'inmueble:50C-456' · 'titulo:1234-2015-03-10' · 'negocio' · 'documento:a/1' */
  entidad: string;
  campo: string;
  /** Vacío = no consta o ninguno. */
  valores: string[];
  documentos: string[];
  /** null = falta releerlo o preguntarlo. */
  respaldo: "calculo" | "cruce" | "relectura" | "persona" | null;
  enConflicto: boolean;
};
