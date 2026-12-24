import { expect, test } from "vitest";
import { cargarCatalogo } from "#sdk/catalogo.ts";
import { caso } from "#sdk/muestras.ts";
import { unirHechos } from "#sdk/unirHechos.ts";
import { palabras, partir } from "#sdk/valores.ts";
import { Documento, ILEGIBLE } from "#shared/caso.ts";
import { type Expediente, expediente } from "./expediente.ts";

const catalogo = cargarCatalogo();
const todos: Expediente[] = Array.from({ length: 300 }, (_, i) => expediente(i));
const piezas = todos.flatMap((e) => e.piezas.map((p) => ({ ...p, semilla: e.semilla })));

const MESES =
  "enero febrero marzo abril mayo junio julio agosto septiembre octubre noviembre diciembre".split(" ");
const visible = (html: string) =>
  html
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ");

/** Si el documento muestra ese valor, en cualquiera de las formas en que se imprime. */
function muestra(texto: string, campo: string, valor: string, doc: Documento): boolean {
  const def = catalogo.campos[campo];
  if (!def) throw new Error(campo);
  const junto = texto.replace(/[.,\s]/g, "");
  return (def.multiple ? partir(valor) : [valor]).every((v) => {
    switch (def.tipo) {
      case "persona":
      case "titulo":
      case "inmueble":
        return doc.entidades.some((e) => e.ref === v && e.clase === def.tipo);
      case "documento":
        return junto.includes(v.replace(/^\w+-/, ""));
      case "dinero":
      case "numero":
      case "entero":
        return junto.includes(v);
      case "fecha": {
        const [a, m, d] = v.split("-") as [string, string, string];
        const mes = `${MESES[Number(m) - 1]}`;
        return [
          `${d}-${m}-${a}`,
          `${d}/${m}/${a}`,
          `${Number(d)} de ${mes} de ${a}`,
          `${d}-${mes.slice(0, 3)}-${a}`,
        ].some((f) => texto.toLowerCase().includes(f));
      }
      default: {
        const hay = new Set(palabras(texto));
        // El estado civil se responde siempre en masculino; el documento lo dice como corresponda.
        return palabras(v).every(
          (p) => hay.has(p) || (campo === "persona.estado_civil" && hay.has(p.replace(/O$/, "A"))),
        );
      }
    }
  });
}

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
          expect(muestra(texto, campo, valor, verdad), `${semilla} ${verdad.tipo} ${campo}=${valor}`).toBe(
            true,
          );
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
          lecturas: { tipo: [verdad.tipo], fecha: Array(5).fill(verdad.fecha ?? null) },
          entidades: verdad.entidades.map((e) => ({
            ...e,
            datos: e.datos.map((d) => ({ ...d, lecturas: Array(5).fill(d.valor) })),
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
  expect([...tipos].sort()).toEqual([...Object.keys(catalogo.documentos), "otro"].sort());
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
