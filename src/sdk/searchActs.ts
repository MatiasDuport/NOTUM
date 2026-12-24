import type { Catalogo } from "./catalogo.ts";
import { palabras } from "./valores.ts";

export type ActoResumen = {
  id: string;
  nombre: string;
  familia: string;
  disponible: boolean;
  motivo?: string;
};
export type TipoMinuta = ActoResumen & {
  /** Actos que se pueden marcar; con `solo_con`, cuando también está marcado uno de esos. */
  admite: (ActoResumen & { solo_con?: string[] })[];
};

export function resumen(id: string, catalogo: Catalogo): ActoResumen & { solo_con?: string[] } {
  const acto = catalogo.actos[id];
  const otro = catalogo.noDisponibles[id];
  const { nombre, familia, solo_con } = acto ?? otro ?? { nombre: id, familia: "", solo_con: undefined };
  return {
    id,
    nombre,
    familia,
    disponible: Boolean(acto),
    ...(otro?.motivo ? { motivo: otro.motivo } : {}),
    ...(solo_con ? { solo_con } : {}),
  };
}

/** Tipos de minuta que coinciden con la búsqueda, por categoría y, en cada una, primero los que coinciden por su nombre. */
export function searchActs(consulta: string, catalogo: Catalogo): TipoMinuta[] {
  const buscadas = palabras(consulta);
  const todos = { ...catalogo.noDisponibles, ...catalogo.actos };
  const { familias } = catalogo.comunes;
  const coincide = (...textos: string[]) => {
    const suyas = palabras(textos.join(" "));
    return buscadas.every((b) => suyas.some((s) => s.startsWith(b)));
  };
  return Object.entries(todos)
    .filter(([, a]) => !a.solo_con && coincide(a.nombre, a.familia, ...a.sinonimos))
    .sort(
      ([, a], [, b]) =>
        familias.indexOf(a.familia) - familias.indexOf(b.familia) ||
        Number(coincide(b.nombre, ...b.sinonimos)) - Number(coincide(a.nombre, ...a.sinonimos)) ||
        a.nombre.localeCompare(b.nombre, "es"),
    )
    .map(([id]) => ({
      ...resumen(id, catalogo),
      admite: (catalogo.actos[id]?.admite ?? []).map((x) => resumen(x, catalogo)),
    }));
}
