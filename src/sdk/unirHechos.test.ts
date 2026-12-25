import { describe, expect, test } from "vitest";
import { type Caso, Documento, type Hecho } from "#shared/caso.ts";
import { cargarCatalogo } from "./catalogo.ts";
import { caso, cedula, certificado, documento, entidad, escrito, leido } from "./muestras.ts";
import { unirHechos } from "./unirHechos.ts";

const catalogo = cargarCatalogo();
const VENTA = { codigo: "0125", nombre: "COMPRAVENTA" };
const PERSONAS: Record<string, [string, string]> = {
  p1: ["cc-1001", "ANA UNO"],
  p2: ["cc-1002", "LUIS DOS"],
};
const unir = (documentos: Record<string, Documento>, resto: Partial<Caso> = {}) => {
  const hechos = unirHechos(caso(documentos, resto), catalogo);
  return (entidad: string, campo: string): Hecho | undefined =>
    hechos.find((h) => h.entidad === entidad && h.campo === campo);
};
const promesa = (negocio: Record<string, string | null>, personas = PERSONAS, veces = 1, fecha?: string) =>
  documento(
    "promesa-compraventa",
    [
      ...Object.entries(personas).map(([ref, [numero, nombre]]) =>
        entidad("persona", ref, { numero, nombre }, veces),
      ),
      entidad("negocio", "n", negocio, veces),
    ],
    fecha,
  );

