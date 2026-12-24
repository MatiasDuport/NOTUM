// Un Claude de mentira que responde según la respuesta conocida, con errores a propósito. Sirve para probar
// el recorrido sin gastar; no dice nada de la precisión real.

import { cargarCatalogo } from "#sdk/catalogo.ts";
import { trae } from "#sdk/citas.ts";
import type { ClienteIA } from "#sdk/claude.ts";
import type { Azar } from "#sdk/muestras.ts";
import type { Documento, Entidad } from "#shared/caso.ts";

export type Falla = (valor: string, campo: string) => string | null;

const catalogo = cargarCatalogo();

/** Cita la página entera, si es texto: aquí se prueba que se compruebe, no cómo cita Claude. */
const responder = (e: Entidad, textos: [n: number, texto: string][], falla: Falla) => ({
  ref: e.ref,
  clase: e.clase,
  datos: e.datos.map(({ campo, valor }) => {
    const [pagina, cita] = textos.find(([, t]) => valor && trae(t, campo, valor, [], catalogo)) ?? [0, ""];
    return { campo, valor: valor === null ? null : falla(valor, campo), pagina, cita };
  }),
});

/** `documentos`: los del archivo que se está leyendo, con sus páginas. */
export function iaSimulada(
  documentos: Documento[],
  falla: Falla = (v) => v,
): ClienteIA & { llamadas: string[] } {
  const llamadas: string[] = [];
  return {
    llamadas,
    async pedir({ operacion, sistema, contenido, esquema }) {
      llamadas.push(operacion);
      const rotulos = contenido.flatMap((b) => (b.type === "text" ? [b.text] : []));
      const propias = rotulos.flatMap((t) =>
        /^\[Página (\d+), propia/.exec(t)?.[1] ? [Number(/\d+/.exec(t)?.[0])] : [],
      );
      const pedido = rotulos.at(-1) ?? "";
      const textos = rotulos.flatMap((t): [number, string][] => {
        const [, n, contenido] = /^\[Página (\d+)\]\n<contenido>\n(.*)\n<\/contenido>$/s.exec(t) ?? [];
        return contenido === undefined ? [] : [[Number(n), contenido]];
      });
      if (operacion === "leer")
        return esquema.parse({
          documentos: documentos.map((d) => ({
            tipo: d.tipo,
            titulo: d.titulo ?? "",
            fecha: d.fecha ?? null,
            paginas: d.paginas.map((p) => ({ n: p.n, recuadro: [] })),
            entidades: d.entidades.map((e) => responder(e, textos, falla)),
          })),
        });
      if (operacion === "ubicar") return esquema.parse({ caja: [100, 100, 300, 130] });
      if (operacion === "ampliar") {
        const dato = documentos
          .flatMap((d) => d.entidades.flatMap((e) => e.datos))
          .find((d) => {
            const def = catalogo.campos[d.campo];
            return def?.amplia && d.valor && sistema.includes(def.pide ?? "¿?");
          });
        return esquema.parse({ numero: dato?.valor ? falla(dato.valor, dato.campo) : null });
      }
      const mismos = documentos.filter((d) => d.paginas.map((p) => p.n).join() === propias.join());
      const doc = mismos.find((d) => pedido.includes(d.titulo ?? "¿?")) ?? mismos[0];
      if (!doc) return null;
      // Como el modelo real, solo devuelve los campos que el esquema admite.
      const entidades = doc.entidades.map((e) => {
        const r = responder(e, textos, falla);
        const cabe = (d: (typeof r.datos)[number]) =>
          esquema.safeParse({ tipo: doc.tipo, fecha: null, entidades: [{ ...r, datos: [d] }] }).success;
        return { ...r, datos: r.datos.filter(cabe) };
      });
      return esquema.parse({ tipo: doc.tipo, fecha: doc.fecha ?? null, entidades });
    },
  };
}

/** Confunde una cifra o una letra con esa probabilidad, y a veces lo admite. */
export const equivocarse =
  (r: Azar, tasa: number): Falla =>
  (valor, campo) => {
    if (
      /\.(titulo|de|a|cancela|vendedores|compradores|inmuebles|apoderado|representante)$/.test(campo) ||
      !r.si(tasa)
    )
      return valor;
    if (r.si(0.5)) return "?";
    const i = r.entero(valor.length);
    const c = valor[i] ?? "";
    return (
      valor.slice(0, i) + (/\d/.test(c) ? String((Number(c) + 1 + r.entero(9)) % 10) : c) + valor.slice(i + 1)
    );
  };
