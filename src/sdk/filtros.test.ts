import { Liquid } from "liquidjs";
import { expect, test } from "vitest";
import {
  area,
  documento,
  edad,
  enLetras,
  enLetrasYCifras,
  estadoCivil,
  fecha,
  formaPago,
  medidaDudosa,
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
  // En un texto libre no se rechaza: queda como lo escribieron.
  for (const t of ["paga $1.000.000.000.000 así", "$0"]) expect(enLetrasYCifras(t)).toBe(t);
  expect(area("1000000000000 M2")).toBe("1000000000000 M2");
});

test("escribe cantidades e identificaciones en letras y cifras", () => {
  expect(pesos("180000000")).toBe("CIENTO OCHENTA MILLONES DE PESOS ($180.000.000) MONEDA CORRIENTE");
  expect(pesos("180500000")).toBe(
    "CIENTO OCHENTA MILLONES QUINIENTOS MIL PESOS ($180.500.000) MONEDA CORRIENTE",
  );
  expect(numero("1234")).toBe("MIL DOSCIENTOS TREINTA Y CUATRO (1.234)");
  expect(numero("21")).toBe("VEINTIUNO (21)");
  expect(numero("2019-00123")).toBe("2019-00123");
  expect(fecha("2015-03-10")).toBe("diez (10) de marzo de dos mil quince (2015)");
  expect(fecha("2021-12-01")).toBe("primero (1) de diciembre de dos mil veintiuno (2021)");
  expect(documento("cc-1012345678")).toBe(
    "cédula de ciudadanía número MIL DOCE MILLONES TRESCIENTOS CUARENTA Y CINCO MIL SEISCIENTOS SETENTA Y OCHO (1.012.345.678)",
  );
  expect(documento("nit-900123456")).toBe(
    "NIT NOVECIENTOS MILLONES CIENTO VEINTITRÉS MIL CUATROCIENTOS CINCUENTA Y SEIS GUION OCHO (900.123.456-8)",
  );
  expect(documento("cc-23456")).toBe(
    "cédula de ciudadanía número VEINTITRÉS MIL CUATROCIENTOS CINCUENTA Y SEIS (23.456)",
  );
  expect(documento("pa-AB12345")).toBe("pasaporte número AB DOCE MIL TRESCIENTOS CUARENTA Y CINCO (AB12345)");
  expect(documento("rc-1140555666")).toBe(
    "registro civil de nacimiento con NUIP MIL CIENTO CUARENTA MILLONES QUINIENTOS CINCUENTA Y CINCO MIL SEISCIENTOS SESENTA Y SEIS (1.140.555.666)",
  );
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

// Decreto 960 de 1970, art. 19: no exceptúa identificadores ni direcciones.
test.each([
  [
    "matrícula 50C-1234567",
    "matrícula CINCUENTA C GUION UN MILLÓN DOSCIENTOS TREINTA Y CUATRO MIL QUINIENTOS SESENTA Y SIETE (50C-1234567)",
  ],
  ["código 0125", "código CERO UNO DOS CINCO (0125)"],
  [
    "05001000000000",
    "CERO CINCO CERO CERO UNO CERO CERO CERO CERO CERO CERO CERO CERO CERO (05001000000000)",
  ],
  ["Carrera 45A # 12-30", "Carrera CUARENTA Y CINCO A (45A) # DOCE GUION TREINTA (12-30)"],
  ["Ley 675 de 2001", "Ley SEISCIENTOS SETENTA Y CINCO (675) de DOS MIL UNO (2001)"],
  [
    "resolución LC-2023-0456/9",
    "resolución LC GUION DOS MIL VEINTITRÉS GUION CERO CUATRO CINCO SEIS BARRA NUEVE (LC-2023-0456/9)",
  ],
  ["en 12,05 metros.", "en DOCE COMA CERO CINCO (12,05) metros."],
  ["1.500 acciones", "MIL QUINIENTOS (1.500) acciones"],
  ["la escritura 4.120.", "la escritura CUATRO MIL CIENTO VEINTE (4.120)."],
  ["1.250,50 metros", "MIL DOSCIENTOS CINCUENTA COMA CINCUENTA (1.250,50) metros"],
  // Un porcentaje no llega a miles: son decimales.
  ["el 33.333 %", "el TREINTA Y TRES PUNTO TRESCIENTOS TREINTA Y TRES POR CIENTO (33.333 %)"],
  ["el 50 % y el 12,5%", "el CINCUENTA POR CIENTO (50 %) y el DOCE COMA CINCO POR CIENTO (12,5%)"],
  ["la Notaría 2a y el artículo 5º", "la Notaría SEGUNDA (2a) y el artículo QUINTO (5º)"],
  ["saldo de $ 1.500.000,00", "saldo de UN MILLÓN QUINIENTOS MIL PESOS ($1.500.000) MONEDA CORRIENTE"],
])("%s, en letras y cifras", (texto, dice) => {
  expect(enLetrasYCifras(texto)).toBe(dice);
  // Lo que ya está en letras no se repite.
  expect(enLetrasYCifras(dice)).toBe(dice);
});

test("una medida con un punto y tres cifras es dudosa; con otra forma, no", () => {
  expect(medidaDudosa("Lote 12.500: Norte, en 12.500 mts con el lote 5")).toEqual({
    medida: "12.500 mts",
    opciones: [
      "Lote 12.500: Norte, en 12500 mts con el lote 5",
      "Lote 12.500: Norte, en 12,500 mts con el lote 5",
    ],
  });
  expect(medidaDudosa("72.500 M2")?.opciones).toEqual(["72500 M2", "72,500 M2"]);
  for (const t of ["72.50 M2", "72,500 M2", "72500 M2", "1.250.000 M2", "20.000,00 M2", "Lote 12.500"])
    expect(medidaDudosa(t)).toBeUndefined();
});

test("el título se nombra según quién lo expidió", () => {
  const liquid = new Liquid();
  registrarFiltros(liquid, () => false);
  const de = (despacho: string) => {
    const datos: Record<string, string> = { numero: "366", fecha: "2015-03-10", despacho };
    const titulo = { liquidMethodMissing: (c: string) => datos[c] };
    return liquid.evalValueSync("t | titulo", { t: titulo });
  };
  const n = "número TRESCIENTOS SESENTA Y SEIS (366) del diez (10) de marzo de dos mil quince (2015)";
  expect(de("NOTARIA 27 DE BOGOTA")).toBe(`la escritura pública ${n}, otorgada en la NOTARIA 27 DE BOGOTA`);
  expect(de("JUZGADO 2 CIVIL DE CALI")).toBe(`la providencia judicial ${n}, del JUZGADO 2 CIVIL DE CALI`);
  expect(de("INCORA DE CALI")).toBe(`la resolución ${n}, de INCORA DE CALI`);
  // Lo que no se sabe no se afirma.
  expect(de("ALCALDIA DE CALI")).toBe(`el título ${n}, de ALCALDIA DE CALI`);
});

test("deja igual lo ya escrito en letras, los pendientes y lo que se copia tal cual", () => {
  for (const t of [
    "seis (6) meses",
    "setenta por ciento (70 %)",
    "CIEN METROS (100 M2)",
    "[PENDIENTE: Ley 70]",
  ])
    expect(enLetrasYCifras(t)).toBe(t);
  expect(enLetrasYCifras("INVERSIONES 2000 S.A.S., piso 20", ["INVERSIONES 2000 S.A.S."])).toBe(
    "INVERSIONES 2000 S.A.S., piso VEINTE (20)",
  );
});

test("sin saber el género escribe las dos formas", () => {
  expect(estadoCivil("casado")).toBe("casado(a)");
  expect(estadoCivil("unión marital de hecho")).toBe("unión marital de hecho");
});

test("la forma de pago de la promesa se dice en la escritura, con cantidades en letras", () => {
  const escrita = (v: string) => enLetrasYCifras(formaPago(v));
  expect(escrita("la suma de $31.000.000 como arras, a la firma de esta promesa")).toBe(
    "la suma de TREINTA Y UN MILLONES DE PESOS ($31.000.000) MONEDA CORRIENTE como arras, a la firma de la promesa de compraventa",
  );
  expect(escrita("DIEZ MIL PESOS ($10.000) según la promesa de compraventa")).toBe(
    "DIEZ MIL PESOS ($10.000) según la promesa de compraventa",
  );
  expect(escrita("$ 5,000,000.00 en cheque.")).toBe(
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