describe("respaldo", () => {
  test("una sola lectura no vale", () => {
    expect(unir({ "a/1": cedula("cc-1001", "ANA UNO") })("persona:cc-1001", "persona.nombre")).toMatchObject({
      valores: ["ANA UNO"],
      respaldo: null,
      enConflicto: false,
    });
  });
  test("cuatro lecturas iguales valen; tres, no", () => {
    expect(
      unir({ "a/1": cedula("cc-1001", "ANA UNO", 4) })("persona:cc-1001", "persona.nombre")?.respaldo,
    ).toBe("relectura");
    expect(
      unir({ "a/1": cedula("cc-1001", "ANA UNO", 3) })("persona:cc-1001", "persona.nombre")?.respaldo,
    ).toBeNull();
  });
  test("dos documentos de distinto tipo se cruzan", () => {
    const h = unir({ "a/1": cedula("cc-1001", "Ana Uno"), "b/1": promesa({}) });
    expect(h("persona:cc-1001", "persona.nombre")).toMatchObject({
      respaldo: "cruce",
      documentos: ["a/1", "b/1"],
    });
    expect(h("persona:cc-1001", "persona.numero")?.respaldo).toBe("cruce");
  });
  test("un código catastral leído igual en dos imágenes no basta: el mismo error se repite", () => {
    const con = (texto: boolean, veces = 1) => {
      const doc = (tipo: string, n = 1) =>
        documento(tipo, [
          entidad("inmueble", "i1", { matricula: "50C-1", codigo_catastral: "9".repeat(30) }, n),
        ]);
      const predial = { ...doc("predial"), paginas: [{ n: 1, texto }] };
      const h = unir({ "a/1": doc("certificado-tradicion", veces), "b/1": predial });
      return h("inmueble:50C-1", "inmueble.codigo_catastral")?.respaldo;
    };
    expect(con(false)).toBeNull();
    expect(con(true)).toBe("cruce");
    expect(con(false, 4)).toBe("relectura");
  });
  test("dos del mismo tipo o del mismo archivo, con una lectura, no", () => {
    expect(
      unir({ "a/1": cedula("cc-1001", "ANA UNO"), "b/1": cedula("cc-1001", "ANA UNO") })(
        "persona:cc-1001",
        "persona.nombre",
      )?.respaldo,
    ).toBeNull();
    expect(
      unir({ "a/1": cedula("cc-1001", "ANA UNO"), "a/2": promesa({}) })("persona:cc-1001", "persona.nombre")
        ?.respaldo,
    ).toBeNull();
    expect(
      unir({ "a/1": cedula("cc-1001", "ANA UNO", 2), "a/2": promesa({}, PERSONAS, 2) })(
        "persona:cc-1001",
        "persona.nombre",
      )?.respaldo,
    ).toBe("cruce");
  });
  test("el titular de un comprobante lo respalda la persona ya respaldada con ese nombre o número", () => {
    const predial = (predial_titular: string, predial_identificacion: string) =>
      documento("predial", [
        entidad("inmueble", "i1", { matricula: "50C-1", predial_titular, predial_identificacion }),
      ]);
    const de = (p: Documento, veces = 5) => {
      const h = unir({ "a/1": cedula("cc-1001", "ANA UNO", veces), "b/1": p });
      return ["predial_titular", "predial_identificacion"].map(
        (c) => h("inmueble:50C-1", `inmueble.${c}`)?.respaldo,
      );
    };
    expect(de(predial("Uno Ana", "cc-1001"))).toEqual(["calculo", "calculo"]);
    expect(de(predial("ANA OTRA", "cc-1007"))).toEqual([null, null]);
    expect(de(predial("ANA UNO", "cc-1001"), 1)).toEqual([null, null]);
  });
  test("un dígito tapado en el certificado no estorba si otro documento lo trae firme y cabe", () => {
    const catastral = (tipo: string, lecturas: string[]) => {
      const i = entidad("inmueble", "i1", { matricula: "50C-1" }, 5);
      i.datos.push({ campo: "inmueble.codigo_catastral", valor: lecturas[0] ?? null, lecturas });
      return documento(tipo, [i]);
    };
    const bien = "1".repeat(30);
    const con = (certificado: string[]) =>
      unir({
        "a/1": catastral("certificado-tradicion", certificado),
        "b/1": catastral("predial", Array(5).fill(bien)),
        "c/1": catastral("paz-y-salvo-municipal", Array(5).fill(bien)),
      })("inmueble:50C-1", "inmueble.codigo_catastral")?.respaldo;
    const tapado = `${"1".repeat(12)}?${"1".repeat(17)}`;
    expect(con([tapado, tapado, tapado, "?"])).toBe("relectura");
    expect(con([tapado, "?", "?", "?"])).toBeNull();
    expect(con(Array(4).fill(`${"2".repeat(12)}?${"1".repeat(17)}`))).toBeNull();
  });
  test("si dos documentos coinciden y la foto del que manda difiere en una o dos cifras, se pregunta", () => {
    const con = (de: Record<string, string>, texto = false) => {
      const docs = Object.entries(de).map(([tipo, valor], n): [string, Documento] => {
        const i = entidad("inmueble", "i1", { matricula: "50C-1", codigo_catastral: valor }, 5);
        return [
          `${n}/1`,
          { titulo: "PAZ Y SALVO MUNICIPAL", ...documento(tipo, [i]), paginas: [{ n: 1, texto }] },
        ];
      });
      return unir(Object.fromEntries(docs))("inmueble:50C-1", "inmueble.codigo_catastral");
    };
    const [bien, mal, ajeno] = ["1".repeat(30), `${"1".repeat(29)}7`, "2".repeat(30)];
    const tres = (certificado: string) => ({
      "certificado-tradicion": certificado,
      predial: bien,
      "paz-y-salvo-municipal": bien,
    });
    expect(con(tres(mal))).toMatchObject({ enConflicto: true, valores: [bien, mal] });
    // Uno solo pudo leerse mal; con otro código, o en un PDF con texto, vale el certificado.
    expect(con({ "certificado-tradicion": mal, predial: bien })).toMatchObject({
      valores: [mal],
      enConflicto: false,
    });
    expect(con(tres(ajeno))).toMatchObject({ valores: [ajeno], enConflicto: false });
    expect(con(tres(mal), true)).toMatchObject({ valores: [mal], enConflicto: false });
  });
  test("un código catastral puesto donde iba la matrícula no crea otro inmueble", () => {
    const de = (tipo: string, matricula: string) =>
      documento(tipo, [entidad("inmueble", "i1", { matricula, direccion: "CL 1 # 2 - 3 AP 4" }, 5)]);
    const h = unirHechos(
      caso({ "a/1": de("certificado-tradicion", "50C-1"), "b/1": de("predial", "1".repeat(30)) }),
      catalogo,
    );
    expect(new Set(h.map((x) => x.entidad).filter((e) => e.startsWith("inmueble")))).toEqual(
      new Set(["inmueble:50C-1"]),
    );
    expect(h.find((x) => x.campo === "inmueble.matricula")?.respaldo).toBe("relectura");
  });
  test("a quien unas lecturas ponen a vender y otras a comprar lo aclara el certificado", () => {
    const venden = (dueno: string, venta = ["p1", "p1 | p2", "p1", "p1 | p2"]) => {
      const p = promesa({}, { ...PERSONAS, p3: ["cc-1003", "EVA TRES"] }, 5);
      p.entidades
        .find((e) => e.clase === "negocio")
        ?.datos.push(
          { campo: "negocio.vendedores", valor: venta[0] ?? null, lecturas: venta },
          { campo: "negocio.compradores", valor: "p3", lecturas: ["p2 | p3", "p3", "p2 | p3", "p3"] },
        );
      const c = certificado(
        {
          p9: ["cc-1009", "INES NUEVE"],
          [dueno]: dueno === "p1" ? ["cc-1001", "ANA UNO"] : ["cc-1002", "LUIS DOS"],
        },
        [{ ...VENTA, de: ["p9"], a: [dueno] }],
        { matricula: "50C-1" },
      );
      const h = unir({ "a/1": c, "b/1": p });
      return { compran: h("negocio", "negocio.compradores"), venden: h("negocio", "negocio.vendedores") };
    };
    expect(venden("p1", ["p1 | p2", "p1", "p1 | p2", "p1 | p2"]).venden).toMatchObject({
      valores: ["persona:cc-1001"],
      respaldo: "calculo",
    });
    // Si que venden los dos se lee firme, la promesa se contradice de verdad.
    expect(venden("p1", Array(5).fill("p1 | p2")).compran?.respaldo).toBeNull();
    expect(venden("p1").compran).toMatchObject({
      valores: ["persona:cc-1002", "persona:cc-1003"],
      respaldo: "calculo",
    });
    expect(venden("p2").compran?.respaldo).toBeNull();
  });
  test("un número que coincide con otro nombre no respalda a nadie", () => {
    const h = unir({ "a/1": cedula("cc-1001", "ROSA SEIS"), "b/1": promesa({}) });
    expect(h("persona:cc-1001", "persona.numero")?.respaldo).toBeNull();
    expect(h("persona:cc-1001", "persona.nombre")).toMatchObject({ valores: ["ROSA SEIS"], respaldo: null });
  });
  test("con un empate entre lecturas no hay cruce", () => {
    const dudosa = cedula("cc-1001", "ANA UNO");
    dudosa.entidades[0]?.datos.splice(1, 1, {
      campo: "persona.nombre",
      valor: "ANA UNO",
      lecturas: ["ANA UNO", "ANA UNA"],
    });
    expect(
      unir({ "a/1": dudosa, "b/1": promesa({}) })("persona:cc-1001", "persona.nombre")?.respaldo,
    ).toBeNull();
  });
  test("si el tipo del documento no tiene respaldo, sus datos tampoco", () => {
    const sinTitulo = { ...cedula("cc-1001", "ANA UNO", 5), titulo: "RECIBO" };
    const h = unir({ "a/1": sinTitulo });
    expect(h("documento:a/1", "documento.tipo")).toMatchObject({ valores: ["identidad"], respaldo: null });
    expect(h("persona:cc-1001", "persona.nombre")?.respaldo).toBeNull();
    const confirmado = unir(
      { "a/1": sinTitulo },
      { correcciones: { "a/1": { tipo: "identidad", entidades: [] } } },
    );
    expect(confirmado("documento:a/1", "documento.tipo")?.respaldo).toBe("persona");
    expect(confirmado("persona:cc-1001", "persona.nombre")?.respaldo).toBe("relectura");
  });
  test("«no consta» necesita respaldo en cada documento que lo dice", () => {
    expect(unir({ "b/1": promesa({ precio: null }) })("negocio", "negocio.precio")).toMatchObject({
      valores: [],
      respaldo: null,
    });
    expect(
      unir({ "b/1": promesa({ precio: null }, PERSONAS, 5) })("negocio", "negocio.precio"),
    ).toMatchObject({
      valores: [],
      respaldo: "relectura",
    });
  });
  test("lo que no aplica a una empresa no consta, aunque nadie lo haya leído bien", () => {
    const doc = promesa({}, { p1: ["nit-899999090", "BANCO UNO"], p2: ["cc-1002", "LUIS DOS"] }, 7);
    for (const e of doc.entidades.slice(0, 2)) e.datos.push(leido("persona.sociedad_conyugal", "?", 1));
    const ver = unir({ "b/1": doc });
    expect(ver("persona:nit-899999090", "persona.sociedad_conyugal")?.respaldo).toBe("calculo");
    expect(ver("persona:cc-1002", "persona.sociedad_conyugal")?.respaldo).toBeNull();
  });
  test("un «no consta» no se impone si alguna lectura vio un valor", () => {
    const doc = promesa({ precio: null }, PERSONAS, 7);
    const precio = doc.entidades.flatMap((e) => e.datos).find((d) => d.campo === "negocio.precio");
    if (precio?.lecturas) precio.lecturas[0] = "85000000";
    expect(unir({ "b/1": doc })("negocio", "negocio.precio")?.respaldo).toBeNull();
  });
  test("lo calculado vale solo si todas las anotaciones tienen respaldo", () => {
    const anotaciones = [{ ...VENTA, a: ["p1"] }];
    const bien = unir({ "c/1": certificado(PERSONAS, anotaciones) })(
      "inmueble:50C-100",
      "inmueble.propietarios",
    );
    expect(bien).toMatchObject({ valores: ["persona:cc-1001"], respaldo: "calculo" });
    const cert = certificado(PERSONAS, anotaciones);
    const codigo = cert.entidades
      .find((e) => e.clase === "anotacion")
      ?.datos.find((d) => d.campo === "anotacion.codigo");
    codigo?.lecturas?.splice(3);
    expect(unir({ "c/1": cert })("inmueble:50C-100", "inmueble.propietarios")?.respaldo).toBeNull();
  });
  test("la cédula dice que es natural y mayor; el NIT, que es jurídica", () => {
    const h = unir({ "a/1": cedula("cc-1001", "ANA UNO", 5), "b/1": cedula("ce-55", "JOHN DOE", 5) });
    expect(h("persona:cc-1001", "persona.mayor_edad")).toMatchObject({
      valores: ["true"],
      respaldo: "calculo",
    });
    expect(h("persona:cc-1001", "persona.tipo")?.valores).toEqual(["natural"]);
    expect(h("persona:ce-55", "persona.mayor_edad")).toBeUndefined();
  });
});

