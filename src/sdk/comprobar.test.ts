import { describe, expect, test } from "vitest";
import { type Documento, ILEGIBLE } from "#shared/caso.ts";
import { cargarCatalogo } from "./catalogo.ts";
import { comprobar } from "./comprobar.ts";
import { type Anotacion, cedula, certificado, documento, escrito, leido } from "./muestras.ts";

const catalogo = cargarCatalogo();
const VENTA = { codigo: "0125", nombre: "COMPRAVENTA" };
const HIPOTECA = { codigo: "0204", nombre: "HIPOTECA ABIERTA" };
const EMBARGO = { codigo: "0427", nombre: "EMBARGO EJECUTIVO CON ACCION PERSONAL" };
const CANCELA = { codigo: "0843", nombre: "CANCELACION POR VOLUNTAD DE LAS PARTES" };
const PERSONAS: Record<string, [string, string]> = {
  p1: ["cc-1001", "ANA UNO"],
  p2: ["cc-1002", "LUIS DOS"],
  p3: ["cc-1003", "EVA TRES"],
  b: ["nit-899999090", "BANCO MUESTRA"],
};

function valores(doc: Documento, clase = "inmueble") {
  const salida: Record<string, string | null> = {};
  for (const e of comprobar(doc, catalogo).entidades)
    if (e.clase === clase) for (const d of e.datos) if (d.calculo) salida[d.campo] = d.valor;
  return salida;
}
const estado = (anotaciones: Anotacion[], opciones = {}) =>
  valores(certificado(PERSONAS, anotaciones, opciones));

describe("lecturas", () => {
  const con = (campo: string, lecturas: (string | null)[]) => {
    const doc = cedula("cc-1", "ANA");
    doc.entidades[0]?.datos.splice(0, 9, { campo, valor: lecturas[0] ?? null, lecturas });
    return comprobar(doc, catalogo).entidades[0]?.datos[0];
  };
  test("vale la más repetida, ya normalizada", () => {
    expect(con("persona.numero", ["CC 1.001", "cc-1007", "cc-1007"])?.valor).toBe("cc-1007");
    expect(con("persona.nombre", ["Ana Pérez", "PEREZ ANA", "Ana Peres"])?.valor).toBe("Ana Pérez");
  });
  test("se descarta la que no cuadra, y si ninguna cuadra queda ilegible", () => {
    const d = con("persona.numero", ["nit-899999090-3", "nit-899999090-2"]);
    expect(d?.lecturas).toEqual([ILEGIBLE, "nit-899999090"]);
    expect(d?.valor).toBe("nit-899999090");
    expect(con("persona.numero", ["nit-899999090-3"])?.valor).toBe(ILEGIBLE);
  });
  test("«no consta» también es una lectura", () => {
    expect(con("persona.nombre", [null, null, "ANA"])?.valor).toBeNull();
  });
  test("no cambia el documento que recibe", () => {
    const doc = certificado(PERSONAS, [{ ...VENTA, a: ["p1"] }]);
    const copia = structuredClone(doc);
    comprobar(doc, catalogo);
    expect(doc).toEqual(copia);
  });
});

