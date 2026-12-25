import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { parse } from "yaml";
import type { Caso } from "#shared/caso.ts";
import { MANO } from "#shared/caso.ts";
import { enParrafos, ordinal, ordinales } from "#shared/minuta.ts";
import { armarCaso, automatico, type Definicion, NOTARIA } from "../../evals/casos.ts";
import { cargarCatalogo, sinRetirados } from "./catalogo.ts";
import { generateMinute } from "./generateMinute.ts";
import { documento, entidad } from "./muestras.ts";
import { identifyVariants, resolveRequirements } from "./resolveRequirements.ts";
import { confirmar, escribir, responder } from "./responder.ts";
import { searchActs } from "./searchActs.ts";
import { unirHechos } from "./unirHechos.ts";
import { asignarPapeles, validateCase } from "./validateCase.ts";

const catalogo = automatico();
/** Un acto que siempre falta, aunque el catálogo se complete. */
const conFalta = {
  ...catalogo,
  noDisponibles: {
    ...catalogo.noDisponibles,
    futuro: { nombre: "Futuro", familia: "Compraventas", sinonimos: [] },
  },
};
const armar = (d: Partial<Definicion> = {}) =>
  armarCaso({ actos: ["compraventa"], expediente: 36, ...d }, catalogo);
const pendientes = (c: Caso, cat = catalogo) => validateCase(c, cat, NOTARIA);
const ids = (c: Caso, cat = catalogo) => pendientes(c, cat).map((p) => p.id);
const VENDEDOR = "persona:cc-28553605";
const INMUEBLE = "inmueble:300-3174379";
const cambiar = (c: Caso, tipo: string, campo: string, lecturas: (string | null)[]): Caso => {
  const nuevo = structuredClone(c);
  const doc = Object.values(nuevo.documentos).find((d) => d.tipo === tipo);
  const dato = doc?.entidades.flatMap((e) => e.datos).find((d) => d.campo === campo);
  if (!dato) throw new Error(`Sin ${campo}`);
  dato.lecturas = lecturas;
  dato.valor = lecturas[0] ?? null;
  return nuevo;
};
const texto = (c: Caso) =>
  generateMinute(c, catalogo, NOTARIA)
    .map((b) => b.base)
    .join("\n");

describe("elegir la minuta", () => {
  test("busca por nombre, familia o sinónimo, sin tildes ni orden", () => {
    expect(searchActs("apartamento venta", catalogo).map((a) => a.id)).toEqual(["compraventa"]);
    expect(searchActs("cancelacion hipo", catalogo).map((a) => a.id)).toContain("cancelacion-hipoteca");
    expect(searchActs("zzz", catalogo)).toEqual([]);
  });
  test("muestra todo por familias y distingue lo que aún no está", () => {
    const todos = searchActs("", conFalta);
    expect(todos.length).toBeGreaterThan(60);
    expect(todos[0]?.familia).toBe("Compraventas");
    expect(todos.find((a) => a.id === "futuro")?.disponible).toBe(false);
    expect(todos.some((a) => a.id === "patrimonio-familia")).toBe(false);
    const admite = todos.find((a) => a.id === "compraventa")?.admite;
    expect(admite?.find((a) => a.id === "patrimonio-familia")).toMatchObject({
      disponible: true,
      solo_con: expect.arrayContaining(["compraventa"]),
    });
  });
  test("bloquea lo que no se puede combinar, lo retirado y lo que no existe", () => {
    expect(ids(armar({ actos: [] }))).toEqual(["acto/ninguno"]);
    expect(ids(armar({ actos: ["futuro"] }), conFalta)).toEqual(["acto/futuro"]);
    expect(ids(armar({ actos: ["inventado"] }))).toEqual(["acto/inventado"]);
    expect(ids(armar({ actos: ["cancelacion-hipoteca", "futuro"] }), conFalta)).toContain("acto/futuro");
    const retirado = sinRetirados(catalogo, ["compraventa"]);
    expect(ids(armar(), retirado)).toEqual(["acto/compraventa"]);
    expect(searchActs("apartamento", retirado)[0]).toMatchObject({ disponible: false, motivo: "retirado" });
  });
});

test("los documentos iniciales se ven antes de cargar nada", () => {
  const c = armar({ expediente: undefined });
  const documentos = resolveRequirements(c, catalogo, NOTARIA).flatMap((r) => r.documentos);
  expect(documentos).toEqual(
    expect.arrayContaining(["identidad", "certificado-tradicion", "predial", "promesa-compraventa"]),
  );
  expect(documentos).not.toContain("poder");
});

