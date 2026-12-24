import { describe, expect, test } from "vitest";
import type { Caso } from "#shared/caso.ts";
import { armarCaso, automatico, type Definicion, NOTARIA } from "../../evals/casos.ts";
import { cobrar, liquidar } from "./liquidar.ts";
import { responder } from "./responder.ts";

const catalogo = automatico();
const armar = (d: Partial<Definicion> = {}) =>
  armarCaso({ actos: ["compraventa"], expediente: 36, ...d }, catalogo);
const pagar = (c: Caso, hoy = NOTARIA.hoy) => liquidar(c, catalogo, { ...NOTARIA, ...(hoy ? { hoy } : {}) });
const poner = (c: Caso, entidad: string, datos: Record<string, string>) =>
  Object.entries(datos).reduce((x, [campo, v]) => responder(x, catalogo, { entidad, campo }, [v]), c);
const VENTA = { "negocio.precio": "200000000", "negocio.interes_social": "false" };
const INMUEBLE = "inmueble:300-3174379";
const venta = (d: Partial<Definicion> = {}, datos = {}) =>
  poner(poner(armar(d), "negocio", { ...VENTA, ...datos }), INMUEBLE, {
    "inmueble.predial_avaluo": "150000000",
  });

// Los límites de cada tramo, a mano con la Resolución RES-2026-000964-6.
test.each([
  ["cuantia", 259_300, 30_900],
  ["cuantia", 1_259_300, 33_900],
  ["cuantia", 200_000_000, 630_122],
  ["herencia", 19_277_909, 90_600],
  ["herencia", 119_277_909, 440_600],
] as const)("%s de %i → %i", (tramo, base, valor) => {
  expect(cobrar(catalogo.tarifas.tramos[tramo], base)).toBe(valor);
});

describe("una compraventa", () => {
  test("suma derechos, IVA y recaudo, y dice la norma", () => {
    const t = pagar(venta());
    expect(t.lineas).toEqual([
      expect.objectContaining({ acto: "compraventa", base: 200_000_000, valor: 630_122 }),
    ]);
    expect(t.lineas[0]?.norma).toContain("art. 51");
    expect(t).toMatchObject({ iva: 119_723, recaudo: 43_700, total: 793_545, faltan: [], vencida: false });
  });
  test("si el avalúo catastral es mayor, la base es el avalúo", () => {
    const c = poner(venta(), INMUEBLE, { "inmueble.predial_avaluo": "400000000" });
    expect(pagar(c)).toMatchObject({ lineas: [{ base: 400_000_000, valor: 1_230_122 }], recaudo: 52_700 });
  });
  test("la de interés social paga la mitad", () => {
    const t = pagar(venta({}, { "negocio.interes_social": "true" }));
    expect(t.lineas[0]).toMatchObject({ valor: 315_061, norma: "art. 31" });
  });
  test("la afectación a vivienda familiar agrega su constancia", () => {
    const t = pagar(venta({}, { "negocio.vivienda_familiar": "Queda afectado" }));
    expect(t.lineas[1]).toMatchObject({ valor: 10_300, norma: "art. 8" });
  });
  test("sin el avalúo no da un total: lo pide", () => {
    const t = pagar(poner(armar({ sin: ["predial"] }), "negocio", VENTA));
    expect(t.total).toBeNull();
    expect(t.lineas[0]?.valor).toBeNull();
    expect(t.faltan).toEqual([{ entidad: INMUEBLE, campo: "inmueble.predial_avaluo" }]);
  });
  test("al cambiar de año avisa que los valores pueden ser otros", () => {
    expect(pagar(venta(), "2027-01-02").vencida).toBe(true);
  });
});

test("cada acto se cobra completo, y el recaudo va una vez sobre la suma", () => {
  const t = pagar(
    venta(
      { actos: ["compraventa", "hipoteca-abierta"] },
      {
        "negocio.credito_valor": "140000000",
        "negocio.hipoteca_destino": "Comprar otra vivienda, con una entidad financiera",
      },
    ),
  );
  // 30.900 + 3 x 1.000 de 139.740.700, al 70 %.
  expect(t.lineas.map((l) => l.valor)).toEqual([630_122, 315_085]);
  expect(t.recaudo).toBe(52_700);
});

