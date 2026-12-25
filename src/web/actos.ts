import type { ActoVista, CatalogoVista, SolicitudVista } from "#shared/api.ts";

type Tipo = CatalogoVista["tipos"][number];
export const tipoDe = (catalogo: CatalogoVista, id: string | undefined): Tipo | undefined =>
  catalogo.tipos.find((t) => t.id === id);

/** Se puede marcar: está disponible y también está marcado el acto que necesita. */
export const sePuede = (acto: ActoVista, marcados: string[]): boolean =>
  acto.disponible && (!acto.solo_con || acto.solo_con.some((s) => marcados.includes(s)));

/** Los actos que siguen marcados con ese tipo. Al quitar uno se van también los que lo necesitaban. */
export function validos(tipo: Tipo, otros: string[]): string[] {
  let quedan = [tipo.id, ...otros.filter((id) => id !== tipo.id)];
  for (;;) {
    const siguen = quedan.filter(
      (id) => id === tipo.id || tipo.admite.some((a) => a.id === id && sePuede(a, quedan)),
    );
    if (siguen.length === quedan.length) return siguen;
    quedan = siguen;
  }
}

/** Lo que se perdería al quitar esos actos: cláusulas editadas y papeles decididos por una persona. */
export const pierdeTrabajo = (vista: SolicitudVista, quitados: string[]): boolean =>
  quitados.some(
    (id) =>
      vista.minuta.some((b) => b.editado && b.id.startsWith(`${id}/`)) ||
      vista.actos.some((a) => a.id === id && a.aMano.length > 0),
  );

const plano = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
/** Cada palabra escrita debe empezar alguna del acto. */
export const coincide = (texto: string, busca: string) => {
  const suyas = plano(texto).split(/[^a-z0-9]+/);
  return plano(busca)
    .split(/\s+/)
    .every((b) => suyas.some((s) => s.startsWith(b)));
};
/** Va primero lo que coincide por su nombre y no solo por su categoría. */
export const puntaje = (_: string, busca: string, [familia = "", ...claves]: string[] = []) =>
  coincide(claves.join(" "), busca) ? 1 : coincide([familia, ...claves].join(" "), busca) ? 0.5 : 0;
/** Los tipos que coinciden con lo escrito: primero por su nombre, y los que se pueden hacer antes. */
export const buscarTipos = (catalogo: CatalogoVista, texto: string): Tipo[] =>
  catalogo.tipos
    .map((t) => ({ t, n: puntaje("", texto.trim(), [t.familia, t.nombre, ...t.sinonimos]) }))
    .filter(({ n }) => n > 0)
    .sort((a, b) => b.n - a.n || Number(b.t.disponible) - Number(a.t.disponible))
    .map(({ t }) => t);
/** Por qué no se puede hacer, si hay algo que decir. */
export const porQueNo = (acto: ActoVista): string | undefined =>
  acto.motivo === "retirado" ? undefined : acto.motivo;