test("reconoce variantes y papeles", () => {
  const c = armar({ expediente: 47 });
  expect(identifyVariants(c, catalogo, NOTARIA)).toEqual([
    { id: "apoderado", nombre: "Actúa por apoderado", entidad: "persona:cc-1033234840" },
  ]);
  expect(asignarPapeles(c, catalogo, NOTARIA)[0]?.papeles).toEqual({
    inmueble: ["inmueble:001-139662"],
    transferente: ["persona:cc-1033234840"],
    adquirente: ["persona:cc-1075880588"],
  });
});

test("solo se pregunta lo que usa la solicitud", () => {
  const dudoso = (campo: string) => {
    const c = armar({ expediente: 1 });
    const suyos = Object.values(c.documentos)
      .flatMap((d) => d.entidades.flatMap((e) => e.datos))
      .filter((d) => d.campo === campo);
    expect(suyos.length).toBeGreaterThan(0);
    for (const d of suyos) d.lecturas = ["1", "2"];
    return pendientes(c).flatMap((p) => p.campo ?? []);
  };
  expect(dudoso("negocio.precio")).toContain("negocio.precio");
  expect(dudoso("negocio.credito_valor")).not.toContain("negocio.credito_valor");
});

describe("responder", () => {
  const PRECIO = { entidad: "negocio", campo: "negocio.precio" };
  test("una duda se pregunta con lo leído y la respuesta vale", () => {
    const c = cambiar(armar(), "promesa-compraventa", "negocio.precio", ["1", "2", "2", "?", "1"]);
    expect(pendientes(c)).toMatchObject([{ ...PRECIO, efecto: "bloquea", opciones: ["1", "2"] }]);
    const listo = responder(c, catalogo, PRECIO, ["389000000"]);
    expect(pendientes(listo)).toEqual([]);
    expect(texto(listo)).toContain("($389.000.000)");
  });
  test("lo que falta se escribe a mano", () => {
    const c = armar({ expediente: 52 });
    const falta = { entidad: "negocio", campo: "negocio.vivienda_familiar" };
    expect(pendientes(c)).toContainEqual(expect.objectContaining(falta));
    const listo = responder(c, catalogo, falta, ["No se destina a la vivienda de la familia"]);
    expect(pendientes(listo)).not.toContainEqual(expect.objectContaining(falta));
    expect(texto(listo)).toContain("no se destina a la habitación de la familia");
  });
  test("un número dudoso se corrige en su documento y une a la persona", () => {
    const c = cambiar(armar(), "identidad", "persona.numero", ["cc-28553606", "cc-28553605", "?", "?", "?"]);
    const duda = pendientes(c).find((p) => p.campo === "persona.numero");
    expect(duda?.efecto).toBe("bloquea");
    const listo = responder(c, catalogo, { entidad: duda?.entidad ?? "", campo: "persona.numero" }, [
      "cc-28553605",
    ]);
    expect(pendientes(listo)).toEqual([]);
    expect(texto(listo)).toBe(texto(armar()));
  });
  test("al corregir un número, lo que ya se había decidido sigue con la misma persona", () => {
    const NUEVO = "persona:cc-28553606";
    const inicial = armar();
    inicial.actos = [{ id: "compraventa", papeles: { transferente: [VENDEDOR] } }];
    const c = [
      ["persona.nombre", "NOMBRE CORREGIDO"],
      ["persona.numero", "cc-28553606"],
    ].reduce((x, [campo = "", v = ""]) => responder(x, catalogo, { entidad: VENDEDOR, campo }, [v]), inicial);
    const nombre = unirHechos(c, catalogo).find((h) => h.entidad === NUEVO && h.campo === "persona.nombre");
    expect(nombre).toMatchObject({ valores: ["NOMBRE CORREGIDO"], respaldo: "persona" });
    expect(c.actos[0]?.papeles).toEqual({ transferente: [NUEVO] });
  });
  test("primero se aclara quién es, y después lo demás", () => {
    // Cédula con el número tapado, de alguien a quien además hay que preguntarle por la sociedad conyugal.
    const suyos = pendientes(armar({ expediente: 54 })).filter((p) => p.entidad === "persona:cc-64833051");
    expect(suyos.map((p) => p.campo)).toEqual(["persona.numero"]);
  });
  test("se puede escribir quién representa, aunque ningún documento lo nombre", () => {
    const c = escribir(armar(), catalogo, VENDEDOR, { "persona.apoderado": ["persona:cc-51234567"] });
    const con = escribir(c, catalogo, "persona:cc-51234567", { "persona.nombre": ["ALBA RINCÓN"] });
    const escritas = con.correcciones[MANO]?.entidades.filter((e) => e.clase === "persona");
    expect(escritas).toHaveLength(2);
    expect(texto(con)).toContain("Comparece **ALBA RINCÓN**");
  });
  test("rechaza un campo de otra clase", () => {
    expect(() => escribir(armar(), catalogo, VENDEDOR, { "inmueble.area": ["1"] })).toThrow();
  });
});

