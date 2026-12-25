import { expect, test } from "vitest";
import { cargarCatalogo } from "#sdk/catalogo.ts";
import { trae } from "#sdk/citas.ts";
import { caso } from "#sdk/muestras.ts";
import { LECTURAS_IGUALES, unirHechos } from "#sdk/unirHechos.ts";
import { palabras } from "#sdk/valores.ts";
import { Documento, ILEGIBLE } from "#shared/caso.ts";
import { type Expediente, expediente } from "./expediente.ts";
import { modelo } from "./modelo.ts";

const catalogo = cargarCatalogo();
const todos: Expediente[] = Array.from({ length: 300 }, (_, i) => expediente(i));
const piezas = todos.flatMap((e) => e.piezas.map((p) => ({ ...p, semilla: e.semilla })));

const visible = (html: string) =>
  html
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ");

test("cada documento cumple el esquema, trae su título y responde todos sus campos", () => {
  for (const { verdad, html, semilla } of piezas) {
    expect(Documento.safeParse(verdad).error, `${semilla} ${verdad.tipo}`).toBeUndefined();
    if (verdad.tipo === "otro") continue;
    const tipo = catalogo.documentos[verdad.tipo];
    expect(verdad.titulo, verdad.tipo).toMatch(tipo?.ancla as RegExp);
    expect(palabras(visible(html)).join(" ")).toContain(palabras(verdad.titulo ?? "").join(" "));
    for (const e of verdad.entidades)
      for (const campo of tipo?.campos.filter((c) => c.startsWith(`${e.clase}.`)) ?? [])
        expect(
          e.datos.filter((d) => d.campo === campo),
          `${verdad.tipo} ${e.ref} ${campo}`,
        ).toHaveLength(1);
  }
});

test("todo lo que la respuesta conocida afirma se ve en el documento", () => {
  for (const { verdad, html, semilla } of piezas) {
    const texto = visible(html);
    for (const e of verdad.entidades)
      for (const { campo, valor } of e.datos)
        if (valor !== null && valor !== ILEGIBLE)
          expect(
            trae(texto, campo, valor, verdad.entidades, catalogo),
            `${semilla} ${verdad.tipo} ${campo}=${valor}`,
          ).toBe(true);
  }
});

test("leído sin errores, cada expediente se une sin conflictos y con los dueños y cargas correctos", () => {
  for (const { piezas, estado, casos } of todos) {
    if (casos.includes("campo-tapado")) continue;
    const documentos = Object.fromEntries(
      piezas.map(({ verdad }, i) => [
        `a${i}/1`,
        {
          ...verdad,
          lecturas: { tipo: [verdad.tipo], fecha: Array(LECTURAS_IGUALES).fill(verdad.fecha ?? null) },
          entidades: verdad.entidades.map((e) => ({
            ...e,
            datos: e.datos.map((d) => ({ ...d, lecturas: Array(LECTURAS_IGUALES).fill(d.valor) })),
          })),
        },
      ]),
    );
    const hechos = unirHechos(caso(documentos), catalogo);
    expect(hechos.filter((h) => h.enConflicto)).toEqual([]);
    for (const [campo, valores] of Object.entries(estado)) {
      const h = hechos.find((x) => x.campo === campo);
      expect({ campo, valores: h?.valores, respaldo: h?.respaldo }).toEqual({
        campo,
        valores: [...valores].sort(),
        respaldo: "calculo",
      });
    }
  }
});

test("aparecen todos los tipos de documento, los diseños de cédula y lo poco frecuente", () => {
  const tipos = new Set(piezas.map((p) => p.verdad.tipo));
  // Sin muestra no se mide su lectura: siguen en modo asistido hasta que el generador los produzca.
  const sinMuestra = Object.keys(catalogo.documentos).filter((t) => !tipos.has(t));
  expect(sinMuestra.sort()).toEqual([
    "acta-asamblea",
    "acuerdo-conyuges",
    "concepto-defensor",
    "edicto",
    "inventario-hijos",
    "inventario-particion",
    "licencia-urbanistica",
    "paz-y-salvo-valorizacion",
    "planos",
    "solicitud-notarial",
  ]);
  const automaticos = Object.values(catalogo.fiabilidad).flatMap((f) => f.automatica);
  expect(automaticos.filter((t) => sinMuestra.includes(t))).toEqual([]);
  expect([...tipos].filter((t) => !(t in catalogo.documentos))).toEqual(["otro"]);
  for (const campo of ["embargo", "afectacion_vivienda", "patrimonio_familia", "usufructo"]) {
    const n = todos.filter((e) => e.estado[`inmueble.${campo}`]?.[0] === "true").length;
    expect(n, campo).toBeGreaterThan(5);
  }
  expect(todos.some((e) => (e.estado["inmueble.propietarios"]?.length ?? 0) > 1)).toBe(true);
  for (const clase of ["amarilla", "digital", "extranjeria", "contrasena"])
    expect(
      piezas.some((p) => p.html.includes(`tarjeta ${clase}`)),
      clase,
    ).toBe(true);
});

test("la misma semilla da el mismo expediente", () => {
  expect(expediente(7)).toEqual(expediente(7));
  expect(expediente(7)).not.toEqual(expediente(8));
});

test("un banco que sale dos veces en un expediente tiene un solo NIT", () => {
  for (let semilla = 0; semilla < 300; semilla++) {
    const m = modelo(semilla);
    const partes = [
      ...m.anotaciones.flatMap((a) => [...a.de, ...a.a]),
      ...(m.credito ? [m.credito.banco] : []),
    ];
    const bancos = partes.filter((p) => p.nombre.startsWith("BANCO"));
    const distintos = new Set(bancos.map((b) => b.numero)).size;
    expect(distintos, `semilla ${semilla}`).toBe(new Set(bancos.map((b) => b.nombre)).size);
  }
});
