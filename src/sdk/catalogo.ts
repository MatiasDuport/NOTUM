import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { parse } from "yaml";
import { z } from "zod";
import { clave, TIPOS } from "./valores.ts";

const Campo = z.strictObject({
  nombre: z.string(),
  tipo: z.enum(TIPOS),
  multiple: z.boolean().default(false),
  identifica: z.boolean().default(false),
  manda: z.array(z.string()).default([]),
  /** Campo de persona con el que se respalda, si alguien ya respaldado tiene ese mismo valor. */
  cruza: z.string().optional(),
  /** Número que ningún otro documento trae: en una imagen se confirma además en un recorte ampliado. */
  amplia: z.boolean().default(false),
  si_falta: z.string().nullable().optional(),
  /** Si está en duda queda en blanco, como si nadie lo trajera. */
  sin_preguntar: z.boolean().default(false),
  pide: z.string().optional(),
  opciones: z.array(z.string()).optional(),
  /** Qué se espera de un campo `literal` que Claude puede redactar a partir de una nota. */
  redacta: z.string().optional(),
});

const ancla = z.string().transform((fuente, ctx) => {
  try {
    return new RegExp(fuente, "iu");
  } catch {
    ctx.addIssue({ code: "custom", message: "el ancla no es una expresión válida" });
    return z.NEVER;
  }
});

const TipoDocumento = z.strictObject({
  nombre: z.string(),
  ancla,
  campos: z.array(z.string()).min(1),
  calcula: z.array(z.string()).default([]),
});

const EFECTOS = [
  "transfiere",
  "pregunta",
  "pregunta-limita",
  "hipoteca",
  "embargo",
  "afectacion-vivienda",
  "patrimonio-familia",
  "usufructo",
  "propiedad-horizontal",
  "limita",
  "cancela",
  "cancela-parcial",
  "otro",
] as const;
export type Efecto = (typeof EFECTOS)[number];

const Codigo = z
  .strictObject({ efecto: z.enum(EFECTOS), nombre: z.string().min(1) })
  .transform((c) => ({ ...c, clave: `${clave("texto", c.nombre)} ` }));

/** Una condición, o varias que deben cumplirse todas; la segunda no se mira si la primera no se cumple. */
const si = z.union([z.string(), z.array(z.string()).min(1)]).transform((s) => [s].flat());
const efecto = z.enum(["bloquea", "constancia", "advierte"]);

const Requisito = z
  .strictObject({
    /** Tipos de documento que lo cumplen: basta uno. Sin ellos es una regla: avisa cuando se cumple su `si`. */
    documento: z.union([z.string(), z.array(z.string()).min(1)]).optional(),
    id: z.string().optional(),
    mensaje: z.string().optional(),
    cada: z.string().optional(),
    variante: z.string().optional(),
    si: si.optional(),
    inicial: z.boolean().default(false),
    /** `apoya`: no es obligatorio, pero evita preguntas. */
    efecto: z.enum([...efecto.options, "apoya"]),
    clausula: z.string().optional(),
    fuente: z.string().min(1),
  })
  .refine((r) => Boolean(r.documento) !== Boolean(r.id), "lleva documento, o id y mensaje")
  .refine((r) => !r.id || (r.mensaje && r.si), "una regla lleva mensaje y si")
  .refine((r) => r.efecto !== "constancia" || Boolean(r.clausula), "la constancia lleva cláusula")
  .transform(({ documento, id, ...r }) => {
    const documentos = [documento ?? []].flat();
    return { ...r, documentos, id: id ?? documentos.join("+") };
  });
export type RequisitoCatalogo = z.infer<typeof Requisito>;

const UsoClausula = z.union([
  z.string().transform((usar) => ({ usar })),
  z.strictObject({
    usar: z.string(),
    cada: z.string().optional(),
    variante: z.string().optional(),
    si: si.optional(),
    /** Si un acto anterior de la escritura ya la trae para esa entidad, no se repite. */
    una_vez: z.boolean().optional(),
  }),
]);
export type UsoClausula = {
  usar: string;
  cada?: string;
  variante?: string;
  si?: string[];
  una_vez?: boolean;
};