describe("identidad", () => {
  test("quien llega sin número se une a la única persona con ese nombre", () => {
    const h = unir({
      "a/1": cedula("cc-1001", "Ana Uno", 5),
      "b/1": documento("promesa-compraventa", [
        entidad("persona", "x", { nombre: "UNO ANA", numero: null }),
        entidad("negocio", "n", { vendedores: "x" }, 5),
      ]),
    });
    expect(h("negocio", "negocio.vendedores")?.valores).toEqual(["persona:cc-1001"]);
  });
  test("si hay dos con ese nombre, no elige", () => {
    const h = unir({
      "a/1": cedula("cc-1001", "ANA UNO", 5),
      "a/2": cedula("cc-1009", "ANA UNO", 5),
      "b/1": documento("promesa-compraventa", [
        entidad("persona", "x", { nombre: "ANA UNO", numero: null }),
        entidad("negocio", "n", { vendedores: "x" }, 5),
      ]),
    });
    expect(h("negocio", "negocio.vendedores")?.valores).toEqual(["persona:?b/1/x"]);
    expect(h("persona:?b/1/x", "persona.numero")).toMatchObject({ valores: [], respaldo: null });
  });
  test("un «apto 502» se une al inmueble con esa unidad, no al 50", () => {
    const con = (direccion: string) =>
      unir({
        "c/1": certificado(PERSONAS, [{ ...VENTA, a: ["p1"] }]),
        "b/1": documento("promesa-compraventa", [
          entidad("inmueble", "x", { direccion, matricula: null }),
          entidad("negocio", "n", { inmuebles: "x" }, 5),
        ]),
      })("negocio", "negocio.inmuebles")?.valores;
    expect(con("Apartamento 502")).toEqual(["inmueble:50C-100"]);
    expect(con("Apartamento 50")).toEqual(["inmueble:?b/1/x"]);
  });
  test("«otro» documento no aporta nada; un campo ajeno al tipo, tampoco", () => {
    const h = unir({
      "a/1": { ...cedula("cc-1001", "ANA UNO", 5), tipo: "otro" },
      "c/1": documento("predial", [entidad("negocio", "n", { precio: "5000000" }, 5)]),
    });
    expect(h("persona:cc-1001", "persona.nombre")).toBeUndefined();
    expect(h("negocio", "negocio.precio")).toBeUndefined();
  });
});

