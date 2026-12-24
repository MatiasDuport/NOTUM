import { expect, test } from "vitest";
import { enLetras } from "./filtros.ts";

test.each([
  [1, "UN"],
  [16, "DIECISÉIS"],
  [21, "VEINTIÚN"],
  [31, "TREINTA Y UN"],
  [100, "CIEN"],
  [101, "CIENTO UN"],
  [555, "QUINIENTOS CINCUENTA Y CINCO"],
  [1000, "MIL"],
  [21_000, "VEINTIÚN MIL"],
  [1_000_000, "UN MILLÓN"],
  [180_500_000, "CIENTO OCHENTA MILLONES QUINIENTOS MIL"],
  [1_250_000_700, "MIL DOSCIENTOS CINCUENTA MILLONES SETECIENTOS"],
])("%i en letras", (n, letras) => expect(enLetras(n)).toBe(letras));

test("no escribe lo que no sabe escribir", () => {
  for (const n of [0, -1, 1.5, 1e12]) expect(() => enLetras(n)).toThrow();
});