const Papel = z.strictObject({
  etiqueta: z.string(),
  tipo: z.enum(["persona", "inmueble", "titulo"]),
  /** De dónde sale quién lo ocupa: vale el primero que aplique. */
  origen: z.array(z.string()).min(1),
  /** El papel solo existe para quienes lo cumplen en el primer papel de `origen`. */
  si: si.optional(),
  /** Lo que además debe decir lo mismo; si no, se pregunta. */
  coincide: z.array(z.string()).default([]),
});
const Tarifa = z.strictObject({
  /** Una de `reglas` en tarifas.yaml. */
  regla: z.string(),
  /** Reemplazan a las de la regla. */
  norma: z.string().optional(),
  nota: z.string().optional(),
});
const Acto = z.strictObject({
  // También es su título en la minuta, que debe caber en un renglón.
  nombre: z.string().max(50),
  familia: z.string(),
  sinonimos: z.array(z.string()).default([]),
  codigo: z.string().optional(),
  valor: z.string().optional(),
  /** Campo que, si es cierto, deja ese valor sin cuantía. */
  sin_cuantia: z.string().optional(),
  /** Cómo se cobran sus derechos notariales. */
  tarifa: z.union([z.string().transform((regla): z.infer<typeof Tarifa> => ({ regla })), Tarifa]),
  orden: z.number(),
  admite: z.array(z.string()).default([]),
  solo_con: z.array(z.string()).optional(),
  incluye: z.array(z.string()).default([]),
  requisitos: z.array(Requisito).default([]),
  papeles: z.record(z.string(), Papel),
  /** Papeles en que un menor de edad puede actuar por medio de sus padres. En los demás se bloquea. */
  menores: z.array(z.string()).default([]),
  sugiere: z
    .array(
      z.strictObject({
        acto: z.string(),
        cada: z.string().optional(),
        si,
        efecto: efecto.exclude(["constancia"]).default("advierte"),
        mensaje: z.string(),
        fuente: z.string().min(1),
      }),
    )
    .default([]),
  clausulas: z.array(UsoClausula).min(1),
});
export type Acto = z.infer<typeof Acto>;

const Comunes = z.strictObject({
  /** Categorías de tipos de minuta, en el orden en que se muestran. */
  familias: z.array(z.string()),
  variantes: z.record(z.string(), z.strictObject({ nombre: z.string(), cada: z.string(), si })),
  requisitos: z.record(z.string(), z.array(Requisito)),
  apertura: z.array(UsoClausula),
  cierre: z.array(UsoClausula),
});
const NoDisponible = z.strictObject({
  nombre: z.string(),
  familia: z.string(),
  sinonimos: z.array(z.string()).default([]),
  solo_con: z.array(z.string()).optional(),
  motivo: z.string().optional(),
});
export type NoDisponible = z.infer<typeof NoDisponible>;
const Clausula = z.strictObject({ titulo: z.string().optional(), fuente: z.string().min(1) });
export type Clausula = z.infer<typeof Clausula> & { texto: string };

const pesos = z.int().nonnegative();
const Tramo = z.strictObject({ hasta: pesos, base: pesos, por_mil: z.number().positive() });
export type Tramo = z.infer<typeof Tramo>;
const Fijo = z.enum(["sin-cuantia", "matrimonio", "cambio-nombre", "correccion-registro"]);
const Concepto = z.strictObject({ concepto: z.string(), valor: pesos, norma: z.string() });
/** Los derechos notariales del año. Lo que significa cada parte está en el propio tarifas.yaml. */
const Tarifas = z.strictObject({
  resolucion: z.string(),
  enlace: z.url(),
  anio: z.int(),
  fijos: z.record(Fijo, pesos),
  tramos: z.strictObject({ cuantia: Tramo, herencia: Tramo }),
  recaudo: z.strictObject({
    norma: z.string(),
    sin_cuantia: pesos,
    tabla: z.array(z.strictObject({ hasta: pesos.optional(), valor: pesos })).min(1),
  }),
  iva: z.strictObject({ porcentaje: z.number(), norma: z.string() }),
  adicionales: z.array(Concepto.extend({ si })),
  aparte: z.array(Concepto),
  revisar: z.array(z.string()),
  reglas: z.record(
    z.string(),
    z
      .array(
        z.strictObject({
          si: si.optional(),
          cobro: z.enum([...Fijo.options, "cuantia", "herencia", "exento", "incluido"]),
          base: z.array(z.string()).optional(),
          avaluo: z.boolean().default(false),
          al: z.number().positive().max(100).default(100),
          pide: z.string().optional(),
          norma: z.string(),
          norma_sin_cuantia: z.string().optional(),
          nota: z.string().optional(),
        }),
      )
      .refine((r) => r.at(-1)?.si === undefined, "la última opción de una regla no lleva `si`"),
  ),
});

const Respaldo = z.strictObject({ automatica: z.array(z.string()), medicion: z.string().nullable() });

