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

/** Tipos de minuta que coinciden con la búsqueda, por categoría. Cada palabra debe empezar alguna del acto. */
export function searchActs(consulta: string, catalogo: Catalogo): TipoMinuta[] {
  const buscadas = palabras(consulta);
  const todos = { ...catalogo.noDisponibles, ...catalogo.actos };
  const { familias } = catalogo.comunes;
  return Object.entries(todos)
    .filter(([, a]) => {
      if (a.solo_con) return false;
      const suyas = palabras([a.nombre, a.familia, ...a.sinonimos].join(" "));
      return buscadas.every((b) => suyas.some((s) => s.startsWith(b)));
    })
    .sort(
      ([, a], [, b]) =>
        familias.indexOf(a.familia) - familias.indexOf(b.familia) || a.nombre.localeCompare(b.nombre, "es"),
    )
    .map(([id]) => ({
      ...resumen(id, catalogo),
      admite: (catalogo.actos[id]?.admite ?? []).map((x) => resumen(x, catalogo)),
    }));
}
