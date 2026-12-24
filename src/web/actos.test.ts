import { expect, test } from "vitest";
import type { ActoVista, SolicitudVista } from "#shared/api.ts";
import { pierdeTrabajo, sePuede, validos } from "./actos.ts";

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