export type Catalogo = {
  campos: Record<string, z.infer<typeof Campo>>;
  documentos: Record<string, z.infer<typeof TipoDocumento>>;
  codigos: Record<string, z.infer<typeof Codigo>>;
  /** En `papeles`, los actos en que el código asigna quién es quién sin confirmación. */
  fiabilidad: Record<"calculo" | "cruce" | "relectura" | "papeles", z.infer<typeof Respaldo>>;
  actos: Record<string, Acto>;
  noDisponibles: Record<string, NoDisponible>;
  comunes: z.infer<typeof Comunes>;
  clausulas: Record<string, Clausula>;
  tarifas: z.infer<typeof Tarifas>;
};

/** Para quién se repite un requisito o una cláusula, además de los papeles del acto. */
const CADAS = new Set(["persona", "inmueble", "titulo", "compareciente", "firmante"]);
/** Lo que el motor agrega a cada entidad (src/sdk/contexto.ts). */
const PROPIAS = new Set([
  "id",
  "actos",
  "conocido",
  "firma",
  "calidades",
  "representa",
  "por_padres",
  "documentos",
]);

const CARPETA = fileURLToPath(new URL("../../catalogo", import.meta.url));

/** Lee y valida el catálogo. Lanza un solo error con todos los problemas. */
export function cargarCatalogo(carpeta = CARPETA): Catalogo {
  const problemas: string[] = [];
  const leer = <T>(archivo: string, esquema: z.ZodType<T>): T | undefined => {
    const r = esquema.safeParse(parse(readFileSync(join(carpeta, archivo), "utf8")));
    if (r.success) return r.data;
    problemas.push(`${archivo}: ${z.prettifyError(r.error)}`);
    return undefined;
  };
  const campos = leer(
    "campos.yaml",
    z.record(z.string().regex(/^(persona|inmueble|anotacion|titulo|negocio)\.[a-z_]+$/), Campo),
  );
  const documentos = leer("documentos.yaml", z.record(z.string().regex(/^[a-z-]+$/), TipoDocumento));
  const codigos = leer("codigos-registrales.yaml", z.record(z.string().regex(/^\d{4,5}$/), Codigo));
  const fiabilidad = leer(
    "fiabilidad.yaml",
    z.strictObject({ calculo: Respaldo, cruce: Respaldo, relectura: Respaldo, papeles: Respaldo }),
  );

  const comunes = leer("comunes.yaml", Comunes);
  const noDisponibles = leer("no-disponibles.yaml", z.record(z.string(), NoDisponible));
  const tarifas = leer("tarifas.yaml", Tarifas);
  const carpetas = existsSync(join(carpeta, "actos")) ? readdirSync(join(carpeta, "actos")) : [];
  const actos: Record<string, Acto> = {};
  for (const id of carpetas) {
    const acto = leer(`actos/${id}/acto.yaml`, Acto);
    if (acto) actos[id] = acto;
  }
  const clausulas = leerClausulas(carpeta, problemas);

  if (campos && documentos && codigos && fiabilidad && comunes && noDisponibles && tarifas) {
    const exige = (existe: unknown, texto: string) => existe || problemas.push(texto);
    for (const [id, c] of Object.entries(campos)) {
      if (c.cruza) exige(c.cruza in campos, `campos.yaml: ${id} nombra un campo que no existe: ${c.cruza}`);
      for (const d of c.manda)
        exige(d in documentos, `campos.yaml: ${id} nombra un documento que no existe: ${d}`);
    }
    for (const [id, d] of Object.entries(documentos))
      for (const c of [...d.campos, ...d.calcula])
        exige(c in campos, `documentos.yaml: ${id} nombra un campo que no existe: ${c}`);
    const leidos = new Set(Object.values(documentos).flatMap((d) => d.campos));
    for (const [id, c] of Object.entries(campos))
      if (leidos.has(id) || c.identifica) exige(c.pide, `campos.yaml: ${id} se lee y no dice qué se pide`);
    for (const [id, c] of Object.entries(campos))
      exige(!c.redacta || c.tipo === "literal", `campos.yaml: ${id} se redacta y no es literal`);
    for (const [id, f] of Object.entries(fiabilidad)) {
      for (const d of f.automatica)
        exige(
          d in (id === "papeles" ? actos : documentos),
          `fiabilidad.yaml: ${id} nombra algo que no existe: ${d}`,
        );
      exige(
        !f.automatica.length || f.medicion !== null,
        `fiabilidad.yaml: ${id} acepta sin preguntar y no tiene medición`,
      );
      if (f.medicion !== null)
        exige(
          existsSync(join(carpeta, "../evals/resultados", f.medicion)),
          `fiabilidad.yaml: falta la medición ${f.medicion} de ${id}`,
        );
    }
    const catalogo = {
      campos,
      documentos,
      codigos,
      fiabilidad,
      actos,
      noDisponibles,
      comunes,
      clausulas,
      tarifas,
    };
    problemas.push(...revisarActos(catalogo));
    if (!problemas.length) return catalogo;
  }
  throw new Error(`Catálogo inválido:\n${problemas.join("\n")}`);
}

