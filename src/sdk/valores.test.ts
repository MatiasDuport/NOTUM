import { describe, expect, test } from "vitest";
import { ILEGIBLE } from "#shared/caso.ts";
import { digitoNit, mismoValor, normalizar } from "./valores.ts";

describe("normalizar", () => {
  test.each([
    ["documento", "CC 1.234.567", "cc-1234567"],
    ["documento", "cc-0001234", "cc-1234"],
    ["documento", "NIT 899.999.090-2", "nit-899999090"],
    ["documento", "nit-899999090", "nit-899999090"],
    ["documento", "NIT 899.999.090-3", ILEGIBLE],
    ["documento", "CC 1023331538 X", "cc-1023331538"],
    ["documento", "CE 710940 X | CE 710940", "ce-710940"],
    ["documento", "CC 1023331538 | CC 710940", ILEGIBLE],
    ["documento", "NIT 79.123.456-0", "cc-79123456"],
    ["documento", "NIT 612345678", ILEGIBLE],
    ["documento", "NIT 899.999.090 2", "nit-899999090"],
    ["documento", "NIT 899.999.090.2", "nit-899999090"],
    ["documento", "NIT 8999990902", "nit-899999090"],
    ["documento", "NIT 8999990903", ILEGIBLE],
    ["documento", "NIT 899.999.090–2", "nit-899999090"],
    ["documento", "N.I.T. 899.999.090-2", "nit-899999090"],
    ["documento", "NIT 79.123.456 0", "cc-79123456"],
    ["documento", "NIT 1020304050", "cc-1020304050"],
    ["documento", "NIT 7020304050", ILEGIBLE],
    ["documento", "C.C. 79.123.456", "cc-79123456"],
    ["documento", "CC No. 79.123.456", "cc-79123456"],
    ["documento", "C.C. N° 79.123.456", "cc-79123456"],
    ["documento", "PASAPORTE AB123456", "pa-AB123456"],
    ["documento", "PA No. AB123456", "pa-AB123456"],
    ["documento", "pa-NO123456", "pa-NO123456"],
    ["documento", "pa-AB123456", "pa-AB123456"],
    ["documento", "T.I. 1.029.384.756", "ti-1029384756"],
    ["documento", "RC 1.140.555.666", "rc-1140555666"],
    ["documento", "1234567", ILEGIBLE],
    ["matricula", "50c - 1234567", "50C-1234567"],
    ["matricula", "001-98765", "001-98765"],
    ["matricula", "50C-00000100", "50C-100"],
    ["matricula", "050C-01234567", "50C-1234567"],
    ["matricula", "050C01234567", "50C-1234567"],
    ["matricula", "01N–5", "01N-5"],
    ["matricula", "00198765", ILEGIBLE],
    ["matricula", "50C-0", ILEGIBLE],
    ["matricula", "50C", ILEGIBLE],
    ["dinero", "$ 120.000.000,00", "120000000"],
    ["dinero", "120000000", "120000000"],
    ["dinero", "120.00", ILEGIBLE],
    ["dinero", "$85,000,000", "85000000"],
    ["dinero", "$85,000,000.00", "85000000"],
    ["dinero", "$120.000.000.oo", "120000000"],
    ["dinero", "$120.000.000,oo M/CTE", "120000000"],
    ["dinero", "120.000.000 pesos", "120000000"],
    ["dinero", "1.234,56", ILEGIBLE],
    ["dinero", "120,000.000", ILEGIBLE],
    ["dinero", "0", ILEGIBLE],
    ["dinero", "$999.999.999.999", "999999999999"],
    ["dinero", "$1.000.000.000.000", ILEGIBLE],
    ["numero", "1.234", "1234"],
    ["numero", "No. 0123", "123"],
    ["numero", "S/N", "S/N"],
    ["numero", "2015-0123", "2015-0123"],
    ["numero", "05001310300120150012300", "05001310300120150012300"],
    ["fecha", "2015-03-10", "2015-03-10"],
    ["fecha", "2015-02-30", ILEGIBLE],
    ["fecha", "10/03/2015", ILEGIBLE],
    ["entero", "012", "12"],
    ["entero", "1?", ILEGIBLE],
    ["codigo", "125", "0125"],
    ["booleano", "true", "true"],
    ["booleano", "sí", ILEGIBLE],
    ["texto", "  a   b ", "a b"],
    ["texto", "Calle ?0", ILEGIBLE],
  ] as const)("%s: %s → %s", (tipo, entrada, salida) => {
    expect(normalizar(tipo, false, entrada)).toBe(salida);
  });

  test("un dígito tapado de un NIT se calcula con el de verificación; dos, no", () => {
    const n = (v: string) => normalizar("documento", false, v);
    expect(n("NIT 985.987.?16-6")).toBe("nit-985987616");
    expect(n("NIT 945.203.4?0-8")).toBe("nit-945203440");
    expect(n("NIT 985.9?7.?16-6")).toBe(ILEGIBLE);
    expect(n("NIT 985.987.?16")).toBe(ILEGIBLE);
    // Con menos cifras, lo tapado era más de un dígito.
    for (let d = 0; d < 10; d++) expect(n(`NIT 98?.616-${d}`)).toBe(ILEGIBLE);
    expect(n("CC 1.0?5.581.784")).toBe(ILEGIBLE);
  });
  test("un código catastral se junta, y si le faltan o sobran cifras no se leyó bien", () => {
    const n = (v: string) => normalizar("catastral", false, v);
    expect(n("0100 0000 0123 0045 0000 0000 0000 00")).toBe("010000000123004500000000000000");
    expect(n("01-02-0123-0045-000")).toBe("01-02-0123-0045-000");
    expect(n("AAA0123ABCD")).toBe("AAA0123ABCD");
    expect(n("1".repeat(25))).toBe("1".repeat(25));
    for (const largo of [22, 28, 29, 31]) expect(n("1".repeat(largo))).toBe(ILEGIBLE);
    expect(mismoValor("catastral", "01-02-0123", "01020123")).toBe(true);
  });
  test("lo que el documento no dice sigue sin decirse", () => {
    expect(normalizar("texto", false, null)).toBeNull();
  });

  test("una lista se ordena, y basta un elemento ilegible para descartarla", () => {
    expect(normalizar("persona", true, "p2 | p1")).toBe("p1 | p2");
    expect(normalizar("persona", true, "")).toBe("");
    expect(normalizar("persona", true, "p1 | ?")).toBe(ILEGIBLE);
  });
});

