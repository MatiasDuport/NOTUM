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
  test("si el caso no trae el valor lo dice, en vez de cobrar sin cuantía callado", () => {
    const [l] = pagar(armarCaso({ actos: ["capitulaciones"] }, catalogo)).lineas;
    expect(l).toMatchObject({ valor: 90_600, nota: expect.stringContaining("Valor total de los bienes") });
  });
  test("una reforma sin aumento de capital es sin cuantía", () => {
    const t = pagar(
      armarCaso(
        { actos: ["reforma-sociedad"], datos: { negocio: { capital_reforma: "No cambia" } } },
        catalogo,
      ),
    );
    expect(t.lineas[0]).toMatchObject({ valor: 90_600, norma: "art. 16" });
  });
});

describe("cancelar hipotecas", () => {
  const cancelar = (...titulos: Record<string, string>[]) => {
    const suyos = titulos.map((t, i) => [`titulo:81${i}-2012-05-04`, t] as const);
    return pagar(
      armarCaso(
        {
          actos: ["cancelacion-hipoteca"],
          datos: Object.fromEntries(suyos),
          papeles: { "cancelacion-hipoteca": { hipoteca: suyos.map(([t]) => t) } },
        },
        catalogo,
      ),
    );
  };
  const COMERCIAL = { credito_vivienda: "false", cuantia: "1259300" };
  const VIVIENDA = { credito_vivienda: "true", cuantia: "90000000" };
  test("de vivienda: sin cuantía", () => {
    expect(cancelar(VIVIENDA).lineas[0]).toMatchObject({ valor: 90_600, norma: "art. 36, lit. d" });
  });
  test("de otra clase: sobre la cuantía", () => {
    expect(cancelar(COMERCIAL).lineas[0]?.valor).toBe(33_900);
  });
  test("varias: cada una se cobra completa", () => {
    expect(cancelar(COMERCIAL, COMERCIAL).lineas[0]).toMatchObject({ valor: 67_800, base: 2_518_600 });
    expect(cancelar(COMERCIAL, VIVIENDA).lineas[0]).toMatchObject({ valor: 124_500, base: 1_259_300 });
  });
  test("abierta: pide con qué monto se constituyó esa, aunque otra traiga su cuantía", () => {
    const abierta = { credito_vivienda: "false" };
    const falta = { entidad: "titulo:811-2012-05-04", campo: "titulo.hipoteca_liquidada" };
    expect(cancelar(COMERCIAL, abierta)).toMatchObject({ total: null, faltan: [falta] });
    const t = cancelar(COMERCIAL, { ...abierta, hipoteca_liquidada: "1259300" });
    expect(t).toMatchObject({ lineas: [{ valor: 67_800 }], faltan: [] });
  });
});

describe("la base y la regla dependen del caso", () => {
  const con = (acto: string, negocio: Record<string, string>, avaluo?: string) =>
    pagar(
      armarCaso(
        {
          actos: [acto],
          datos: { negocio, ...(avaluo ? { "inmueble:300-1": { predial_avaluo: avaluo } } : {}) },
          ...(avaluo ? { papeles: { [acto]: { inmueble: ["inmueble:300-1"] } } } : {}),
        },
        catalogo,
      ),
    );
  test.each([
    [
      "sucesión judicial",
      "protocolizacion",
      { protocoliza_clase: "Proceso judicial de sucesión" },
      "protocoliza_valor",
    ],
    [
      "sociedad conyugal con bienes",
      "liquidacion-conyugal",
      { sociedad_sin_bienes: "false" },
      "sociedad_valor",
    ],
    ["reforma que aumenta el capital", "reforma-sociedad", { capital_reforma: "Aumenta" }, "aumento_capital"],
  ])("%s sin su valor: lo pide y no da un total", (_, acto, negocio, campo) => {
    const falta = { entidad: "negocio", campo: `negocio.${campo}` };
    expect(con(acto, negocio)).toMatchObject({ total: null, faltan: [falta] });
  });
  test("sociedad conyugal sin bienes: sin cuantía", () => {
    expect(con("liquidacion-conyugal", { sociedad_sin_bienes: "true" }).lineas[0]?.valor).toBe(90_600);
  });
  test("el testamento cerrado ya abierto es sin cuantía aunque tenga un valor", () => {
    const negocio = {
      protocoliza_clase: "Testamento cerrado ya abierto y publicado",
      protocoliza_valor: "500000000",
    };
    expect(con("protocolizacion", negocio).lineas[0]).toMatchObject({ valor: 90_600, norma: "art. 13" });
  });
  test.each(["fiducia-mercantil", "restitucion-fiducia"])(
    "%s en garantía: sobre lo que garantiza",
    (acto) => {
      const negocio = {
        valor_acto: "400000000",
        fiducia_clase: "En garantía de obligaciones",
        fiducia_garantizado: "100000000",
      };
      expect(con(acto, negocio, "400000000").lineas[0]).toMatchObject({ valor: 330_122, norma: "art. 20" });
    },
  );
  test("la opción de compra de un leasing en escritura se cobra sobre el saldo; si no, vale el avalúo", () => {
    const negocio = { precio: "30000000" };
    const de = (leasing_escritura: string) =>
      con("transferencia-leasing", { ...negocio, leasing_escritura }, "400000000").lineas[0];
    expect(de("true")).toMatchObject({ base: 30_000_000, norma: "art. 22" });
    expect(de("false")).toMatchObject({ base: 400_000_000, norma: "art. 23" });
  });
  test("dividir una comunidad: si el avalúo es mayor, vale el avalúo", () => {
    const [l] = con("division-comunidad", { valor_acto: "100000000" }, "400000000").lineas;
    expect(l?.base).toBe(400_000_000);
  });
  test("sin saber qué inmueble es no da un total", () => {
    expect(con("compraventa", { precio: "100000000", interes_social: "false" }).total).toBeNull();
  });
  test("la constancia de vivienda familiar no se cobra en una escritura exenta", () => {
    const negocio = { vivienda_familiar: "Queda afectado" };
    for (const acto of ["subsidio-especie", "transferencia-tierras"])
      expect(con(acto, negocio).total).toBe(19_300);
  });
  test("en una permuta, cada parte que afecta su vivienda causa una constancia", () => {
    const negocio = { vivienda_primera: "Queda afectado", vivienda_segunda: "Queda afectado" };
    expect(con("permuta", negocio).lineas.filter((l) => l.valor === 10_300)).toHaveLength(2);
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