/** `clausulas/*.liquid`: entre dos líneas `---`, su título y su fuente; después, el texto. */
function leerClausulas(carpeta: string, problemas: string[]): Record<string, Clausula> {
  const donde = join(carpeta, "clausulas");
  const salida: Record<string, Clausula> = {};
  for (const archivo of existsSync(donde) ? readdirSync(donde) : []) {
    const crudo = readFileSync(join(donde, archivo), "utf8");
    const [, encabezado, texto] = /^---\r?\n(.*?)\r?\n---\r?\n(.*)$/s.exec(crudo) ?? [];
    const r = Clausula.safeParse(encabezado === undefined ? null : parse(encabezado));
    if (r.success && texto?.trim())
      // Solo una línea en blanco separa párrafos: así una condición puede ocupar varias líneas.
      salida[archivo.replace(/\.liquid$/, "")] = {
        ...r.data,
        texto: texto.replace(/([^\n])\r?\n(?!\r?\n)/g, "$1 "),
      };
    else problemas.push(`clausulas/${archivo}: falta el encabezado con su fuente, o el texto`);
  }
  return salida;
}

/** Todo lo que un acto nombra debe existir; lo demás lo comprueban sus casos. */
function revisarActos(catalogo: Catalogo): string[] {
  const { campos, documentos, codigos, actos, noDisponibles, comunes, clausulas, tarifas } = catalogo;
  const problemas: string[] = [];
  const exige = (existe: unknown, texto: string) => existe || problemas.push(texto);
  const conocido = (acto: string) => acto in actos || acto in noDisponibles;

  // Un campo mal escrito haría que una condición nunca se cumpla.
  const nombrados = (donde: string, texto: string) => {
    for (const [, campo = ""] of texto.matchAll(/(?<![\w.])((?:persona|inmueble|titulo|negocio)\.[a-z_]+)/g))
      exige(
        campo in campos || PROPIAS.has(campo.split(".")[1] ?? ""),
        `${donde} nombra un campo que no existe: ${campo}`,
      );
  };
  const usos = (donde: string, lista: UsoClausula[], cadas: Set<string>) => {
    for (const u of lista) {
      exige(u.usar in clausulas, `${donde} usa una cláusula que no existe: ${u.usar}`);
      exige(!u.variante || u.variante in comunes.variantes, `${donde}: no existe la variante ${u.variante}`);
      exige(!u.cada || cadas.has(u.cada), `${donde}: no existe el papel ${u.cada}`);
      for (const s of u.si ?? []) nombrados(donde, s);
    }
  };
  const requisitos = (donde: string, lista: RequisitoCatalogo[], cadas: Set<string>) => {
    for (const q of lista) {
      for (const d of q.documentos) exige(d in documentos, `${donde} pide un documento que no existe: ${d}`);
      exige(!q.clausula || q.clausula in clausulas, `${donde} usa una cláusula que no existe: ${q.clausula}`);
      exige(!q.variante || q.variante in comunes.variantes, `${donde}: no existe la variante ${q.variante}`);
      exige(!q.cada || cadas.has(q.cada), `${donde}: no existe el papel ${q.cada}`);
      for (const s of q.si ?? []) nombrados(donde, s);
    }
  };

  for (const a of tarifas.adicionales) for (const s of a.si) nombrados("tarifas.yaml", s);
  for (const [id, regla] of Object.entries(tarifas.reglas))
    for (const o of regla)
      for (const s of [...(o.si ?? []), ...(o.base ?? []), o.pide ?? ""]) {
        nombrados(`tarifas.yaml: ${id}`, s);
        // Una opción mal escrita haría que ese precio nunca se aplique.
        for (const [, campo = "", valor = ""] of s.matchAll(/([a-z]+\.[a-z_]+) == '([^']+)'/g))
          exige(campos[campo]?.opciones?.includes(valor), `tarifas.yaml: ${campo} no ofrece «${valor}»`);
      }
  for (const [id, c] of Object.entries(clausulas)) nombrados(`clausulas/${id}`, c.texto);
  for (const [id, v] of Object.entries(comunes.variantes))
    for (const s of v.si) nombrados(`variante ${id}`, s);
  usos("comunes.yaml", [...comunes.apertura, ...comunes.cierre], CADAS);
  requisitos("comunes.yaml: todos", comunes.requisitos.todos ?? [], CADAS);
  for (const [id, a] of Object.entries(noDisponibles))
    exige(comunes.familias.includes(a.familia), `no-disponibles.yaml: ${id} tiene una familia que no existe`);

  for (const [id, a] of Object.entries(actos)) {
    const donde = `actos/${id}`;
    const cadas = new Set([...CADAS, ...Object.keys(a.papeles)]);
    exige(!(id in noDisponibles), `${donde} también está en no-disponibles.yaml`);
    exige(comunes.familias.includes(a.familia), `${donde}: no existe la familia ${a.familia}`);
    exige(!a.codigo || a.codigo in codigos, `${donde}: no existe el código ${a.codigo}`);
    for (const x of [...a.admite, ...(a.solo_con ?? [])])
      exige(conocido(x), `${donde} nombra un acto que no existe: ${x}`);
    for (const g of a.incluye) {
      exige(g in comunes.requisitos, `${donde} incluye un grupo que no existe: ${g}`);
      requisitos(`comunes.yaml: ${g}, en ${id}`, comunes.requisitos[g] ?? [], cadas);
    }
    requisitos(donde, a.requisitos, cadas);
    usos(donde, a.clausulas, cadas);
    for (const s of a.sugiere) {
      exige(a.admite.includes(s.acto), `${donde} sugiere un acto que no admite: ${s.acto}`);
      exige(!s.cada || cadas.has(s.cada), `${donde}: no existe el papel ${s.cada}`);
      for (const c of s.si) nombrados(donde, c);
    }
    for (const p of a.menores) exige(p in a.papeles, `${donde}: no existe el papel ${p}`);
    exige(a.tarifa.regla in tarifas.reglas, `${donde}: no existe la tarifa ${a.tarifa.regla}`);
    exige(!a.sin_cuantia || a.sin_cuantia in campos, `${donde}: no existe el campo ${a.sin_cuantia}`);
    for (const p of Object.values(a.papeles)) for (const s of p.si ?? []) nombrados(donde, s);
    for (const [papel, p] of Object.entries(a.papeles))
      for (const o of [...p.origen, ...p.coincide]) {
        const [primero = "", ...resto] = o.split(".");
        const otro = actos[primero];
        exige(
          primero === "negocio"
            ? o in campos
            : otro
              ? (resto[0] ?? "") in otro.papeles
              : primero in a.papeles || primero in documentos || primero in noDisponibles,
          `${donde}: el origen de ${papel} no existe: ${o}`,
        );
      }
  }
  return problemas;
}

