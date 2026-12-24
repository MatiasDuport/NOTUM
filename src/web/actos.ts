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