test("dígito de verificación del NIT, incluidos 0 y 1", () => {
  expect(digitoNit("899999090")).toBe("2");
  expect(digitoNit("800197268")).toBe("4");
  const digitos = new Set(Array.from({ length: 200 }, (_, i) => digitoNit(String(900000000 + i))));
  expect([...digitos].sort().join("")).toBe("0123456789");
});

describe("mismoValor", () => {
  test("los nombres ignoran tildes, mayúsculas y orden", () => {
    expect(mismoValor("nombre", "PÉREZ GÓMEZ ANA", "Ana Perez Gomez")).toBe(true);
    expect(normalizar("texto", false, "El inmueble hace parte de ella")).toBe("hace parte de ella");
    expect(normalizar("texto", false, "El inmueble no hace parte de ella")).toBe("no hace parte de ella");
    expect(normalizar("texto", false, "El inmueble se entrega hoy")).toBe("El inmueble se entrega hoy");
    expect(mismoValor("nombre", "Ana Pérez", "Ana María Pérez")).toBe(false);
  });
  test("la sigla de una sociedad, con puntos o sin ellos, es la misma", () => {
    for (const s of ["S.A.S.", "S.A.S", "S. A. S."])
      expect(mismoValor("nombre", `Inversiones Sol ${s}`, "INVERSIONES SOL SAS")).toBe(true);
    expect(mismoValor("nombre", "Inversiones Sol S.A.", "INVERSIONES SOL SAS")).toBe(false);
  });
  test.each(["Calle 10 N° 5-20", "CL 10 Nº 5 - 20", "Cll 10 N.° 5-20", "Cll 10 Nro. 5-20"])(
    "«%s» es CL 10 # 5-20",
    (d) => {
      expect(mismoValor("direccion", d, "CL 10 # 5-20")).toBe(true);
    },
  );
  test("una N suelta puede ser Norte", () => {
    expect(mismoValor("direccion", "KR 10 N 5 20", "KR 10 5 20")).toBe(false);
  });
  test("las direcciones igualan abreviaturas, no números", () => {
    expect(mismoValor("direccion", "Calle 10 No. 5-20 Apartamento 502", "CL 10 # 5 - 20 AP 502")).toBe(true);
    expect(mismoValor("direccion", "CL 10 5 20 AP 502", "CL 10 5 20 AP 503")).toBe(false);
  });
  test("la ñ distingue apellidos", () => {
    expect(mismoValor("nombre", "Ana Peña", "Ana Pena")).toBe(false);
  });
});