describe("un número mal leído que es el de otra persona", () => {
  const ajena = cedula("cc-1002", "ANA UNO", 5);
  ajena.entidades[0]?.datos.splice(0, 1, leido("persona.numero", "cc-1002", 3));
  test("deja sin respaldo a la persona que recibe los datos", () => {
    const h = unir({ "a/1": ajena, "b/1": cedula("cc-1002", "LUIS DOS", 5) });
    expect(h("persona:cc-1002", "persona.numero")?.respaldo).toBeNull();
  });
  test("también si ese documento solo trae el nombre", () => {
    const sinNumero = documento("promesa-compraventa", [
      entidad("persona", "x", { nombre: "LUIS DOS" }, 3),
      entidad("negocio", "n", { vendedores: "x" }, 5),
    ]);
    const h = unir({ "a/1": promesa({}, { p2: ["cc-1002", "LUIS DOS"] }, 5), "a/2": sinNumero });
    expect(h("persona:cc-1002", "persona.numero")?.respaldo).toBeNull();
  });
});

test("un número ilegible no es lo mismo que no traer número: puede ser un homónimo", () => {
  const h = unir({
    "a/1": cedula("cc-1001", "ANA UNO", 5),
    "b/1": documento("promesa-compraventa", [
      entidad("persona", "x", { nombre: "ANA UNO", numero: "cc-10?9" }, 5),
      entidad("negocio", "n", { vendedores: "x" }, 5),
    ]),
  });
  expect(h("persona:cc-1001", "persona.numero")?.respaldo).toBeNull();
});

test("lo que un documento calla de un tercero que solo menciona no pone en duda lo que otro dice de él", () => {
  const con = (parte: boolean, numero: Record<string, null> = { numero: null }) =>
    unir({
      "a/1": documento("existencia-representacion", [
        entidad("persona", "e", { numero: "nit-899999090", nombre: "BANCO UNO", domicilio: "CALI" }, 5),
      ]),
      "b/1": documento("promesa-compraventa", [
        entidad("persona", "x", { nombre: "BANCO UNO", ...numero, apoderado: null, domicilio: "?" }, 1),
        // Una promesa no dice qué banco presta: que lo nombre ahí no lo vuelve parte.
        entidad("negocio", "n", parte ? { vendedores: "x" } : { credito_banco: "x" }, 5),
      ]),
    });
  expect(con(false)("persona:nit-899999090", "persona.apoderado")).toBeUndefined();
  expect(con(false)("persona:nit-899999090", "persona.domicilio")?.respaldo).toBe("relectura");
  expect(con(false, {})("persona:nit-899999090", "persona.domicilio")?.respaldo).toBe("relectura");
  expect(con(true)("persona:nit-899999090", "persona.apoderado")).toBeDefined();
});

test("un número con un solo dígito tapado, y el mismo nombre, es el que los demás leen entero", () => {
  const con = (numero: string, veces = 5, cedulas = 5) =>
    unir({
      "a/1": cedula("CC 1.234.567", "ANA UNO", cedulas),
      "b/1": documento("promesa-compraventa", [
        entidad("persona", "x", { nombre: "ANA UNO", numero }, veces),
        entidad("negocio", "n", { vendedores: "x" }, 5),
      ]),
    })("persona:cc-1234567", "persona.numero")?.respaldo;
  expect(con("CC ?.234.567")).toBe("relectura");
  // Dos tapados, otro dígito distinto, pocas lecturas, o un número entero que tampoco es firme.
  expect([con("CC ?.23?.567"), con("CC ?.234.568"), con("CC ?.234.567", 3)]).toEqual([null, null, null]);
  expect(con("CC ?.234.567", 5, 1)).toBeNull();
});