/** Los actos retirados siguen a la vista, pero no se pueden usar. */
export function sinRetirados(catalogo: Catalogo, retirados: string[]): Catalogo {
  const actos = { ...catalogo.actos };
  const noDisponibles = { ...catalogo.noDisponibles };
  for (const id of retirados) {
    const a = actos[id];
    if (!a) continue;
    delete actos[id];
    const { nombre, familia, sinonimos, solo_con } = a;
    noDisponibles[id] = { nombre, familia, sinonimos, motivo: "retirado", ...(solo_con ? { solo_con } : {}) };
  }
  return { ...catalogo, actos, noDisponibles };
}

/** Lo que, agregado al nombre de una transferencia, dice que no pasó el dominio pleno y completo. */
const NO_PLENO = /\b(CUOTAS?|PARCIAL|NUDA|USUFRUCTO|DERECHOS?|GANANCIALES)\b/;

/**
 * Efecto de una anotación, solo si su código y su nombre dicen lo mismo. El certificado puede agregar
 * palabras al final, siempre que no formen el nombre de otro código ("COMPRAVENTA PARCIAL" no es 0125).
 */
export function efectoDe(catalogo: Catalogo, codigo: string, nombre: string): Efecto | null {
  const propio = catalogo.codigos[codigo];
  if (!propio) return null;
  const leido = `${clave("texto", nombre.replace(/^[^:]*:/, ""))} `;
  if (!leido.startsWith(propio.clave)) return null;
  const masLargo = Object.values(catalogo.codigos).some(
    (c) => c.clave.length > propio.clave.length && leido.startsWith(c.clave),
  );
  if (masLargo) return null;
  const resto = leido.slice(propio.clave.length);
  if (propio.efecto === "transfiere" && (NO_PLENO.test(resto) || nombre.includes("%"))) return "pregunta";
  if (propio.efecto === "cancela" && /\bPARCIAL\b/.test(resto)) return "cancela-parcial";
  return propio.efecto;
}
