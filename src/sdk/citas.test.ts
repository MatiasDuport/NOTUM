import { expect, test } from "vitest";
import { cargarCatalogo } from "./catalogo.ts";
import { trae } from "./citas.ts";

// Que reconozca los valores verdaderos se prueba con los expedientes de evals/expediente.test.ts.
const catalogo = cargarCatalogo();
const dice = (texto: string, campo: string, valor: string) => trae(texto, campo, valor, [], catalogo);

test.each([
  ["persona.numero", "cc-1234567", "C.C. 1.234.567 de Cali", "C.C. 1.234.561 de Cali"],
  ["negocio.precio", "180000000", "por $180.000.000 M/CTE", "por $18.000.000 M/CTE"],
  ["titulo.fecha", "2015-03-10", "del 10 de marzo de 2015", "del 10 de mayo de 2015"],
  ["titulo.fecha", "2015-03-10", "10-03-2015", "11-03-2015"],
  ["inmueble.matricula", "50C-1234567", "Matrícula 50C-1234567", "Matrícula 50C-1234568"],
  ["persona.nombre", "ANA PÉREZ", "Ana Pérez, mayor de edad", "Ana Peláez, mayor de edad"],
  ["persona.estado_civil", "casado", "de estado civil casada", "de estado civil soltera"],
])("%s: %s", (campo, valor, si, no) => {
  expect(dice(si, campo, valor)).toBe(true);
  expect(dice(no, campo, valor)).toBe(false);
});
