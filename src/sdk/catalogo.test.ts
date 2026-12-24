import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, test } from "vitest";
import { cargarCatalogo, efectoDe } from "./catalogo.ts";

const catalogo = cargarCatalogo();
const raiz = mkdtempSync(join(tmpdir(), "notum-"));
const dir = join(raiz, "catalogo");
cpSync("catalogo", dir, { recursive: true });
afterAll(() => rmSync(raiz, { recursive: true }));

/** Una sola copia: se cambia un archivo, se carga y se deja como estaba. */
function con(archivo: string, antes: string, despues: string) {
  const ruta = join(dir, archivo);
  const texto = readFileSync(ruta, "utf8");
  if (!texto.includes(antes)) throw new Error(`No está: ${antes}`);
  return () => {
    writeFileSync(ruta, texto.replace(antes, despues));
    try {
      return cargarCatalogo(dir);
    } finally {
      writeFileSync(ruta, texto);
    }
  };
}

test("el catálogo del repositorio es válido", () => {
  expect(Object.keys(catalogo.documentos)).not.toHaveLength(0);
  expect(Object.keys(catalogo.codigos).length).toBeGreaterThan(430);
  expect(catalogo.codigos["0125"]).toMatchObject({ efecto: "transfiere", nombre: "COMPRAVENTA" });
});

describe("rechaza", () => {
  test.each([
    [
      "un campo que no existe",
      "documentos.yaml",
      "[persona.nombre, persona.numero]",
      "[persona.apodo]",
      /persona\.apodo/,
    ],
    [
      "un campo que no existe en cruza",
      "campos.yaml",
      "cruza: persona.nombre",
      "cruza: persona.apodo",
      /apodo/,
    ],
    ["un documento que no existe en manda", "campos.yaml", "manda: [poder]", "manda: [carta]", /carta/],
    ["un ancla mal escrita", "documentos.yaml", '"PROMESA"', '"PROMESA("', /ancla/],
    ["una clave desconocida", "campos.yaml", "si_falta: null, manda: [poder]", "si_flata: null", /si_flata/],
    ["un efecto desconocido", "codigos-registrales.yaml", "efecto: transfiere", "efecto: vende", /efecto/],
    [
      "activar sin medición",
      "fiabilidad.yaml",
      "calculo: { automatica: []",
      "calculo: { automatica: [identidad]",
      /medici/,
    ],
    [
      "un campo que se lee sin decir qué se pide",
      "campos.yaml",
      ', pide: "a quién le dio poder esta persona natural"',
      "",
      /persona\.apoderado/,
    ],
    [
      "una tarifa que no existe",
      "actos/compraventa/acto.yaml",
      "tarifa: venta",
      "tarifa: ventas",
      /no existe la tarifa ventas/,
    ],
    [
      "una opción mal escrita en una tarifa",
      "tarifas.yaml",
      "== 'Matrimonio religioso'",
      "== 'Boda'",
      /«Boda»/,
    ],
    ["una cláusula que no existe", "actos/compraventa/acto.yaml", "- entrega", "- entregas", /entregas/],
    [
      "un acto que no existe en admite",
      "actos/compraventa/acto.yaml",
      "hipoteca-abierta, p",
      "hipotecas, p",
      /hipotecas/,
    ],
    [
      "un documento que no existe en un requisito",
      "comunes.yaml",
      "documento: poder,",
      "documento: podr,",
      /podr/,
    ],
    [
      "un campo mal escrito en una condición",
      "actos/hipoteca-abierta/acto.yaml",
      "si: inmueble.usufructo",
      "si: inmueble.usufruto",
      /usufruto/,
    ],
    [
      "un campo mal escrito en una cláusula",
      "clausulas/precio.liquid",
      "negocio.precio",
      "negocio.presio",
      /presio/,
    ],
    ["una cláusula sin fuente", "clausulas/precio.liquid", "fuente:", "origen:", /precio\.liquid/],
    [
      "un papel que no existe",
      "actos/compraventa/acto.yaml",
      "cada: transferente, si",
      "cada: vendedor, si",
      /vendedor/,
    ],
    [
      "un papel de menores que no existe",
      "actos/donacion/acto.yaml",
      "menores: [adquirente]",
      "menores: [hijo]",
      /papel hijo/,
    ],
    [
      "un título que no cabe en un renglón",
      "actos/compraventa/acto.yaml",
      "nombre: Compraventa",
      `nombre: ${"Compraventa ".repeat(4)}`,
      /50/,
    ],
    [
      "un acto a la vez disponible y no disponible",
      "no-disponibles.yaml",
      "",
      "compraventa: { nombre: Otra, familia: Compraventas }\n",
      /compraventa/,
    ],
    ["una medición que no está", "fiabilidad.yaml", "medicion: null", "medicion: nada.json", /nada\.json/],
    [
      "activar un documento que no existe",
      "fiabilidad.yaml",
      "automatica: []",
      "automatica: [cedula]",
      /cedula/,
    ],
  ])("%s", (_, archivo, antes, despues, mensaje) => {
    expect(con(archivo, antes, despues)).toThrow(mensaje);
  });
});

test.each([
  ["CERTIFICADO DE TRADICIÓN Y LIBERTAD", "certificado-tradicion"],
  ["CERTIFICADO DE EXISTENCIA Y REPRESENTACIÓN LEGAL", "existencia-representacion"],
  ["PAZ Y SALVO MUNICIPAL", "paz-y-salvo-municipal"],
  ["PAZ Y SALVO PREDIAL", "paz-y-salvo-municipal"],
  ["IMPUESTO PREDIAL UNIFICADO", "predial"],
  ["PAZ Y SALVO DE ADMINISTRACIÓN", "paz-y-salvo-administracion"],
  ["CARTA DE APROBACIÓN DE CRÉDITO", "carta-banco"],
  ["CANCELACIÓN DE CRÉDITO HIPOTECARIO", "cancelacion-banco"],
  ["PODER ESPECIAL", "poder"],
  ["PROMESA DE COMPRAVENTA", "promesa-compraventa"],
  ["ESCRITURA PÚBLICA", "escritura-anterior"],
])("solo un tipo reconoce «%s»", (titulo, tipo) => {
  const tipos = Object.entries(catalogo.documentos).flatMap(([id, d]) => (d.ancla.test(titulo) ? [id] : []));
  expect(tipos).toEqual([tipo]);
});

describe("efectoDe", () => {
  test.each([
    ["0125", "COMPRAVENTA", "transfiere"],
    ["0125", "MODO DE ADQUISICIÓN: COMPRAVENTA ESTE Y OTRO", "transfiere"],
    ["0427", "embargo ejecutivo con accion personal", "embargo"],
    ["0125", "COMPRAVENTA PARCIAL", null],
    ["0125", "HIPOTECA", null],
    ["9999", "COMPRAVENTA", null],
    ["0125", "COMPRAVENTA DE CUOTA", "pregunta"],
    ["0125", "COMPRAVENTA 50%", "pregunta"],
    ["0138", "DONACION DE LA NUDA PROPIEDAD", "pregunta"],
    ["0843", "CANCELACION POR VOLUNTAD DE LAS PARTES PARCIAL DE HIPOTECA", "cancela-parcial"],
    ["0843", "CANCELACION POR VOLUNTAD DE LAS PARTES DE USUFRUCTO", "cancela"],
    ["0901", "ACLARACION", "pregunta"],
  ])("%s %s → %s", (codigo, nombre, efecto) => {
    expect(efectoDe(catalogo, codigo, nombre)).toBe(efecto);
  });
});
