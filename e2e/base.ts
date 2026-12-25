import type { AddressInfo } from "node:net";
import AxeBuilder from "@axe-core/playwright";
import { test as base, expect, type Page } from "@playwright/test";
import { cargarCatalogo } from "#sdk/catalogo.ts";
import { expediente } from "../evals/expediente.ts";
import { CLAVE, enUnaFoto, foto, type Servidor, servidorDePrueba } from "../evals/servidor.ts";

export { expect };

type Sitio = Servidor & { url: string };
const abrir = async (op: Parameters<typeof servidorDePrueba>[0]): Promise<Sitio> => {
  const s = await servidorDePrueba(op);
  await s.app.listen({ port: 0, host: "127.0.0.1" });
  const { port } = s.app.server.address() as AddressInfo;
  // `localhost`: el navegador lo trata como seguro y acepta la cookie sin HTTPS.
  return Object.assign(s, { url: `http://localhost:${port}` });
};

export const test = base.extend<object, { sitio: Sitio; asistido: Sitio }>({
  /** Con la automatización demostrada. */
  sitio: [
    // biome-ignore lint/correctness/noEmptyPattern: Playwright exige desestructurar aquí.
    async ({}, use) => {
      const s = await abrir({});
      await use(s);
      await s.cerrar();
    },
    { scope: "worker" },
  ],
  /** Como sale hoy: cada documento se confirma con un clic. */
  asistido: [
    // biome-ignore lint/correctness/noEmptyPattern: igual.
    async ({}, use) => {
      const s = await abrir({ catalogo: cargarCatalogo() });
      await use(s);
      await s.cerrar();
    },
    { scope: "worker" },
  ],
});

export async function entrar(page: Page, s: Sitio, correo: string): Promise<void> {
  await page.goto(s.url);
  await page.getByLabel("Correo").fill(correo);
  await page.getByLabel("Contraseña").fill(CLAVE);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByRole("button", { name: "Salir" })).toBeVisible();
}

export async function nueva(page: Page, tipo: string): Promise<void> {
  await page.getByRole("searchbox", { name: /^Tipo de minuta/ }).fill(tipo);
  // Con el catálogo cargado aparecen las que coinciden.
  await expect(page.getByRole("heading", { name: "Empezar una minuta" })).toBeVisible();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/solicitudes\//);
}

/** Uno de los tres pasos de una solicitud. */
export const paso = (page: Page, nombre: "Documentos" | "Preguntas" | "Minuta") =>
  page.getByRole("tablist", { name: "Pasos" }).getByRole("tab", { name: nombre });

/** Lo único que un expediente sin dudas pregunta en una venta. */
export async function contestarRecibo(page: Page): Promise<void> {
  await expect(page.getByRole("status").first()).toHaveText(/Faltan? \d+ respuestas?/);
  await paso(page, "Preguntas").click();
  const nada = page.getByRole("button", { name: "Todavía nada" });
  await nada.click();
  await expect(nada).toHaveCount(0);
}

/** Abre los datos, junto a la minuta. En el teléfono empiezan cerrados. */
export async function abrirDatos(page: Page): Promise<void> {
  await paso(page, "Minuta").click();
  const datos = page.locator("details", { hasText: "De dónde salió cada uno" });
  if ((await datos.getAttribute("open")) === null) await datos.locator("summary").click();
}

/** Las piezas de un expediente ficticio, cada una en su foto. */
export async function piezas(semilla: number, cuales = (_tipo: string) => true) {
  const suyas = expediente(semilla).piezas.filter((p) => cuales(p.verdad.tipo));
  return Promise.all(
    suyas.map(async ({ verdad }, i) => ({
      name: `${verdad.tipo}-${i}.jpg`,
      mimeType: "image/jpeg",
      buffer: await foto(`${semilla} ${i} ${verdad.tipo}`, [enUnaFoto(verdad)]),
    })),
  );
}
type Pieza = Awaited<ReturnType<typeof piezas>>[number];

/** Cada foto por separado, como si fueran varios archivos. */
export async function cargar(page: Page, fotos: Pieza[]): Promise<void> {
  for (const f of fotos) await page.getByLabel("Elegir archivos").setInputFiles([f]);
}

export async function sinFallasDeAccesibilidad(page: Page): Promise<void> {
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(
    violations
      .filter((v) => v.impact === "serious" || v.impact === "critical")
      .map((v) => `${v.id}: ${v.nodes.map((n) => n.html.slice(0, 160)).join(" | ")}`),
  ).toEqual([]);
}
/** Nada se sale de la pantalla a lo ancho. */
export async function cabe(page: Page): Promise<void> {
  const sobran = await page.evaluate(
    `(() => { const ancho = document.documentElement.clientWidth;
      return document.documentElement.scrollWidth <= ancho ? [] :
        [...document.querySelectorAll("body *")].filter((e) => e.getBoundingClientRect().right > ancho + 0.5)
          .map((e) => e.outerHTML.slice(0, 120)); })()`,
  );
  expect(sobran).toEqual([]);
}
