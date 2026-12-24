import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { parse } from "yaml";
import { z } from "zod";
import { clave, TIPOS } from "./valores.ts";

const Campo = z.strictObject({
  tipo: z.enum(TIPOS),
  multiple: z.boolean().default(false),
  identifica: z.boolean().default(false),
  manda: z.array(z.string()).default([]),
  si_falta: z.string().nullable().optional(),
  pide: z.string().optional(),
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
const Respaldo = z.strictObject({ automatica: z.array(z.string()), medicion: z.string().nullable() });

export type Catalogo = {
  campos: Record<string, z.infer<typeof Campo>>;
  documentos: Record<string, z.infer<typeof TipoDocumento>>;
  codigos: Record<string, z.infer<typeof Codigo>>;
  fiabilidad: Record<"calculo" | "cruce" | "relectura", z.infer<typeof Respaldo>>;
};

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
    z.strictObject({ calculo: Respaldo, cruce: Respaldo, relectura: Respaldo }),
  );

  if (campos && documentos && codigos && fiabilidad) {
    const exige = (existe: unknown, texto: string) => existe || problemas.push(texto);
    for (const [id, c] of Object.entries(campos))
      for (const d of c.manda)
        exige(d in documentos, `campos.yaml: ${id} nombra un documento que no existe: ${d}`);
    for (const [id, d] of Object.entries(documentos))
      for (const c of [...d.campos, ...d.calcula])
        exige(c in campos, `documentos.yaml: ${id} nombra un campo que no existe: ${c}`);
    const leidos = new Set(Object.values(documentos).flatMap((d) => d.campos));
    for (const [id, c] of Object.entries(campos))
      if (leidos.has(id) || c.identifica) exige(c.pide, `campos.yaml: ${id} se lee y no dice qué se pide`);
    for (const [id, f] of Object.entries(fiabilidad)) {
      for (const d of f.automatica)
        exige(d in documentos, `fiabilidad.yaml: ${id} nombra un documento que no existe: ${d}`);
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
    if (!problemas.length) return { campos, documentos, codigos, fiabilidad };
  }
  throw new Error(`Catálogo inválido:\n${problemas.join("\n")}`);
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
