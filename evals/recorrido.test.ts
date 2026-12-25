import { describe, expect, test } from "vitest";
import { cargarCatalogo } from "#sdk/catalogo.ts";
import { generateMinute } from "#sdk/generateMinute.ts";
import { caso } from "#sdk/muestras.ts";
import { porReleer } from "#sdk/releer.ts";
import { confirmar, responder } from "#sdk/responder.ts";
import { validateCase } from "#sdk/validateCase.ts";
import type { Documento } from "#shared/caso.ts";
import { NOTARIA } from "./casos.ts";
import { expediente } from "./expediente.ts";

// Así empieza toda solicitud: con los actos marcados y casi ningún dato.
const catalogo = cargarCatalogo();
const combinaciones = Object.entries(catalogo.actos).flatMap(([id, a]) =>
  a.solo_con
    ? []
    : [
        [id],
        [id, ...a.admite.filter((x) => catalogo.actos[x])],
        ...a.admite.filter((x) => catalogo.actos[x]).map((x) => [id, x]),
      ],
);

describe("con los actos marcados y sin documentos", () => {
  test.each(combinaciones.map((c) => [c.join(" + "), c] as const))("%s", (_, actos) => {
    const vacio = caso({}, { actos: actos.map((id) => ({ id })) });
    const conPrecio = responder(vacio, catalogo, { entidad: "negocio", campo: "negocio.precio" }, [
      "100000000",
    ]);
    for (const c of [vacio, conPrecio]) {
      expect(validateCase(c, catalogo, NOTARIA).some((p) => p.efecto === "bloquea")).toBe(true);
      // Salen los actos marcados y ningún otro.
      const partes = generateMinute(c, catalogo, NOTARIA).map((b) => b.id.split("/")[0] ?? "");
      expect(new Set(partes.filter((x) => catalogo.actos[x]))).toEqual(new Set(actos));
    }
  });
});

describe("confirmar un documento", () => {
  // Cada relectura cuesta: lo que una persona ya dio por bueno respalda a los demás, no los pone en duda.
  test.each([55, 50, 98, 112])("no hace releer los otros (expediente %i)", (semilla) => {
    const documentos: Record<string, Documento> = Object.fromEntries(
      expediente(semilla).piezas.map((p, i) => [`${i}/1`, structuredClone(p.verdad)]),
    );
    let actual = caso(documentos, { actos: [{ id: "compraventa" }] });
    for (const [id, campos] of Object.entries(porReleer(actual, catalogo))) {
      const doc = documentos[id] as Documento;
      const cinco = <T>(v: T) => Array<T>(5).fill(v);
      doc.lecturas = { tipo: cinco(doc.tipo), fecha: cinco(doc.fecha ?? null) };
      for (const d of doc.entidades.flatMap((e) => e.datos))
        if (campos.includes(d.campo)) d.lecturas = cinco(d.valor);
    }
    expect(porReleer(actual, catalogo)).toEqual({});
    for (const id of Object.keys(documentos)) {
      actual = confirmar(actual, catalogo, id);
      expect(porReleer(actual, catalogo), `tras confirmar ${id}`).toEqual({});
    }
  });
});