test("un certificado más nuevo de otro inmueble no tapa la duda sobre un número", () => {
  const dudoso = certificado({ p1: ["cc-1002", "ANA UNO"] }, [{ ...VENTA, a: ["p1"] }], {
    fecha: "2026-01-01",
  });
  dudoso.entidades
    .find((e) => e.ref === "p1")
    ?.datos.find((d) => d.campo === "persona.numero")
    ?.lecturas?.splice(3);
  const otro = certificado(PERSONAS, [{ ...VENTA, a: ["p2"] }], { matricula: "50C-200" });
  const h = unir({ "a/1": dudoso, "b/1": otro });
  expect(h("inmueble:50C-100", "inmueble.propietarios")?.valores).toEqual(["persona:cc-1002"]);
  expect(h("persona:cc-1002", "persona.numero")).toMatchObject({
    respaldo: null,
    documentos: ["a/1", "b/1"],
  });
});

describe("contradicciones", () => {
  test("manda la cédula sobre el nombre, si se releyó", () => {
    const otra = promesa({}, { p1: ["cc-1001", "ANA HUNO"] });
    expect(
      unir({ "a/1": cedula("cc-1001", "ANA UNO", 5), "b/1": otra })("persona:cc-1001", "persona.nombre"),
    ).toMatchObject({
      valores: ["ANA UNO"],
      respaldo: "relectura",
      enConflicto: false,
    });
  });
  test("si nadie manda, hay conflicto", () => {
    const a = documento("carta-banco", [entidad("negocio", "n", { credito_valor: "1000" }, 5)]);
    const b = structuredClone(a);
    b.entidades = [entidad("negocio", "n", { credito_valor: "2000" }, 5)];
    expect(unir({ "a/1": a, "b/1": b })("negocio", "negocio.credito_valor")).toMatchObject({
      valores: ["1000", "2000"],
      enConflicto: true,
    });
  });
  const viejo = certificado(
    PERSONAS,
    [
      { ...VENTA, a: ["p1"] },
      { codigo: "0439", nombre: "EMBARGO LABORAL" },
    ],
    { fecha: "2026-01-01" },
  );
  const nuevo = certificado(PERSONAS, [
    { ...VENTA, a: ["p1"] },
    { codigo: "0439", nombre: "EMBARGO LABORAL" },
    { codigo: "0841", nombre: "CANCELACION PROVIDENCIA JUDICIAL", cancela: [2] },
  ]);
  test("vale el certificado más reciente", () => {
    const h = unir({ "a/1": nuevo, "b/1": viejo });
    expect(h("inmueble:50C-100", "inmueble.embargo")).toMatchObject({
      valores: ["false"],
      respaldo: "calculo",
      documentos: ["a/1"],
    });
    expect(h("documento:a/1", "documento.fecha")?.respaldo).toBe("relectura");
  });
  test("el anterior no tapa lo que el nuevo no permite calcular", () => {
    const roto = certificado(PERSONAS, [{ ...VENTA, a: ["p1"] }], { total: 9 });
    expect(unir({ "a/1": roto, "b/1": viejo })("inmueble:50C-100", "inmueble.embargo")).toBeUndefined();
  });
  test("si no se sabe cuál es el nuevo, tampoco vale lo que calcula uno solo", () => {
    const roto = certificado(PERSONAS, [{ ...VENTA, a: ["p1"] }], { total: 9 });
    roto.lecturas = { tipo: ["certificado-tradicion"], fecha: ["2026-12-01"] };
    expect(unir({ "a/1": roto, "b/1": viejo })("inmueble:50C-100", "inmueble.embargo")?.respaldo).toBeNull();
  });
  test("ni lo que uno de los dos leyó sin firmeza, aunque coincidan", () => {
    const flojo = structuredClone(viejo);
    flojo.lecturas = { tipo: ["certificado-tradicion"], fecha: ["2026-12-01"] };
    for (const e of flojo.entidades)
      if (e.clase === "anotacion")
        for (const d of e.datos) if (d.campo === "anotacion.cancela") d.lecturas?.splice(3);
    expect(unir({ "a/1": flojo, "b/1": viejo })("inmueble:50C-100", "inmueble.embargo")?.respaldo).toBeNull();
  });
  test("sin fecha segura, no se elige", () => {
    const sinFecha = { ...nuevo, lecturas: { tipo: ["certificado-tradicion"], fecha: ["2026-12-01"] } };
    const h = unir({ "a/1": sinFecha, "b/1": viejo });
    expect(h("inmueble:50C-100", "inmueble.embargo")?.enConflicto).toBe(true);
    expect(h("documento:a/1", "documento.fecha")?.respaldo).toBeNull();
  });
});