test("la garantía a favor de quien vende no se cobra aparte", () => {
  const t = pagar(
    venta(
      { actos: ["compraventa", "hipoteca-abierta"] },
      {
        "negocio.credito_valor": "140000000",
        "negocio.hipoteca_destino": "El saldo del precio, que financia quien vende en esta escritura",
      },
    ),
  );
  expect(t.lineas[1]).toMatchObject({ valor: 0, cobro: "incluido" });
  expect(t.recaudo).toBe(43_700);
});

describe("los demás actos", () => {
  const solo = (acto: string, negocio: Record<string, string> = {}) =>
    pagar(armarCaso({ actos: [acto], datos: { negocio } }, catalogo));
  test("sin cuantía", () => {
    expect(solo("poder-general")).toMatchObject({ total: 127_114, recaudo: 19_300, iva: 17_214 });
  });
  test("exento: solo el recaudo", () => {
    expect(solo("reconocimiento-hijo")).toMatchObject({
      lineas: [{ valor: 0, cobro: "exento" }],
      iva: 0,
      total: 19_300,
    });
  });
  test("la herencia lleva su tarifa y el acta de admisión", () => {
    const t = solo("sucesion", { sucesion_valor: "119277909" });
    expect(t.lineas.map((l) => l.valor)).toEqual([440_600, 19_900]);
    expect(t.recaudo).toBe(43_700);
  });
  test("la protocolización depende de qué se protocoliza", () => {
    expect(solo("protocolizacion", { protocoliza_clase: "Matrimonio religioso" }).lineas[0]?.valor).toBe(0);
    expect(solo("protocolizacion", { protocoliza_clase: "Otros documentos" }).lineas[0]?.valor).toBe(90_600);
    expect(solo("protocolizacion").faltan).toEqual([
      { entidad: "negocio", campo: "negocio.protocoliza_clase" },
    ]);
  });
  test("la vivienda gratuita y su patrimonio de familia están exentos", () => {
    const t = pagar(armarCaso({ actos: ["subsidio-especie", "patrimonio-familia"] }, catalogo));
    expect(t.lineas.map((l) => l.cobro)).toEqual(["exento", "exento"]);
  });
  test("una reforma sin aumento de capital es sin cuantía", () => {
    expect(solo("reforma-sociedad").lineas[0]).toMatchObject({ valor: 90_600, norma: "art. 16" });
  });
});

describe("cancelar una hipoteca", () => {
  const TITULO = "titulo:812-2012-05-04";
  const cancelar = (titulo: Record<string, string>, negocio: Record<string, string> = {}) => {
    const c = armarCaso(
      {
        actos: ["cancelacion-hipoteca"],
        datos: { [TITULO]: titulo, ...(Object.keys(negocio).length ? { negocio } : {}) },
        papeles: { "cancelacion-hipoteca": { hipoteca: [TITULO] } },
      },
      catalogo,
    );
    return pagar(c);
  };
  test("de vivienda: sin cuantía", () => {
    const t = cancelar({ credito_vivienda: "true", cuantia: "90000000" });
    expect(t.lineas[0]).toMatchObject({ valor: 90_600, norma: "art. 36, lit. d" });
  });
  test("de otra clase: sobre la cuantía", () => {
    expect(cancelar({ credito_vivienda: "false", cuantia: "1259300" }).lineas[0]?.valor).toBe(33_900);
  });
  test("abierta: pide con qué monto se constituyó y cobra sobre él", () => {
    expect(cancelar({ credito_vivienda: "false" }).faltan).toEqual([
      { entidad: "negocio", campo: "negocio.hipoteca_liquidada" },
    ]);
    const t = cancelar({ credito_vivienda: "false" }, { hipoteca_liquidada: "1259300" });
    expect(t).toMatchObject({ lineas: [{ valor: 33_900 }], faltan: [] });
  });
});

test("los 156 trámites se pueden liquidar: dan un valor o dicen qué falta", () => {
  for (const acto of Object.keys(catalogo.actos)) {
    const t = pagar(armarCaso({ actos: [acto] }, catalogo));
    expect(t.lineas.length, acto).toBeGreaterThan(0);
    for (const l of t.lineas) expect(l.norma, acto).toBeTruthy();
    if (t.total === null)
      expect(
        t.lineas.some((l) => l.valor === null),
        acto,
      ).toBe(true);
  }
});