describe("certificado de tradición", () => {
  test("dueños, título y cargas vigentes", () => {
    const r = estado([
      { ...VENTA, a: ["p1"] },
      { ...VENTA, de: ["p1"], a: ["p2", "p3"] },
      { ...HIPOTECA, de: ["p2", "p3"], a: ["b"], valor: "50000000" },
      { ...EMBARGO, de: ["b"], a: ["p2"] },
      { codigo: "0841", nombre: "CANCELACION PROVIDENCIA JUDICIAL", cancela: [4] },
    ]);
    expect(r).toMatchObject({
      "inmueble.propietarios": "p2 | p3",
      "inmueble.titulo_adquisicion": "t2",
      "inmueble.hipotecas": "t3",
      "inmueble.embargo": "false",
      "inmueble.afectacion_vivienda": "false",
      "inmueble.otras_cargas": "",
    });
  });

  test("la hipoteca trae su acreedor y su cuantía", () => {
    const doc = certificado(PERSONAS, [
      { ...VENTA, a: ["p1"] },
      { ...HIPOTECA, a: ["b"], valor: "50000000" },
    ]);
    expect(valores(doc, "titulo")).toMatchObject({ "titulo.acreedor": "b", "titulo.cuantia": "50000000" });
  });

  test("la afectación y el patrimonio traen la escritura que hay que citar al cancelarlos", () => {
    const r = estado([
      { ...VENTA, a: ["p1"] },
      { codigo: "0304", nombre: "AFECTACION A VIVIENDA FAMILIAR", de: ["p1"] },
    ]);
    expect(r).toMatchObject({ "inmueble.titulos_afectacion": "t2", "inmueble.titulos_patrimonio": "" });
  });

  test("una hipoteca cancelada ya no figura", () => {
    const r = estado([
      { ...VENTA, a: ["p1"] },
      { ...HIPOTECA, a: ["b"] },
      { ...CANCELA, cancela: [2] },
    ]);
    expect(r["inmueble.hipotecas"]).toBe("");
  });

  test("las demás cargas se nombran", () => {
    const r = estado([
      { ...VENTA, a: ["p1"] },
      { codigo: "0412", nombre: "DEMANDA EN PROCESO DE PERTENENCIA" },
    ]);
    expect(r["inmueble.otras_cargas"]).toBe("DEMANDA EN PROCESO DE PERTENENCIA");
  });

  describe("no calcula nada si", () => {
    test.each<[string, Anotacion[], object]>([
      ["falta una anotación", [{ ...VENTA, a: ["p1"] }], { total: 2 }],
      ["un código no está en la tabla", [{ codigo: "0999", nombre: "OTRA COSA" }], {}],
      ["código y nombre no coinciden", [{ codigo: "0125", nombre: "HIPOTECA" }], {}],
      ["una cancelación no dice qué cancela", [{ ...HIPOTECA }, { ...CANCELA }], {}],
      ["cancela una anotación posterior", [{ ...CANCELA, cancela: [2] }, { ...HIPOTECA }], {}],
      [
        "cancela una cancelación",
        [{ ...HIPOTECA }, { ...CANCELA, cancela: [1] }, { ...CANCELA, cancela: [2] }],
        {},
      ],
    ])("%s", (_, anotaciones, opciones) => {
      expect(estado(anotaciones, opciones)).toEqual({});
    });
  });

  describe("no dice quién es el dueño, pero sí las cargas, si", () => {
    test.each<[string, Anotacion[]]>([
      [
        "se vendió una cuota",
        [
          { ...VENTA, a: ["p1"] },
          { codigo: "0307", nombre: "COMPRAVENTA DERECHOS DE CUOTA", de: ["p1"], a: ["p2"] },
        ],
      ],
      [
        "vendió quien no era dueño",
        [
          { ...VENTA, a: ["p1"] },
          { ...VENTA, de: ["p2"], a: ["p3"] },
        ],
      ],
      [
        "vendió solo uno de los dueños",
        [
          { ...VENTA, a: ["p1", "p2"] },
          { ...VENTA, de: ["p1"], a: ["p3"] },
        ],
      ],
      [
        "se canceló la venta",
        [
          { ...VENTA, a: ["p1"] },
          { ...VENTA, de: ["p1"], a: ["p2"] },
          { ...CANCELA, cancela: [2] },
        ],
      ],
      ["no hay ninguna adquisición", [{ ...EMBARGO }]],
    ])("%s", (_, anotaciones) => {
      const r = estado(anotaciones);
      expect(r).not.toHaveProperty("inmueble.propietarios");
      expect(r).not.toHaveProperty("inmueble.titulo_adquisicion");
      expect(r).toHaveProperty("inmueble.hipotecas", "");
    });
  });

  test("una cancelación parcial deja en duda solo esa clase de carga", () => {
    const r = estado([
      { ...VENTA, a: ["p1"] },
      { ...HIPOTECA, a: ["b"] },
      { codigo: "0855", nombre: "CANCELACION PARCIAL", cancela: [2] },
    ]);
    expect(r).not.toHaveProperty("inmueble.hipotecas");
    expect(r["inmueble.embargo"]).toBe("false");
  });

  test("respeta lo que escribió una persona", () => {
    const doc = certificado(PERSONAS, [{ ...VENTA, a: ["p1"] }]);
    doc.entidades[0]?.datos.push(escrito("inmueble.embargo", "true"));
    const datos = comprobar(doc, catalogo).entidades[0]?.datos.filter((d) => d.campo === "inmueble.embargo");
    expect(datos).toEqual([{ campo: "inmueble.embargo", valor: "true" }]);
  });

  test("solo se calcula sobre un certificado con un único inmueble", () => {
    const doc = certificado(PERSONAS, [{ ...VENTA, a: ["p1"] }]);
    doc.entidades.push({ ref: "i2", clase: "inmueble", datos: [leido("inmueble.matricula", "50C-2")] });
    expect(valores(doc)).toEqual({});
    expect(valores(documento("predial", doc.entidades.slice(0, 1)))).toEqual({});
  });
});