describe("personas", () => {
  test("una corrección reemplaza lo leído, también el número", () => {
    const h = unir(
      { "a/1": cedula("cc-1007", "ANA UNO") },
      {
        correcciones: {
          "a/1": {
            entidades: [{ ref: "p1", clase: "persona", datos: [escrito("persona.numero", "cc-1001")] }],
          },
        },
      },
    );
    expect(h("persona:cc-1001", "persona.numero")).toMatchObject({
      valores: ["cc-1001"],
      respaldo: "persona",
    });
    expect(h("persona:cc-1007", "persona.numero")).toBeUndefined();
  });
  test("lo escrito a mano, sin documento, vale", () => {
    const h = unir(
      {},
      {
        correcciones: {
          mano: {
            entidades: [{ ref: "n", clase: "negocio", datos: [escrito("negocio.precio", "$ 5.000.000")] }],
          },
        },
      },
    );
    expect(h("negocio", "negocio.precio")).toMatchObject({ valores: ["5000000"], respaldo: "persona" });
  });

  const carta = (valor: string) =>
    documento("carta-banco", [entidad("negocio", "n", { credito_valor: valor }, 5)]);
  const decision = {
    entidad: "negocio",
    campo: "negocio.credito_valor",
    valores: ["2000"],
    vistos: { "a/1": ["1000"], "b/1": ["2000"] },
  };
  const decidido = (docs: Record<string, Documento>) =>
    unir(docs, { decisiones: [decision] })("negocio", "negocio.credito_valor");
  test("una decisión resuelve el conflicto", () => {
    expect(decidido({ "a/1": carta("1000"), "b/1": carta("2000") })).toMatchObject({
      valores: ["2000"],
      respaldo: "persona",
      enConflicto: false,
    });
  });
  test("sigue valiendo si se quita un documento o llega otro que dice lo mismo", () => {
    expect(decidido({ "b/1": carta("2000") })?.respaldo).toBe("persona");
    expect(decidido({ "a/1": carta("1000"), "b/1": carta("2000"), "c/1": carta("2000") })?.respaldo).toBe(
      "persona",
    );
  });
  test("deja de valer si llega uno distinto, aunque repita lo descartado, o cambia lo que se vio", () => {
    expect(decidido({ "a/1": carta("1000"), "b/1": carta("2000"), "c/1": carta("1000") })?.enConflicto).toBe(
      true,
    );
    expect(decidido({ "a/1": carta("3000"), "b/1": carta("2000") })?.enConflicto).toBe(true);
  });
});

test("dos lecturas ilegibles no se vuelven un dato", () => {
  const h = unir({
    "b/1": documento("promesa-compraventa", [
      { ref: "n", clase: "negocio", datos: [leido("negocio.precio", "12?000", 5)] },
    ]),
  });
  expect(h("negocio", "negocio.precio")).toMatchObject({ valores: [], respaldo: null });
});

