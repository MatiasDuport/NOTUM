// Convierte lo que responde una persona en correcciones y decisiones del caso.
import type { Caso, Correccion, Entidad } from "#shared/caso.ts";
import { ILEGIBLE, MANO } from "#shared/caso.ts";
import type { Catalogo } from "./catalogo.ts";
import { dichos, documentosListos, IDENTIDAD } from "./unirHechos.ts";
import { juntar } from "./valores.ts";

type Datos = Entidad["datos"];
const claseDe = (entidad: string) => entidad.split(":", 1)[0] as Entidad["clase"];

/** Los datos que identifican a una entidad: 'titulo:1234-2015-03-10' → número y fecha. */
function identidad(entidad: string): Datos {
  const id = entidad.slice(entidad.indexOf(":") + 1);
  switch (claseDe(entidad)) {
    case "persona":
      return [{ campo: "persona.numero", valor: id }];
    case "inmueble":
      return [{ campo: "inmueble.matricula", valor: id }];
    case "titulo":
      return [
        { campo: "titulo.numero", valor: id.slice(0, -11) },
        { campo: "titulo.fecha", valor: id.slice(-10) },
      ];
    default:
      return [];
  }
}

const juntarDatos = (previos: Datos, nuevos: Datos): Datos => {
  const campos = new Set(nuevos.map((d) => d.campo));
  return [...previos.filter((d) => !campos.has(d.campo)), ...nuevos];
};

function corregir(caso: Caso, documento: string, clase: Entidad["clase"], ref: string, datos: Datos): Caso {
  const previa: Correccion = caso.correcciones[documento] ?? { entidades: [] };
  const suya = previa.entidades.find((e) => e.clase === clase && e.ref === ref);
  const entidades = [
    ...previa.entidades.filter((e) => e !== suya),
    { clase, ref, datos: juntarDatos(suya?.datos ?? [], datos) },
  ];
  return { ...caso, correcciones: { ...caso.correcciones, [documento]: { ...previa, entidades } } };
}

/** Escribe a mano datos de una entidad, que puede ser nueva. Los que nombran a otra llevan su id: 'persona:cc-1'. */
export function escribir(
  caso: Caso,
  catalogo: Catalogo,
  entidad: string,
  valores: Record<string, string[]>,
): Caso {
  const datos: Datos = [];
  let salida = caso;
  for (const [campo, dichos] of Object.entries(valores)) {
    const def = catalogo.campos[campo];
    if (!def || claseDe(campo.replace(".", ":")) !== claseDe(entidad))
      throw new Error(`No existe el campo ${campo}`);
    if (["persona", "inmueble", "titulo"].includes(def.tipo))
      for (const otra of dichos) salida = corregir(salida, MANO, claseDe(otra), otra, identidad(otra));
    datos.push({ campo, valor: dichos.length || def.multiple ? juntar(dichos) : null });
  }
  return corregir(salida, MANO, claseDe(entidad), entidad, juntarDatos(identidad(entidad), datos));
}

/** Si "no hay" responde ese dato. Una lista del negocio, como a quién se da un poder, siempre tiene a alguien. */
export const puedeFaltar = (catalogo: Catalogo, campo: string): boolean => {
  const def = catalogo.campos[campo];
  return def?.si_falta === null || Boolean(def?.multiple && !campo.startsWith("negocio."));
};

/** El id que tiene en `nuevo` una entidad de `caso` a la que se le corrigió la identidad; si no cambió, el mismo. */
export function idNuevo(caso: Caso, nuevo: Caso, catalogo: Catalogo, entidad: string): string {
  const era = dichos(caso, catalogo).find((d) => d.entidad === entidad);
  const ahora = dichos(nuevo, catalogo);
  if (!era || ahora.some((d) => d.entidad === entidad)) return entidad;
  const es = ahora.find((d) => d.documento === era.documento && d.clase === era.clase && d.ref === era.ref);
  return es?.entidad ?? entidad;
}

/** Lo que decidió una persona sobre una entidad la sigue cuando cambia de id. */
function mudar(caso: Caso, de: string, a: string): Caso {
  if (de === a) return caso;
  const id = (x: string) => (x === de ? a : x);
  const decisiones = caso.decisiones.map((d) => ({
    ...d,
    entidad: id(d.entidad),
    valores: d.valores.map(id),
    vistos: Object.fromEntries(Object.entries(d.vistos).map(([doc, vs]) => [doc, vs.map(id)])),
  }));
  const actos = caso.actos.map((x) =>
    x.papeles
      ? {
          ...x,
          papeles: Object.fromEntries(
            Object.entries(x.papeles).map(([papel, es]) => [papel, [...new Set(es.map(id))]]),
          ),
        }
      : x,
  );
  return { ...caso, decisiones, actos };
}

/** Responde un dato que falta, está en duda o se contradice. Sin valores = no consta. */
export function responder(
  caso: Caso,
  catalogo: Catalogo,
  { entidad, campo }: { entidad: string; campo: string },
  valores: string[],
): Caso {
  if (!valores.length && catalogo.campos[campo]?.multiple && !puedeFaltar(catalogo, campo))
    throw new Error(`Falta decir al menos uno: ${catalogo.campos[campo]?.nombre}`);
  const suyos = dichos(caso, catalogo).filter((d) => d.entidad === entidad && d.campo === campo);
  if (!suyos.length) return escribir(caso, catalogo, entidad, { [campo]: valores });
  // Un número se corrige donde se leyó: así cada documento queda unido a quien corresponde.
  if (IDENTIDAD.has(campo)) {
    const nuevo = suyos.reduce(
      (c, d) => corregir(c, d.documento, d.clase, d.ref, [{ campo, valor: valores[0] ?? null }]),
      caso,
    );
    return mudar(nuevo, entidad, idNuevo(caso, nuevo, catalogo, entidad));
  }
  const vistos: Record<string, string[]> = {};
  for (const d of suyos) vistos[d.documento] = [...(vistos[d.documento] ?? []), ...d.valores];
  const otras = caso.decisiones.filter((d) => d.entidad !== entidad || d.campo !== campo);
  return { ...caso, decisiones: [...otras, { entidad, campo, valores, vistos }] };
}

/** Un clic sobre un documento: todo lo que se leyó de él queda confirmado. Lo ilegible se pregunta aparte. */
export function confirmar(caso: Caso, catalogo: Catalogo, id: string): Caso {
  const doc = documentosListos(caso, catalogo).get(id);
  if (!doc) throw new Error("No existe el documento");
  const entidades = doc.entidades.flatMap(({ clase, ref, datos }) => {
    const vistos = datos.filter((d) => !d.calculo && d.valor !== ILEGIBLE);
    return vistos.length ? [{ clase, ref, datos: vistos.map(({ campo, valor }) => ({ campo, valor })) }] : [];
  });
  const correccion: Correccion = { tipo: doc.tipo, ...(doc.fecha ? { fecha: doc.fecha } : {}), entidades };
  return { ...caso, correcciones: { ...caso.correcciones, [id]: correccion } };
}
