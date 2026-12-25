import { expect, test } from "vitest";
import type { ActoVista, CatalogoVista, SolicitudVista } from "#shared/api.ts";
import { buscarTipos, pierdeTrabajo, sePuede, validos } from "./actos.ts";
import { rastro } from "./formato.ts";

const acto = (id: string, mas: Partial<ActoVista> = {}): ActoVista => ({
  id,
  nombre: id,
  familia: "",
  disponible: true,
  ...mas,
});
const patrimonio = acto("patrimonio", { solo_con: ["compraventa"] });
const hipoteca = {
  ...acto("hipoteca"),
  sinonimos: [],
  admite: [acto("compraventa"), patrimonio, acto("retirado", { disponible: false })],
};

test("quitar un acto se lleva los que lo necesitaban", () => {
  expect(validos(hipoteca, ["compraventa", "patrimonio"])).toEqual(["hipoteca", "compraventa", "patrimonio"]);
  expect(validos(hipoteca, ["patrimonio"])).toEqual(["hipoteca"]);
});

test("al cambiar de tipo se desmarca lo que no admite o ya no está disponible", () => {
  expect(validos(hipoteca, ["cancelacion", "compraventa", "retirado"])).toEqual(["hipoteca", "compraventa"]);
  expect(sePuede(patrimonio, ["hipoteca"])).toBe(false);
});

test("avisa si lo que se quita tenía trabajo de una persona", () => {
  const vista = {
    minuta: [{ id: "compraventa/precio", editado: true }],
    actos: [{ id: "patrimonio", papeles: {}, aMano: ["beneficiario"] }],
  } as unknown as SolicitudVista;
  expect(pierdeTrabajo(vista, ["hipoteca"])).toBe(false);
  expect(pierdeTrabajo(vista, ["compraventa"])).toBe(true);
  expect(pierdeTrabajo(vista, ["patrimonio"])).toBe(true);
});

test("al buscar va primero lo que coincide por su nombre y se puede hacer", () => {
  const tipo = (id: string, familia: string, mas: Partial<ActoVista> = {}) => ({
    ...acto(id, { familia, ...mas }),
    sinonimos: [],
    admite: [],
  });
  const tipos = [
    tipo("Administración", "Hipotecas"),
    tipo("Cesión de hipotecas", "Hipotecas", { disponible: false }),
    tipo("Hipotecas abiertas", "Hipotecas"),
    tipo("Poder", "Poderes"),
  ];
  const ids = buscarTipos({ tipos } as unknown as CatalogoVista, " hipóteca ").map((t) => t.id);
  expect(ids).toEqual(["Hipotecas abiertas", "Cesión de hipotecas", "Administración"]);
});

test("un dato se busca en la minuta como sale escrito", () => {
  expect(rastro("cc-51234567")).toBe("51.234.567");
  expect(rastro("389000000")).toBe("389.000.000");
  expect(rastro("persona:cc-51234567")).toBe("51.234.567");
  expect(rastro("inmueble:300-777777")).toBe("300-777777");
  for (const v of ["true", "2012-05-04", "12"]) expect(rastro(v)).toBeUndefined();
});