describe("hallazgos de la revisión de la fase 0", () => {
  const EMBARGO = { codigo: "0439", nombre: "EMBARGO LABORAL" };
  const HIPOTECA = { codigo: "0204", nombre: "HIPOTECA ABIERTA" };
  const certConEmbargo = () => certificado(PERSONAS, [{ ...VENTA, a: ["p1"] }, EMBARGO]);
  const certSinEmbargo = (fecha: string) => certificado(PERSONAS, [{ ...VENTA, a: ["p1"] }], { fecha });

  test.each([
    ["CL 3 20 15 TO 2 AP 301", "Torre 3 Apto 301"],
    ["KR 101 20 30 AP 502", "Apartamento 101"],
    ["CL 9 8 7 TO 2 AP 5", "Torre 5 Apto 2"],
    ["CL 10 5 20", "CL 5 10 20"],
    ["CL 5 10 20 AP 502", "Apto 5"],
    ["CL 1 2 3 AP 502", "CL 1 2 3"],
    ["CL 1 2 3 AP 502 GJ 5", "Garaje 5"],
  ])("%s no es %s", (completa, corta) => {
    expect(unidos(completa, corta)).toEqual(["inmueble:?b/1/x"]);
  });
  test.each([
    ["CL 3 20 15 TO 2 AP 301", "Apto 301 Torre 2"],
    ["CL 3 20 15 AP 301", "Calle 3 N° 20-15 Apt. 301"],
    ["CL 3 20 15 ED SOL AP 301", "Calle 3 # 20-15 Apto 301"],
  ])("%s sí es %s", (completa, corta) => {
    expect(unidos(completa, corta)).toEqual(["inmueble:50C-7"]);
  });
  function unidos(completa: string, corta: string) {
    return unir({
      "a/1": documento("predial", [entidad("inmueble", "x", { matricula: "50C-7", direccion: completa }, 5)]),
      "b/1": documento("promesa-compraventa", [
        entidad("inmueble", "x", { direccion: corta, matricula: null }, 5),
        entidad("negocio", "n", { inmuebles: "x" }, 5),
      ]),
    })("negocio", "negocio.inmuebles")?.valores;
  }

  test("una fecha ilegible no decide cuál certificado es el último", () => {
    const h = unir({ "a/1": certSinEmbargo("?"), "b/1": certConEmbargo() });
    expect(h("inmueble:50C-100", "inmueble.embargo")?.enConflicto).toBe(true);
    expect(h("documento:a/1", "documento.fecha")).toMatchObject({ valores: [], respaldo: null });
  });
  test("una fecha corregida en otro formato tampoco", () => {
    const h = unir(
      { "a/1": certSinEmbargo("2026-01-01"), "b/1": certConEmbargo() },
      { correcciones: { "b/1": { fecha: "01/12/2026", entidades: [] } } },
    );
    expect(h("inmueble:50C-100", "inmueble.embargo")?.enConflicto).toBe(true);
    expect(h("documento:b/1", "documento.fecha")?.respaldo).toBeNull();
  });
  test("las relecturas corrigen una primera lectura mala del tipo o la fecha, y la persona gana", () => {
    const releido = documento(
      "rut",
      [entidad("inmueble", "x", { matricula: "50C-7", predial_avaluo: "5" }, 5)],
      "2020-01-01",
    );
    releido.lecturas = {
      tipo: ["rut", ...Array(6).fill("predial")],
      fecha: ["2020-01-01", ...Array(6).fill("2026-05-01")],
    };
    const otro = documento(
      "predial",
      [entidad("inmueble", "x", { matricula: "50C-7", predial_avaluo: "4" }, 5)],
      "2025-01-01",
    );
    const h = unir({ "a/1": releido, "b/1": otro });
    expect(h("documento:a/1", "documento.tipo")).toMatchObject({
      valores: ["predial"],
      respaldo: "relectura",
    });
    expect(h("inmueble:50C-7", "inmueble.predial_avaluo")).toMatchObject({
      valores: ["5"],
      enConflicto: false,
    });
    const corregido = unir({ "a/1": releido }, { correcciones: { "a/1": { tipo: "rut", entidades: [] } } });
    expect(corregido("documento:a/1", "documento.tipo")).toMatchObject({
      valores: ["rut"],
      respaldo: "persona",
    });
  });
  test("un documento sin fecha impresa deja de preguntarla tras releerlo", () => {
    const con = (valor: string) => {
      const d = documento("carta-banco", [entidad("negocio", "n", { credito_valor: valor }, 5)]);
      return { ...d, lecturas: { tipo: ["carta-banco"], fecha: Array(5).fill(null) } };
    };
    const h = unir({ "a/1": con("1000"), "b/1": con("2000") });
    expect(h("documento:a/1", "documento.fecha")).toMatchObject({ valores: [], respaldo: "relectura" });
    expect(h("negocio", "negocio.credito_valor")?.enConflicto).toBe(true);
  });

  test("lo ilegible en el documento nuevo no se completa con el anterior", () => {
    const h = unir({
      "a/1": promesa({ precio: "500" }, PERSONAS, 5, "2026-01-01"),
      "b/1": promesa({ precio: "12?" }, PERSONAS, 5, "2026-06-01"),
    });
    expect(h("negocio", "negocio.precio")).toMatchObject({ valores: [], respaldo: null });
  });
  test("un «no consta» escrito en un documento no tapa lo ilegible de otro", () => {
    const h = unir(
      {
        "a/1": documento("promesa-compraventa", [
          entidad("persona", "p1", { numero: "cc-1001", nombre: "ANA UNO", apoderado: "x" }, 5),
        ]),
        "b/1": documento("poder", [
          entidad("persona", "p1", { numero: "cc-1001", nombre: "ANA UNO", apoderado: "?" }, 5),
        ]),
      },
      {
        correcciones: {
          "a/1": {
            entidades: [{ ref: "p1", clase: "persona", datos: [escrito("persona.apoderado", null)] }],
          },
        },
      },
    );
    expect(h("persona:cc-1001", "persona.apoderado")).toMatchObject({ valores: [], respaldo: null });
  });
  test("un vendedor nunca es un inmueble, aunque compartan ref", () => {
    const h = unir({
      "b/1": documento("promesa-compraventa", [
        entidad("persona", "1", { numero: "cc-1001", nombre: "ANA UNO" }, 5),
        entidad("inmueble", "1", { matricula: "50C-100", direccion: "CL 1 2 3" }, 5),
        entidad("negocio", "n", { vendedores: "1", inmuebles: "1" }, 5),
      ]),
    });
    expect(h("negocio", "negocio.vendedores")?.valores).toEqual(["persona:cc-1001"]);
    expect(h("negocio", "negocio.inmuebles")?.valores).toEqual(["inmueble:50C-100"]);
  });
  test("el esquema rechaza dos entidades iguales en un documento", () => {
    const doc = cedula("cc-1001", "ANA UNO");
    expect(Documento.safeParse(doc).success).toBe(true);
    doc.entidades.push(...cedula("cc-1002", "LUIS DOS").entidades);
    expect(Documento.safeParse(doc).success).toBe(false);
  });
  test("el tipo no se respalda con un título que sirve para otro", () => {
    const admon = { ...documento("paz-y-salvo-administracion", []), titulo: "PAZ Y SALVO MUNICIPAL" };
    expect(unir({ "a/1": admon })("documento:a/1", "documento.tipo")?.respaldo).toBeNull();
    const carta = { ...documento("carta-banco", []), titulo: "ESCRITURA DE HIPOTECA" };
    expect(unir({ "a/1": carta })("documento:a/1", "documento.tipo")?.respaldo).toBeNull();
  });
  test("si la misma persona viene con dos refs, vale la más leída", () => {
    const h = unir({
      "b/1": documento("promesa-compraventa", [
        entidad("persona", "x", { numero: "cc-1001", nombre: "ANA UNO" }, 5),
        entidad("persona", "y", { numero: "cc-1002", nombre: "LUIS DOS" }, 5),
        entidad("persona", "z", { numero: "cc-1002", nombre: "LUIS DOS" }, 5),
        {
          ref: "n",
          clase: "negocio",
          datos: [{ campo: "negocio.vendedores", valor: "x", lecturas: ["x", "x", "x", "y", "y", "z", "z"] }],
        },
      ]),
    });
    expect(h("negocio", "negocio.vendedores")?.valores).toEqual(["persona:cc-1002"]);
  });
  test("un título sin número se cierra al releerlo o confirmarlo", () => {
    const sin = documento("escritura-anterior", [
      entidad("titulo", "t", { numero: null, fecha: "2011-01-15" }, 5),
    ]);
    expect(unir({ "a/1": sin })("titulo:?a/1/t", "titulo.numero")?.respaldo).toBe("relectura");
    expect(unir({ "a/1": sin })("titulo:?a/1/t", "titulo.fecha")?.respaldo).toBe("relectura");
  });
  test("una decisión cierra el conflicto que está dentro de un solo documento", () => {
    const doble = documento("rut", [
      entidad("persona", "x", { numero: "nit-899999090", nombre: "BANCO X" }, 5),
      entidad("persona", "y", { numero: "nit-899999090", nombre: "BANCO EQUIS" }, 5),
    ]);
    const decision = { entidad: "persona:nit-899999090", campo: "persona.nombre", valores: ["BANCO X"] };
    const con = (vistos: string[]) =>
      unir({ "a/1": doble }, { decisiones: [{ ...decision, vistos: { "a/1": vistos } }] })(
        decision.entidad,
        decision.campo,
      );
    expect(con(["BANCO X", "BANCO EQUIS"])).toMatchObject({
      valores: ["BANCO X"],
      respaldo: "persona",
      enConflicto: false,
    });
    expect(con(["BANCO X"])?.enConflicto).toBe(true);
  });
  test("una entidad leída de más se quita con una corrección vacía", () => {
    const doc = certConEmbargo();
    const repetida = structuredClone(doc.entidades.find((e) => e.ref === "a2"));
    if (repetida) doc.entidades.push({ ...repetida, ref: "a9" });
    const correcciones = { "a/1": { entidades: [{ ref: "a9", clase: "anotacion" as const, datos: [] }] } };
    expect(unir({ "a/1": doc })("inmueble:50C-100", "inmueble.embargo")).toBeUndefined();
    expect(unir({ "a/1": doc }, { correcciones })("inmueble:50C-100", "inmueble.embargo")).toMatchObject({
      valores: ["true"],
      respaldo: "calculo",
    });
  });
  test("un valor ilegible en una anotación solo deja en duda la cuantía", () => {
    const h = unir({
      "a/1": certificado(PERSONAS, [
        { ...VENTA, a: ["p1"] },
        { ...HIPOTECA, a: ["p2"], valor: "12?" },
      ]),
    });
    expect(h("inmueble:50C-100", "inmueble.hipotecas")?.respaldo).toBe("calculo");
    expect(h("titulo:1002-2012-01-15", "titulo.acreedor")?.respaldo).toBe("calculo");
    expect(h("titulo:1002-2012-01-15", "titulo.cuantia")).toMatchObject({ valores: [], respaldo: null });
  });
  test("el estado civil de un registro antiguo no se impone", () => {
    const h = unir({
      "a/1": documento("registro-civil", [
        entidad("persona", "x", { numero: "cc-1001", nombre: "ANA UNO", estado_civil: "casada" }, 5),
      ]),
      "b/1": documento("promesa-compraventa", [
        entidad("persona", "x", { numero: "cc-1001", nombre: "ANA UNO", estado_civil: "viuda" }, 5),
      ]),
    });
    expect(h("persona:cc-1001", "persona.estado_civil")?.enConflicto).toBe(true);
  });
});

