import type { Caso } from "#shared/caso.ts";
import type { DatosNotaria } from "#shared/minuta.ts";
import type { Catalogo, RequisitoCatalogo } from "./catalogo.ts";
import { type Alcance, Contexto } from "./contexto.ts";

export type Requisito = {
  /** 'documento/entidad' o 'regla/entidad'. */
  id: string;
  nombre: string;
  /** Basta uno de estos tipos; vacío = es una regla que se cumplió y hay que atender. */
  documentos: string[];
  acto?: string;
  entidad?: string;
  efecto: RequisitoCatalogo["efecto"];
  mensaje?: string;
  clausula?: string;
  fuente: string;
  /** Documentos de la solicitud que lo cumplen. */
  aportado: string[];
};

const FUERZA = ["apoya", "advierte", "constancia", "bloquea"];

/** Los requisitos que aplican ahora. Sin entidades todavía, solo los iniciales. */
export function requisitosDe(ctx: Contexto): Requisito[] {
  const salida = new Map<string, Requisito>();
  const agregar = (r: RequisitoCatalogo, acto?: string) => {
    const tipos = r.documentos.map((d) => ctx.catalogo.documentos[d]?.nombre ?? d);
    const cada = r.cada ?? (r.variante && ctx.catalogo.comunes.variantes[r.variante]?.cada);
    const poner = (entidad?: string) => {
      const docs = entidad ? ctx.documentosDe(entidad) : null;
      const id = entidad ? `${r.id}/${entidad}` : r.id;
      const previo = salida.get(id);
      if (previo && FUERZA.indexOf(previo.efecto) >= FUERZA.indexOf(r.efecto)) return;
      salida.set(id, {
        id,
        nombre: tipos.join(" o ") || (r.mensaje ?? ""),
        documentos: r.documentos,
        ...(acto ? { acto } : {}),
        ...(entidad ? { entidad } : {}),
        efecto: r.efecto,
        ...(r.mensaje ? { mensaje: r.mensaje } : {}),
        // Sin saber de quién se trata no hay texto que escribir.
        ...(r.clausula && (entidad || !cada) ? { clausula: r.clausula } : {}),
        fuente: r.fuente,
        aportado: ctx.deTipo(r.documentos).filter((d) => !docs || docs.has(d)),
      });
    };
    const alcance: Alcance = acto ? { acto } : {};
    if (!cada) {
      if (ctx.cumple(r.si, alcance)) poner();
      return;
    }
    const quienes = ctx.cada(cada, acto);
    if (!quienes.length && r.inicial) poner();
    const activas = r.variante ? ctx.variante(r.variante, alcance) : null;
    for (const entidad of quienes) {
      if (activas && !activas.some((v) => v.entidad === entidad && v.cumple)) continue;
      if (ctx.cumple(r.si, { ...alcance, entidad })) poner(entidad);
    }
  };
  if (!ctx.actos.length) return [];
  for (const r of ctx.catalogo.comunes.requisitos.todos ?? []) agregar(r);
  for (const [id, acto] of ctx.actos) {
    for (const grupo of acto.incluye)
      for (const r of ctx.catalogo.comunes.requisitos[grupo] ?? []) agregar(r, id);
    for (const r of acto.requisitos) agregar(r, id);
  }
  return [...salida.values()];
}

export const resolveRequirements = (caso: Caso, catalogo: Catalogo, notaria: DatosNotaria): Requisito[] =>
  requisitosDe(new Contexto(caso, catalogo, notaria));

export type Variante = { id: string; nombre: string; entidad: string };

/** Las circunstancias reconocidas, como propiedad horizontal o apoderado. */
export function identifyVariants(caso: Caso, catalogo: Catalogo, notaria: DatosNotaria): Variante[] {
  const ctx = new Contexto(caso, catalogo, notaria);
  return Object.entries(catalogo.comunes.variantes).flatMap(([id, { nombre }]) =>
    ctx.variante(id, {}).flatMap((v) => (v.cumple ? [{ id, nombre, entidad: v.entidad }] : [])),
  );
}
