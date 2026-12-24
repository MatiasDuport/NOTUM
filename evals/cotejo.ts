// Compara lo que NOTUM aceptaría sin preguntar con la escritura que la notaría ya firmó, leída como un documento más.

import type { Catalogo } from "#sdk/catalogo.ts";
import { Contexto } from "#sdk/contexto.ts";
import { armar } from "#sdk/generateMinute.ts";
import { caso } from "#sdk/muestras.ts";
import { unirHechos } from "#sdk/unirHechos.ts";
import type { Caso, Documento } from "#shared/caso.ts";
import type { Entorno } from "#shared/minuta.ts";
import { comparable, llave, seUsan } from "./medir.ts";

/** `respaldo`: el del dato o, para quién es quién, "papeles"; `de`: tipos de documento o el acto. */
type Aceptado = { respaldo: string; de: string[]; campo: string };
export type Diferencia = Aceptado & { quien: string; notum: string; escritura: string };
export type Cotejo = {
  iguales: Aceptado[];
  diferencias: Diferencia[];
  /** Lo que la escritura no dice: solo lo cubren los expedientes ficticios. */
  sinVerificar: number;
  dudas: number;
};

/** El catálogo con que se lee la escritura: un solo tipo de documento, que puede traer cualquier dato. */
export function paraEscritura(catalogo: Catalogo): Catalogo {
  const campos = new Set(Object.values(catalogo.documentos).flatMap((d) => d.campos));
  const escritura = {
    nombre: "Escritura pública firmada",
    ancla: /ESCRITURA/iu,
    campos: [...campos].filter((c) => !c.startsWith("anotacion.") && c !== "inmueble.total_anotaciones"),
    calcula: [],
  };
  return { ...catalogo, documentos: { escritura } };
}

export function cotejar(leido: Caso, firmada: Documento[], catalogo: Catalogo, notaria: Entorno): Cotejo {
  const ctx = new Contexto(leido, catalogo, notaria);
  armar(ctx);
  const suyos = unirHechos(
    caso(Object.fromEntries(firmada.map((d, i) => [`escritura/${i + 1}`, d]))),
    paraEscritura(catalogo),
  );
  const dice = new Map(suyos.map((h) => [llave(h), h]));
  const nombradas = new Set(suyos.map((h) => h.entidad));
  const r: Cotejo = { iguales: [], diferencias: [], sinVerificar: 0, dudas: 0 };
  const anotar = (a: Aceptado, quien: string, notum: string, escritura: string) => {
    if (notum === escritura) r.iguales.push(a);
    else r.diferencias.push({ ...a, quien, notum, escritura });
  };

  const seUsa = seUsan(ctx.hechos);
  for (const { entidad, campo } of ctx.leidos.values()) {
    const h = ctx.hecho(entidad, campo);
    if (!h || !catalogo.campos[campo]?.pide) continue;
    if (!seUsa(h)) {
      r.dudas++;
      continue;
    }
    const a = {
      respaldo: String(h.respaldo),
      de: [...new Set(h.documentos.map((d) => leido.documentos[d]?.tipo ?? ""))],
      campo,
    };
    const suyo = dice.get(llave(h));
    // Un número que la escritura no nombra puede ser uno mal leído.
    if (!nombradas.has(entidad) && entidad !== "negocio") {
      if (catalogo.campos[campo]?.identifica)
        anotar(a, entidad, comparable(h, catalogo), "no la nombra con ese número");
      else r.sinVerificar++;
    } else if (!suyo?.valores.length) r.sinVerificar++;
    else anotar(a, entidad, comparable(h, catalogo), comparable(suyo, catalogo));
  }

  // Quién es quién: contra lo que la escritura dice del negocio o, si no lo dice así, que al menos los nombre.
  for (const [id, acto] of ctx.actos)
    for (const [papel, def] of Object.entries(acto.papeles)) {
      const quienes = ctx.papel(id, papel);
      if (!quienes.length) continue;
      const a = { respaldo: "papeles", de: [id], campo: papel };
      const segun = [...def.coincide, ...def.origen].find((o) => dice.get(`negocio ${o}`)?.valores.length);
      const esperados = segun
        ? dice.get(`negocio ${segun}`)?.valores
        : quienes.filter((q) => nombradas.has(q));
      const lista = (x: string[] = []) => x.toSorted().join(" | ");
      anotar(a, def.etiqueta, lista(quienes), lista(esperados));
    }
  return r;
}