test("si la escritura y el folio traen distintos linderos, vale el folio; si el folio remite a ella, la escritura", () => {
  const con = (tipo: string, linderos: string | null) =>
    documento(tipo, [entidad("inmueble", "i1", { matricula: "50C-100", linderos }, 5)]);
  const linderos = (delFolio: string | null) =>
    unirHechos(
      caso({
        "a/1": con("escritura-anterior", "NORTE EN 6 METROS"),
        "b/1": con("certificado-tradicion", delFolio),
      }),
      catalogo,
    ).find((h) => h.campo === "inmueble.linderos");
  expect(linderos("NORTE EN 7 METROS")).toMatchObject({
    valores: ["NORTE EN 7 METROS"],
    respaldo: "relectura",
    enConflicto: false,
  });
  expect(linderos(null)).toMatchObject({ valores: ["NORTE EN 6 METROS"], respaldo: "relectura" });
});

test("un texto copiado de un PDF con texto no necesita relecturas; el de una foto, sí", () => {
  const con = (texto: boolean) => ({
    ...documento("carta-banco", [entidad("negocio", "n1", { clausulas_banco: "PRIMERO. Seguros." })]),
    paginas: [{ n: 1, texto }],
  });
  const respaldo = (texto: boolean) =>
    unirHechos(caso({ "a/1": con(texto) }), catalogo).find((h) => h.campo === "negocio.clausulas_banco")
      ?.respaldo;
  expect([respaldo(true), respaldo(false)]).toEqual(["calculo", null]);
});
