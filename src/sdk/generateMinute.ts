import type { Caso } from "#shared/caso.ts";
import { type Bloque, dejaHueco, type Entorno, enParrafos } from "#shared/minuta.ts";
import type { Catalogo, UsoClausula } from "./catalogo.ts";
import { type Alcance, Contexto } from "./contexto.ts";
import { requisitosDe } from "./resolveRequirements.ts";

type Texto = { id: string; base: string };

/** Toda la minuta, en orden. También sirve para saber qué datos usa y cuáles faltan. */
export function armar(ctx: Contexto): Texto[] {
  const { comunes } = ctx.catalogo;
  const salida: Texto[] = [];
  const puestas = new Set<string>();
  const usar = (parte: string, lista: UsoClausula[], acto?: string) => {
    for (const u of lista) {
      const alcance: Alcance = acto ? { acto } : {};
      const quienes = u.cada ? ctx.cada(u.cada, acto) : [undefined];
      const conVariante = u.variante ? ctx.variante(u.variante, alcance) : null;
      if (conVariante && !u.cada && !conVariante.some((v) => v.cumple)) continue;
      for (const entidad of quienes) {
        const suyo = entidad ? { ...alcance, entidad } : alcance;
        if (conVariante && entidad && !conVariante.some((v) => v.entidad === entidad && v.cumple)) continue;
        if (!ctx.cumple(u.si, suyo)) continue;
        const vez = `${u.usar}/${entidad}`;
        if (u.una_vez && puestas.has(vez)) continue;
        puestas.add(vez);
        const base = ctx.redactar(u.usar, suyo);
        if (base) salida.push({ id: [parte, u.usar, entidad].filter(Boolean).join("/"), base });
      }
    }
  };
  usar("apertura", comunes.apertura);
  for (const [id, acto] of ctx.actos) {
    salida.push({ id: `${id}/titulo`, base: `**${acto.nombre.toLocaleUpperCase("es")}**` });
    usar(id, acto.clausulas, id);
  }
  for (const r of requisitosDe(ctx)) {
    if (!r.clausula) continue;
    const alcance = { aportado: r.aportado.length > 0, ...(r.entidad ? { entidad: r.entidad } : {}) };
    const base = ctx.redactar(r.clausula, alcance);
    if (base) salida.push({ id: ["constancia", r.clausula, r.entidad].filter(Boolean).join("/"), base });
  }
  usar("cierre", comunes.cierre);
  return salida;
}

/**
 * Arma la minuta. Conserva las cláusulas editadas de `previa` y las marca para revisar si cambió el texto del
 * que partieron o si les queda un hueco ya resuelto. `catalogoNuevo`: el catálogo cambió desde `previa`, así que
 * todo cambio de texto se revisa.
 */
export function generateMinute(
  caso: Caso,
  catalogo: Catalogo,
  notaria: Entorno,
  previa: Bloque[] = [],
  catalogoNuevo = false,
): Bloque[] {
  const antes = new Map(previa.map((b) => [b.id, b]));
  return armar(new Contexto(caso, catalogo, notaria)).map(({ id, base }) => {
    const previo = antes.get(id);
    const cambio = previo !== undefined && previo.base !== base;
    if (previo?.editado) {
      const nuevo = { ...previo, base };
      return { ...nuevo, revisar: previo.revisar || cambio || dejaHueco(nuevo) };
    }
    return {
      id,
      base,
      parrafos: enParrafos(base),
      editado: false,
      revisar: Boolean(previo?.revisar) || (cambio && catalogoNuevo),
    };
  });
}