describe("hallazgos de la revisión de la fase 0", () => {
  const venta = [
    { ...VENTA, a: ["p1"] },
    { ...VENTA, de: ["p1"], a: ["p2"] },
  ];
  test.each([[[2]], [[]]])("una cancelación parcial de la venta (%j) deja en duda al dueño", (cancela) => {
    const r = estado([...venta, { codigo: "0855", nombre: "CANCELACION PARCIAL", cancela }]);
    expect(r).not.toHaveProperty("inmueble.propietarios");
    expect(r).not.toHaveProperty("inmueble.titulo_adquisicion");
  });
  test("dos hipotecas de la misma escritura muestran sus dos acreedores", () => {
    const doc = certificado(PERSONAS, [
      { ...VENTA, a: ["p1"] },
      { ...HIPOTECA, a: ["b"], valor: "5" },
      { ...HIPOTECA, a: ["p3"], valor: "5" },
    ]);
    const ultima = doc.entidades
      .find((e) => e.ref === "a3")
      ?.datos.find((d) => d.campo === "anotacion.titulo");
    if (ultima) Object.assign(ultima, { valor: "t2", lecturas: ["t2"] });
    const titulo = comprobar(doc, catalogo).entidades.find((e) => e.ref === "t2");
    const de = (campo: string) => titulo?.datos.filter((d) => d.campo === campo).map((d) => d.valor);
    expect(de("titulo.acreedor")).toEqual(["b", "p3"]);
    expect(de("titulo.cuantia")).toEqual(["5"]);
  });
  test("un dato repetido en una anotación impide calcular", () => {
    const doc = certificado(PERSONAS, [{ ...VENTA, a: ["p1"] }]);
    doc.entidades.find((e) => e.ref === "a1")?.datos.push(leido("anotacion.a", "p2"));
    expect(valores(doc)).toEqual({});
  });
  test("«VALOR ACTO: $0» es un acto sin cuantía", () => {
    const doc = certificado(PERSONAS, [
      { ...VENTA, a: ["p1"], valor: "$0" },
      { ...HIPOTECA, a: ["b"], valor: "$ 0.00" },
    ]);
    expect(valores(doc)["inmueble.propietarios"]).toBe("p1");
    expect(valores(doc, "titulo")["titulo.cuantia"]).toBeNull();
  });
  test("en una anotación, «no consta» y «ninguno» son la misma lectura", () => {
    const doc = certificado(PERSONAS, [{ ...VENTA, a: ["p1"] }]);
    const cancela = doc.entidades
      .find((e) => e.ref === "a1")
      ?.datos.find((d) => d.campo === "anotacion.cancela");
    if (cancela) cancela.lecturas = [null, null, null, "", ""];
    const d = comprobar(doc, catalogo)
      .entidades.find((e) => e.ref === "a1")
      ?.datos.find((x) => x.campo === "anotacion.cancela");
    expect(d?.lecturas).toEqual(["", "", "", "", ""]);
  });
  test("la hipoteca trae a quien la constituyó, y la propiedad horizontal su reglamento", () => {
    const doc = certificado(PERSONAS, [
      { ...VENTA, a: ["p1"] },
      { codigo: "0317", nombre: "CONSTITUCION REGLAMENTO DE PROPIEDAD HORIZONTAL", de: ["p1"] },
      { ...HIPOTECA, de: ["p1"], a: ["b"] },
    ]);
    expect(valores(doc)["inmueble.reglamento"]).toBe("t2");
    expect(valores(doc, "titulo")["titulo.deudor"]).toBe("p1");
  });
  test("una reserva de dominio deja en duda al dueño y además es una carga", () => {
    const r = estado([
      ...venta,
      { codigo: "0328", nombre: "PACTO DE RESERVA DE DOMINIO", de: ["p2"], a: ["p1"] },
    ]);
    expect(r).not.toHaveProperty("inmueble.propietarios");
    expect(r["inmueble.otras_cargas"]).toBe("PACTO DE RESERVA DE DOMINIO");
  });
  test("un usufructo que luego se transfiere queda en duda; el dueño, no", () => {
    const constituido = { codigo: "0314", nombre: "CONSTITUCION DE USUFRUCTO", de: ["p1"], a: ["p2"] };
    expect(estado([{ ...VENTA, a: ["p1"] }, constituido])["inmueble.usufructo"]).toBe("true");
    const r = estado([
      { ...VENTA, a: ["p1"] },
      constituido,
      { codigo: "0310", nombre: "COMPRAVENTA USUFRUCTO", de: ["p2"], a: ["p1"] },
    ]);
    expect(r).not.toHaveProperty("inmueble.usufructo");
    expect(r["inmueble.propietarios"]).toBe("p1");
  });
});