describe("modo asistido", () => {
  const asistido = cargarCatalogo();
  test("pide un clic por documento usado y con eso basta", () => {
    let c = armar();
    const porConfirmar = () => pendientes(c, asistido).filter((p) => p.id.startsWith("confirmar/"));
    expect(porConfirmar().length).toBeGreaterThan(3);
    for (const p of porConfirmar()) c = confirmar(c, asistido, p.documento ?? "");
    expect(ids(c, asistido)).toEqual(["papeles/compraventa"]);
    c = { ...c, actos: asignarPapeles(c, asistido, NOTARIA) };
    expect(pendientes(c, asistido)).toEqual([]);
    expect(texto(c)).toBe(texto(armar()));
  });
  test("lo ilegible se sigue preguntando después de confirmar el documento", () => {
    let c = cambiar(armar(), "promesa-compraventa", "negocio.precio", Array(5).fill("?"));
    const id = Object.keys(c.documentos).find((k) => c.documentos[k]?.tipo === "promesa-compraventa") ?? "";
    c = confirmar(c, asistido, id);
    expect(pendientes(c, asistido)).toContainEqual(expect.objectContaining({ campo: "negocio.precio" }));
    expect(ids(c, asistido)).not.toContain(`confirmar/${id}`);
  });
});

describe("avisos", () => {
  test("un cierre vale para lo que advierte, nunca para lo que bloquea", () => {
    const c = armar({ expediente: 21 });
    const todos = pendientes(c);
    const cerrado = { ...c, cerrados: todos.map((p) => p.id) };
    expect(pendientes(cerrado).map((p) => p.efecto)).toEqual(
      todos.filter((p) => p.efecto === "bloquea").map(() => "bloquea"),
    );
    expect(pendientes(cerrado).length).toBeLessThan(todos.length);
  });
  test("dejar fuera una hipoteca al cancelar avisa y la minuta no dice que se cancela", () => {
    const base = { actos: ["compraventa", "cancelacion-hipoteca"], expediente: 19 };
    const otro = "titulo:1-2001-01-01";
    const c = armar({ ...base, papeles: { "cancelacion-hipoteca": { hipoteca: [otro] } } });
    expect(ids(c).some((id) => id.startsWith("coincide/cancelacion-hipoteca/hipoteca/"))).toBe(true);
    const libertad = (x: Caso) =>
      generateMinute(x, catalogo, NOTARIA).find((b) => b.id.includes("compraventa-libertad"))?.base;
    expect(libertad(armar(base))).toContain("que se cancela por este mismo instrumento");
    expect(libertad(c)).not.toContain("que se cancela por este mismo instrumento");
  });
  test("un documento que no se reconoce se avisa", () => {
    const c = armar({ documentos: [{ tipo: "otro", entidades: {} }] });
    expect(pendientes(c)).toMatchObject([{ efecto: "advierte", id: expect.stringMatching(/^otro\//) }]);
  });
  test("lo que trae un documento que falta no se pregunta aparte", () => {
    const c = armar({ sin: ["certificado-tradicion", "predial", "paz-y-salvo-municipal"] });
    expect(pendientes(c).filter((p) => p.efecto === "bloquea")).toMatchObject([
      { id: `requisito/certificado-tradicion/${INMUEBLE}` },
      { id: `requisito/predial+paz-y-salvo-municipal/${INMUEBLE}` },
    ]);
  });
});

describe("la minuta editada", () => {
  const c = armar();
  const previa = generateMinute(c, catalogo, NOTARIA);
  const editar = (id: string) =>
    previa.map((b) => (b.id === id ? { ...b, editado: true, parrafos: enParrafos("Mi texto") } : b));
  const otroPrecio = responder(c, catalogo, { entidad: "negocio", campo: "negocio.precio" }, ["5000000"]);
  const bloque = (bs: typeof previa, id: string) => bs.find((b) => b.id === id);

  test("sin cambios queda igual", () => {
    expect(generateMinute(c, catalogo, NOTARIA, previa)).toEqual(previa);
    expect(previa.some((b) => b.revisar || b.editado)).toBe(false);
  });
  test("conserva lo editado y pide revisarlo si cambió el dato de que partía", () => {
    const nueva = generateMinute(otroPrecio, catalogo, NOTARIA, editar("compraventa/precio"));
    expect(bloque(nueva, "compraventa/precio")).toMatchObject({
      editado: true,
      revisar: true,
      parrafos: enParrafos("Mi texto"),
      base: expect.stringContaining("$5.000.000"),
    });
    const igual = generateMinute(otroPrecio, catalogo, NOTARIA, editar("compraventa/entrega"));
    expect(bloque(igual, "compraventa/entrega")).toMatchObject({ editado: true, revisar: false });
  });
  test("lo no editado se actualiza sin preguntar, salvo si cambió el catálogo", () => {
    expect(bloque(generateMinute(otroPrecio, catalogo, NOTARIA, previa), "compraventa/precio")?.revisar).toBe(
      false,
    );
    const nueva = generateMinute(otroPrecio, catalogo, NOTARIA, previa, true);
    expect(nueva.filter((b) => b.revisar).map((b) => b.id)).toEqual([
      "apertura/actos-iniciales",
      "compraventa/precio",
    ]);
  });
});

test("un valor con asteriscos no cambia el formato", () => {
  const c = responder(armar(), catalogo, { entidad: "negocio", campo: "negocio.forma_pago" }, [
    "**de** contado",
  ]);
  const bloque = generateMinute(c, catalogo, NOTARIA).find((b) => b.id === "compraventa/precio");
  expect(bloque?.parrafos.flat().filter((t) => t.negrita)).toHaveLength(1);
});

test("los ordinales vuelven a empezar en cada acto", () => {
  expect(
    ordinales(["apertura/x", "a/titulo", "a/1", "a/2", "b/titulo", "b/1", "cierre/z"].map((id) => ({ id }))),
  ).toEqual([null, null, "PRIMERA", "SEGUNDA", null, "PRIMERA", null]);
  expect([10, 13, 20, 21, 32].map(ordinal)).toEqual([
    "DÉCIMA",
    "DÉCIMA TERCERA",
    "VIGÉSIMA",
    "VIGÉSIMA PRIMERA",
    "TRIGÉSIMA SEGUNDA",
  ]);
});

describe("lo que exige la ley y no se puede dejar pasar", () => {
  const PAREJA = "Los cónyuges o compañeros acuerdan no afectarlo";
  const compra = (expediente: number, datos: Definicion["datos"] = {}, actos = ["compraventa"]) =>
    armar({ expediente, datos, actos });
  const frena = (c: Caso) =>
    pendientes(c)
      .filter((p) => p.efecto === "bloquea")
      .map((p) => p.id);
  const banco = (nit: string, cc: string) => ({
    tipo: "existencia-representacion",
    entidades: {
      "persona p1": {
        numero: nit,
        nombre: "BANCO X",
        naturaleza: "banco",
        domicilio: "CALI",
        representante: "p2",
      },
      "persona p2": { numero: cc, nombre: "ALBA RINCÓN MUESTRA" },
    },
  });
  const CONYUGE = "persona:cc-51234567";
  const identidad = {
    tipo: "identidad",
    entidades: { "persona p1": { numero: "cc-51234567", nombre: "ALBA RINCÓN MUESTRA" } },
  };

  test("el patrimonio de familia necesita vivienda de interés social o crédito", () => {
    const actos = ["compraventa", "patrimonio-familia"];
    expect(frena(compra(36, {}, actos))).toContain("requisito/patrimonio-sin-via");
    expect(frena(compra(24, { negocio: { interes_social: "false" } }, actos))).toContain(
      "requisito/patrimonio-sin-vis",
    );
    const poco = responder(
      compra(31, {}, [...actos, "hipoteca-abierta"]),
      catalogo,
      { entidad: "negocio", campo: "negocio.credito_valor" },
      ["1000000"],
    );
    expect(frena(poco)).toContain("requisito/patrimonio-credito-menor");
  });
  test("quien consiente la hipoteca de lo que queda afectado comparece y firma", () => {
    const actos = ["compraventa", "hipoteca-abierta"];
    const def = { expediente: 31, actos, documentos: [banco("nit-900123456", "cc-51234568"), identidad] };
    const c = armar({ ...def, datos: { negocio: { vivienda_familiar: "Queda afectado" } } });
    const comprador = asignarPapeles(c, catalogo, NOTARIA)[0]?.papeles?.adquirente?.[0] ?? "";
    expect(frena(c)).toContain(`dato/${comprador}/persona.conyuge/`);
    const con = escribir(c, catalogo, comprador, { "persona.conyuge": [CONYUGE] });
    expect(texto(con)).toContain(
      "**ALBA RINCÓN MUESTRA**, cónyuge o compañero(a) permanente de quien compra",
    );
    expect(texto(con)).toMatch(/Comparece \*\*ALBA RINCÓN MUESTRA\*\*.*LA PARTE QUE CONSIENTE/);
    // Sin hipoteca no hace falta que comparezca.
    const sola = compra(31, { negocio: { vivienda_familiar: "Queda afectado" } });
    expect(frena(sola).join()).not.toContain("persona.conyuge");
  });
  test("dos que compran y son pareja deciden juntos, sin repetir a nadie", () => {
    const uno = "persona:cc-1010242013";
    const otro = "persona:cc-91737190";
    const c = compra(40, {
      [uno]: { conyuge: otro },
      [otro]: { conyuge: uno },
      negocio: { vivienda_familiar: PAREJA, otro_inmueble_afectado: "false" },
    });
    expect(texto(c)).toContain(
      "de común acuerdo entre cónyuges o compañeros permanentes, deciden no someter",
    );
    expect(texto(c)).not.toContain("PARTE QUE CONSIENTE");
  });
  test("quien compra con otra persona no afecta el inmueble", () => {
    const datos = {
      "persona:cc-1010242013": { conyuge: CONYUGE },
      negocio: { vivienda_familiar: "Queda afectado" },
    };
    expect(frena(compra(40, datos))).toContain("requisito/afectacion-en-comun");
  });
  test.each(["Hace parte de la sociedad vigente", "EL INMUEBLE HACE PARTE DE LA SOCIEDAD CONYUGAL VIGENTE"])(
    "no hay sociedad conyugal vigente con el matrimonio disuelto: %s",
    (sociedad_conyugal) => {
      const c = compra(51, { "compraventa.transferente": { sociedad_conyugal } });
      expect(frena(c)).toContain("requisito/sociedad-imposible/persona:cc-1068880487");
    },
  );
  test("una entidad no se representa solo con un poder", () => {
    const c = armar({ expediente: 10, sin: ["existencia-representacion"] });
    expect(frena(c).some((id) => id.startsWith("requisito/existencia-representacion/"))).toBe(true);
  });
  test("los comprobantes vencidos y el precio bajo se avisan", () => {
    const de = (hoy: string, c = armar()) => validateCase(c, catalogo, { ...NOTARIA, hoy }).map((p) => p.id);
    expect(de("2027-01-02")).toEqual([`requisito/municipal-vencido/${INMUEBLE}`]);
    expect(de("2027-01-02", armar({ sin: ["paz-y-salvo-municipal"] }))).toEqual([
      `requisito/predial-de-otro-ano/${INMUEBLE}`,
    ]);
    const barato = responder(armar(), catalogo, { entidad: "negocio", campo: "negocio.precio" }, ["1000"]);
    expect(ids(barato).sort()).toEqual([
      "requisito/pagos-no-suman",
      `requisito/precio-menor-que-avaluo/${INMUEBLE}`,
    ]);
  });
  test("un certificado de tradición de más de un mes se avisa", () => {
    const de = (fecha: string) =>
      ids(cambiar(armar(), "certificado-tradicion", "inmueble.certificado_fecha", Array(5).fill(fecha)));
    expect(de("2026-11-23")).toEqual([]);
    expect(de("2026-11-22")).toEqual([`requisito/certificado-antiguo/${INMUEBLE}`]);
    // Si la fecha no se distingue, no se pregunta.
    expect(ids(cambiar(armar(), "certificado-tradicion", "inmueble.certificado_fecha", ["?"]))).toEqual([]);
  });
  test("el paz y salvo de valorización solo se pide si el folio trae ese gravamen, y se cita al cargarlo", () => {
    const c = armar();
    const cert = Object.values(c.documentos).find((d) => d.tipo === "certificado-tradicion");
    const ultima = cert?.entidades.filter((e) => e.clase === "anotacion").at(-1);
    if (!cert || !ultima) throw new Error("Sin anotaciones");
    const nueva = structuredClone(ultima);
    const poner = (e: typeof nueva, campo: string, valor: string | null) => {
      const d = e.datos.find((x) => x.campo === campo);
      if (d) Object.assign(d, { valor, lecturas: Array(5).fill(valor) });
    };
    const n = String(Number(ultima.datos.find((d) => d.campo === "anotacion.numero")?.valor) + 1);
    nueva.ref = "valorizacion";
    poner(nueva, "anotacion.numero", n);
    poner(nueva, "anotacion.codigo", "0212");
    poner(nueva, "anotacion.nombre", "VALORIZACION");
    poner(nueva, "anotacion.cancela", "");
    cert.entidades.push(nueva);
    for (const e of cert.entidades) poner(e, "inmueble.total_anotaciones", n);
    const pide = `requisito/paz-y-salvo-valorizacion/${INMUEBLE}`;
    expect(ids(armar())).not.toContain(pide);
    expect(ids(c)).toContain(pide);
    c.documentos["z/1"] = documento("paz-y-salvo-valorizacion", [
      entidad(
        "inmueble",
        "i1",
        {
          matricula: "300-3174379",
          direccion: null,
          valorizacion_numero: "V-88",
          valorizacion_fecha: "2026-12-20",
          valorizacion_oficina: "IDU",
        },
        5,
      ),
    ]);
    Object.assign(c.documentos["z/1"], { titulo: "PAZ Y SALVO DE VALORIZACIÓN" });
    expect(ids(c)).not.toContain(pide);
    expect(texto(c)).toMatch(/Paz y salvo de valorización número .*V-88.*, expedido el .* por IDU/);
  });
  describe("lo que no cuadra entre documentos se avisa", () => {
    test("un documento sin reconocer, salvo si no tiene ninguna página suya", () => {
      const con = (paginas: { n: number; texto: boolean }[]) => {
        const c = armar();
        c.documentos["z/1"] = { tipo: "otro", paginas, entidades: [] };
        return ids(c);
      };
      expect(con([{ n: 1, texto: false }])).toEqual(["otro/z/1"]);
      expect(con([])).toEqual([]);
    });
    test("un comprobante cuya matrícula no es la de ningún inmueble de la minuta", () => {
      const c = cambiar(armar(), "paz-y-salvo-municipal", "inmueble.matricula", Array(5).fill("300-3174370"));
      expect(ids(c)).toContain("sin-papel/inmueble:300-3174370");
    });
    const predial = (campo: string, valor: string) =>
      cambiar(armar(), "predial", `inmueble.${campo}`, Array(5).fill(valor));
    test("los pagos que no pueden sumar el precio", () => {
      const paga = (v: string) =>
        ids(responder(armar(), catalogo, { entidad: "negocio", campo: "negocio.forma_pago" }, [v]));
      expect(paga("$1.000.000 de contado y $2.000.000 a la entrega")).toEqual(["requisito/pagos-no-suman"]);
      expect(paga("de contado, a la firma")).toEqual([]);
    });
    test("un comprobante a nombre de quien no es dueño", () => {
      expect(ids(predial("predial_titular", "RAMIRO SUPUESTO AJENO"))).toEqual([
        `titular/${INMUEBLE}/predial`,
      ]);
      expect(ids(predial("predial_identificacion", "cc-7654321"))).toEqual([`titular/${INMUEBLE}/predial`]);
    });
    test("otro código catastral completo; uno en el formato antiguo no contradice", () => {
      expect(ids(predial("codigo_catastral", "9".repeat(30)))).toEqual([
        `catastral/${INMUEBLE}/${"9".repeat(30)}`,
      ]);
      expect(ids(predial("codigo_catastral", "010203040050000"))).toEqual([]);
      // Una o dos cifras distintas: en una foto se leyeron mal; en un PDF con texto, son otras.
      const casi = (texto: boolean) => {
        const c = armar();
        const vale = Object.values(c.documentos)
          .flatMap((d) => d.entidades.flatMap((e) => e.datos))
          .find((d) => d.campo === "inmueble.codigo_catastral")?.valor;
        const otro = `${vale?.slice(0, -1)}8`;
        const con = cambiar(c, "predial", "inmueble.codigo_catastral", Array(5).fill(otro));
        for (const d of Object.values(con.documentos)) d.paginas = [{ n: 1, texto }];
        return ids(con);
      };
      expect(casi(true)).toEqual([expect.stringMatching(/^catastral\/.*8$/)]);
      expect(casi(false)).toEqual([]);
      // Leído distinto cada vez, puede ser solo un dígito mal visto.
      const dudoso = ["9".repeat(30), "9".repeat(30), `${"9".repeat(29)}8`];
      expect(ids(cambiar(armar(), "predial", "inmueble.codigo_catastral", dudoso))).toEqual([]);
    });
    test("un comprobante con fecha futura", () => {
      expect(ids(predial("predial_fecha", "2027-03-15"))).toEqual([
        `futura/${INMUEBLE}/inmueble.predial_fecha`,
      ]);
    });
  });
  test("cancelar un crédito de vivienda es un acto sin cuantía, y dos hipotecas suman la suya", () => {
    const hipotecas = ["titulo:100-2001-01-01", "titulo:200-2002-02-02"];
    const datos = (vivienda: string) =>
      Object.fromEntries(
        hipotecas.map((h, i) => [
          h,
          { despacho: "NOTARIA 1 DE CALI", cuantia: String((i + 1) * 1000000), credito_vivienda: vivienda },
        ]),
      );
    const cancela = (vivienda: string) =>
      texto(
        armar({
          actos: ["cancelacion-hipoteca"],
          papeles: { "cancelacion-hipoteca": { hipoteca: hipotecas } },
          datos: datos(vivienda),
        }),
      );
    expect(cancela("true")).toContain("**VALOR:** SIN CUANTÍA");
    expect(cancela("false")).toContain("**VALOR:** TRES MILLONES DE PESOS ($3.000.000)");
    expect(cancela("false").match(/declara ser titular actual del crédito/g)).toHaveLength(2);
  });
});

describe("un acto sin inmueble", () => {
  const cedula = (numero: string, nombre: string) => ({
    tipo: "identidad",
    entidades: { "persona p1": { numero, nombre } },
  });
  const ANA = cedula("cc-51234567", "ALBA RINCÓN MUESTRA");
  const poder = (documentos: Definicion["documentos"], datos: Definicion["datos"] = {}) =>
    armarCaso({ actos: ["poder-especial"], documentos: documentos ?? [], datos: datos ?? {} }, catalogo);
  const poderdante = (c: Caso) => asignarPapeles(c, catalogo, NOTARIA)[0]?.papeles?.poderdante;

  test("si hay una sola cédula, es la de quien otorga; entre varias, se pregunta", () => {
    expect(poderdante(poder([ANA]))).toEqual(["persona:cc-51234567"]);
    const dos = poder([ANA, cedula("cc-79111222", "DARÍO PEÑA EJEMPLO")]);
    expect(poderdante(dos)).toEqual([]);
    expect(ids(dos)[0]).toBe("papel/poder-especial/poderdante");
  });
  test("no se puede decir que nadie recibe el poder", () => {
    const c = poder([ANA]);
    const nadie = () => responder(c, catalogo, { entidad: "negocio", campo: "negocio.apoderados" }, []);
    expect(nadie).toThrow(/apoderado/i);
  });
});

describe("un menor de edad que actúa por sus padres", () => {
  const casos = parse(readFileSync("catalogo/actos/compraventa/casos.yaml", "utf8"));
  const MENOR = "persona:ti-1029384756";
  const OTRO_MENOR = "persona:ti-1000111222";
  const armado = (nombre: string) =>
    escribir(armarCaso(casos[nombre], catalogo), catalogo, OTRO_MENOR, { "persona.nombre": ["LUIS PRUEBA"] });
  const frenan = (c: Caso, hoy = NOTARIA.hoy as string) =>
    validateCase(c, catalogo, { ...NOTARIA, hoy }).flatMap((p) => (p.efecto === "bloquea" ? [p.id] : []));

  test("al cumplir dieciocho años debe comparecer por sí mismo", () => {
    const c = armado("menor-que-compra-con-ambos-padres");
    expect(frenan(c)).toEqual([]);
    expect(frenan(c, "2033-04-11")).not.toContain(`requisito/menor-ya-mayor/${MENOR}`);
    expect(frenan(c, "2033-04-12")).toContain(`requisito/menor-ya-mayor/${MENOR}`);
  });
  test("sin padres, con un padre menor o que actúa por apoderado, se bloquea", () => {
    const c = armado("menor-que-compra-con-ambos-padres");
    const padres = (...quienes: string[]) =>
      frenan(responder(c, catalogo, { entidad: MENOR, campo: "persona.padres" }, quienes));
    expect(padres()).toContain(`requisito/menor-sin-padres/${MENOR}`);
    expect(padres(MENOR)).toContain(`requisito/menor-de-edad/${MENOR}`);
    expect(padres(OTRO_MENOR)).toContain(`requisito/menor-de-edad/${OTRO_MENOR}`);
    const conPoder = responder(c, catalogo, { entidad: "persona:cc-51234567", campo: "persona.apoderado" }, [
      "persona:cc-79234568",
    ]);
    expect(frenan(conPoder)).toContain(`requisito/menor-padres-apoderado/${MENOR}`);
  });
  test("la autorización para vender vale máximo seis meses", () => {
    const vence = (fecha: string) =>
      frenan(
        responder(
          armado("menor-que-vende"),
          catalogo,
          { entidad: MENOR, campo: "persona.autorizacion_venta_vence" },
          [fecha],
        ),
      );
    expect(vence("2027-06-23")).toEqual([]);
    expect(vence("2027-06-24")).toEqual([`requisito/menor-autorizacion-larga/${MENOR}`]);
    expect(vence("2026-12-22")).toEqual([`requisito/menor-autorizacion-vencida/${MENOR}`]);
  });
  test("a quien se ruega la firma no puede ser menor ni quien no firma", () => {
    const rogado = (quien: string) =>
      frenan(
        responder(
          armado("firma-a-ruego"),
          catalogo,
          { entidad: "persona:cc-42177389", campo: "persona.rogado" },
          [quien],
        ),
      );
    expect(rogado(OTRO_MENOR)).toContain("requisito/rogado-menor/persona:cc-42177389");
    expect(rogado("persona:cc-42177389")).toContain("requisito/rogado-es-el-mismo/persona:cc-42177389");
  });
});

test("el contacto sale de los documentos, y si está en duda queda en blanco sin preguntar", () => {
  const con = (lecturas: string[]) => cambiar(armar(), "promesa-compraventa", "persona.correo", lecturas);
  expect(texto(con(Array(5).fill("ana_1@correo.example")))).toContain("Correo: ana_1@correo.example ");
  const dudoso = con(["a@b.co", "c@d.co", "?"]);
  expect(ids(dudoso)).toEqual([]);
  expect(texto(dudoso)).not.toMatch(/a@b|c@d/);
});

test("la fecha de un poder, leída como si fuera un título, no se pregunta", () => {
  const c = armar();
  const poder = (datos: Record<string, string>) => documento("poder", [entidad("titulo", "t1", datos, 1)]);
  c.documentos["z/1"] = poder({ fecha: "2026-11-18", despacho: "Notaría 28 de Medellín" });
  expect(ids(c)).toEqual([]);
  // Con un número que no se entiende sí puede ser un título de la minuta.
  c.documentos["z/1"] = poder({ numero: "?", fecha: "2026-11-18" });
  expect(ids(c).some((id) => id.startsWith("dato/titulo:?z/1/t1/titulo.numero"))).toBe(true);
});

test("quien firma por una empresa lleva el contacto de la empresa", () => {
  const c = armarCaso({ actos: ["compraventa"], expediente: 10 }, catalogo);
  const empresa = Object.values(c.documentos)
    .find((d) => d.tipo === "existencia-representacion")
    ?.entidades.find((e) => e.ref === "p1");
  for (const [campo, valor] of [["persona.telefono", "6015550000"]])
    Object.assign(empresa?.datos.find((d) => d.campo === campo) ?? {}, {
      valor,
      lecturas: Array(5).fill(valor),
    });
  expect(texto(c)).toMatch(/En representación de [^\n]+\n+Dirección: [^\n]*Teléfono: 6015550000/);
});

test("todo número de la minuta va en letras y cifras, salvo en nombres y textos que se copian tal cual", () => {
  const { simple } = parse(readFileSync("catalogo/actos/arrendamiento/casos.yaml", "utf8"));
  const otras = "Entrega de 2 llaves";
  const caso = escribir(armarCaso(simple, catalogo), catalogo, "negocio", {
    "negocio.otras_estipulaciones": [otras],
  });
  const t = `${texto(caso)}\n${texto(armar())}`;
  expect(t).toContain(
    "TRESCIENTOS GUION TRES MILLONES CIENTO SETENTA Y CUATRO MIL TRESCIENTOS SETENTA Y NUEVE (300-3174379)",
  );
  expect(t).toContain(otras);
  const sueltos = t
    .replace(otras, "")
    .replace(/Teléfono: \d+|Correo: \S+/g, "")
    .replace(/\([^()]*\)|\[[^\]]*\]/g, "");
  expect(sueltos.match(/.{0,30}\d+.{0,10}/g)).toBeNull();
});

test.each([
  ["87545250", "sin predial", false, true],
  ["87545251", "sin predial", true, false],
  // El avalúo del predial es de 272.300.000: la minuta no afirma que no la requiere.
  ["87545250", "con predial", false, false],
])(
  "una donación de %s, %s y con el salario en 1.750.905, ¿necesita insinuación? %s",
  (valor, predial, insinua, loDice) => {
    const casos = parse(readFileSync("catalogo/actos/donacion/casos.yaml", "utf8"));
    const d: Definicion = structuredClone(casos.simple);
    Object.assign(d.datos?.negocio ?? {}, { valor_transferencia: valor });
    if (predial === "sin predial") d.sin = [...(d.sin ?? []), "predial"];
    const c = armarCaso(d, catalogo);
    expect(ids(c).some((id) => id === "requisito/insinuacion-pruebas")).toBe(insinua);
    expect(texto(c).includes("el notario autoriza la donación")).toBe(insinua);
    expect(texto(c).includes("no requiere insinuación")).toBe(loDice);
  },
);
