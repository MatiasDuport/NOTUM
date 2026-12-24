import { Liquid } from "liquidjs";
import { expect, test } from "vitest";
import {
  area,
  documento,
  edad,
  enLetras,
  estadoCivil,
  fecha,
  formaPago,
  numero,
  pesos,
  registrarFiltros,
} from "./filtros.ts";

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

test("escribe cantidades en letras y cifras, y las identificaciones solo en cifras", () => {
  expect(pesos("180000000")).toBe("CIENTO OCHENTA MILLONES DE PESOS ($180.000.000) MONEDA CORRIENTE");
  expect(pesos("180500000")).toBe(
    "CIENTO OCHENTA MILLONES QUINIENTOS MIL PESOS ($180.500.000) MONEDA CORRIENTE",
  );
  expect(numero("1234")).toBe("MIL DOSCIENTOS TREINTA Y CUATRO (1.234)");
  expect(numero("21")).toBe("VEINTIUNO (21)");
  expect(numero("2019-00123")).toBe("2019-00123");
  expect(fecha("2015-03-10")).toBe("diez (10) de marzo de dos mil quince (2015)");
  expect(fecha("2021-12-01")).toBe("primero (1) de diciembre de dos mil veintiuno (2021)");
  expect(documento("cc-1012345678")).toBe("cédula de ciudadanía número 1.012.345.678");
  expect(documento("nit-900123456")).toBe("NIT 900.123.456-8");
  expect(documento("pa-AB12345")).toBe("pasaporte número AB12345");
  expect(documento("rc-1140555666")).toBe("registro civil de nacimiento con NUIP 1.140.555.666");
});

test.each([
  ["2015-12-23", 11],
  ["2015-12-24", 10],
  ["2008-12-23", 18],
  ["2026-02-01", 0],
])("quien nació el %s tiene %i años el 2026-12-23", (nacio, anios) =>
  expect(edad(nacio, "2026-12-23")).toBe(anios),
);

test.each([
  ["72,50 M2", "SETENTA Y DOS PUNTO CINCUENTA METROS CUADRADOS (72,50 M2)"],
  ["72.05 M2", "SETENTA Y DOS PUNTO CERO CINCO METROS CUADRADOS (72,05 M2)"],
  ["90 M2", "NOVENTA METROS CUADRADOS (90 M2)"],
  ["1.250,5 M2", "MIL DOSCIENTOS CINCUENTA PUNTO CINCO METROS CUADRADOS (1.250,5 M2)"],
  ["1.250 M2", "1.250 M2"],
  ["72.500 M2", "72.500 M2"],
  ["2 HECTÁREAS 300 M2", "2 HECTÁREAS 300 M2"],
])("área %s", (valor, dice) => expect(area(valor)).toBe(dice));

test("sin saber el género escribe las dos formas", () => {
  expect(estadoCivil("casado")).toBe("casado(a)");
  expect(estadoCivil("unión marital de hecho")).toBe("unión marital de hecho");
});

test("la forma de pago de la promesa se dice en la escritura, con cantidades en letras", () => {
  expect(formaPago("la suma de $31.000.000 como arras, a la firma de esta promesa")).toBe(
    "la suma de TREINTA Y UN MILLONES DE PESOS ($31.000.000) MONEDA CORRIENTE como arras, a la firma de la promesa de compraventa",
  );
  expect(formaPago("DIEZ MIL PESOS ($10.000) según la promesa de compraventa")).toBe(
    "DIEZ MIL PESOS ($10.000) según la promesa de compraventa",
  );
  expect(formaPago("$ 5,000,000.00 en cheque.")).toBe(
    "CINCO MILLONES DE PESOS ($5.000.000) MONEDA CORRIENTE en cheque.",
  );
});

test("no_suma solo opina cuando ninguna combinación de las cantidades da el total", async () => {
  const liquid = new Liquid();
  registrarFiltros(liquid, () => false);
  const mal = (v: unknown, total: unknown) => liquid.evalValue("v | no_suma: total", { v, total });
  expect(await mal("$20.000.000 de arras y $ 80.000.000,00 de contado", "100000000")).toBe(false);
  // El total escrito además de sus partes.
  expect(await mal("$100.000.000 así: $20.000.000 y $80.000.000", "100000000")).toBe(false);
  expect(await mal("$20.000.000 de arras y $70.000.000 de contado", "100000000")).toBe(true);
  // Sin cantidades, con porcentajes o con un saldo sin cifra no se puede sumar.
  expect(await mal("de contado", "100000000")).toBe(false);
  expect(await mal("$20.000.000 y el 80 % restante a la entrega", "100000000")).toBe(false);
  expect(await mal("$20.000.000 y el saldo a la entrega", "100000000")).toBe(false);
  expect(await mal(null, "100000000")).toBe(false);
  // Un documento con muchas cantidades no puede dejar el servidor sumando.
  const muchas = Array.from({ length: 13 }, (_, i) => `$${2 ** i}`).join(" y ");
  expect(await mal(muchas, "9000000")).toBe(false);
});
test("no_dice encuentra la palabra aunque cierre el texto, y no opina de un texto que falta", () => {
  const liquid = new Liquid();
  registrarFiltros(liquid, () => false);
  const no = (texto?: string) => liquid.parseAndRenderSync("{{ t | no_dice: 'linder' }}", { t: texto });
  expect([no("Lote 1, sin más"), no("Lote 1 con sus LINDER"), no()]).toEqual(["true", "false", "false"]);
});

test("despues_de compara días con años de por medio, y no opina de una fecha que falta", () => {
  const liquid = new Liquid();
  registrarFiltros(liquid, () => false);
  const pasa = (fecha: string | undefined, anios: number) =>
    liquid.parseAndRenderSync("{{ f | despues_de: hoy, n }}", { f: fecha, hoy: "2026-12-23", n: anios });
  expect([pasa("2056-12-23", 30), pasa("2056-12-24", 30), pasa(undefined, 30)]).toEqual([
    "false",
    "true",
    "false",
  ]);
  const mes = (fecha: string) =>
    liquid.parseAndRenderSync("{{ f | despues_de: '2026-11-15', 0, 3 }}", { f: fecha });
  expect([mes("2027-02-15"), mes("2027-02-16")]).toEqual(["false", "true"]);
  // Dos años cumplidos: la fecha de hace dos años exactos ya no es posterior.
  expect([pasa("2024-12-23", -2), pasa("2024-12-24", -2)]).toEqual(["false", "true"]);
});
