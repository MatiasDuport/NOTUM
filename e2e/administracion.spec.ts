import { eq } from "drizzle-orm";
import { usuarios } from "#db/schema.ts";
import { CLAVE } from "../evals/servidor.ts";
import { cabe, entrar, expect, sinFallasDeAccesibilidad, test } from "./base.ts";

test("el notario da acceso, la persona pone su contraseña, entra y se lo revocan @telefono", async ({
  page,
  browser,
  sitio,
}) => {
  const { id, correoNotario } = await sitio.notaria();
  await sitio.usuario("notario", id, `n-${id}@notum.test`);
  await entrar(page, sitio, `n-${id}@notum.test`);
  expect(correoNotario).toBeTruthy();
  await cabe(page);
  await sinFallasDeAccesibilidad(page);

  const correo = `nueva-${id}@notum.test`;
  await page.getByRole("button", { name: "Dar acceso" }).click();
  await page.getByLabel("Nombre").fill("Persona Nueva");
  await page.getByLabel("Correo").fill(correo);
  await page.getByRole("dialog").getByRole("button", { name: "Dar acceso" }).click();
  const enlace = await page.getByLabel("Enlace", { exact: true }).inputValue();
  expect(enlace).toMatch(/\/activar#.{20,}/);
  await sinFallasDeAccesibilidad(page);
  await page.getByRole("button", { name: "Cerrar" }).click();

  const otro = await browser.newContext();
  const suya = await otro.newPage();
  await suya.goto(enlace);
  await suya.getByLabel("Contraseña", { exact: true }).fill(CLAVE);
  await suya.getByLabel("Repítela").fill("otra distinta larga");
  await suya.getByRole("button", { name: "Guardar contraseña" }).click();
  await expect(suya.getByRole("alert")).toHaveText("Las dos contraseñas no son iguales.");
  await suya.getByLabel("Repítela").fill(CLAVE);
  await suya.getByRole("button", { name: "Guardar contraseña" }).click();
  await entrar(suya, sitio, correo);

  await page.getByRole("button", { name: "Quitar acceso a Persona Nueva" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Quitar acceso" }).click();
  await expect(page.getByText("Acceso revocado")).toBeVisible();
  await suya.reload();
  await expect(suya.getByRole("button", { name: "Entrar" })).toBeVisible();
  await otro.close();
});

test("quien desarrolla crea, configura, suspende y elimina una notaría", async ({ page, sitio }) => {
  const correo = `dev-${Date.now()}-${test.info().workerIndex}@notum.test`;
  await sitio.usuario("desarrollador", null, correo);
  await entrar(page, sitio, correo);
  const nombre = `Notaría ${Date.now()} del Círculo de Muestra`;
  await page.getByRole("button", { name: "Crear notaría" }).click();
  const d = page.getByRole("dialog");
  await d.getByLabel("Nombre, como va en la escritura").fill(nombre);
  await d.getByLabel("Municipio").fill("Cali");
  await d.getByLabel("Departamento").fill("Valle del Cauca");
  await d.getByLabel("Quién es notario").fill("Persona Ficticia");
  await d.getByLabel("Su cargo").fill("Notaria Primera");
  await d.getByLabel("Correo del notario").fill(`notario-${Date.now()}@notum.test`);
  await sinFallasDeAccesibilidad(page);
  await d.getByRole("button", { name: "Crear notaría" }).click();
  await expect(page.getByLabel("Enlace", { exact: true })).toHaveValue(/\/activar#/);
  await page.getByRole("button", { name: "Cerrar" }).click();

  const fila = page.getByRole("row", { name: new RegExp(nombre) });
  await expect(fila).toContainText("Sin API key");
  await sinFallasDeAccesibilidad(page);
  await fila.getByRole("button", { name: /^Administrar/ }).click();
  const panel = page.getByRole("region", { name: nombre });
  await panel.getByLabel("Trabajadores que puede tener").fill("7");
  await panel.getByRole("button", { name: "Guardar cambios" }).click();
  await expect(fila).toContainText("0 de 7");
  await sinFallasDeAccesibilidad(page);
  await panel.getByRole("button", { name: "Poner API key" }).click();
  await d.getByLabel(/API key de Claude/).fill("sk-clave-mala");
  await d.getByRole("button", { name: "Guardar API key" }).click();
  await expect(d.getByRole("alert")).toContainText("Anthropic no aceptó esa clave");
  await d.getByLabel(/API key de Claude/).fill("sk-clave-que-sirve");
  await d.getByRole("button", { name: "Guardar API key" }).click();
  await expect(fila).not.toContainText("Sin API key");

  await panel.getByRole("button", { name: /^Suspender/ }).click();
  await d.getByRole("button", { name: "Suspender" }).click();
  await expect(fila).toContainText("Suspendida");
  await panel.getByRole("button", { name: /^Reactivar/ }).click();
  await expect(fila).not.toContainText("Suspendida");

  await panel.getByRole("button", { name: /^Eliminar/ }).click();
  await d.getByLabel(/para confirmar/).fill("otra");
  await d.getByRole("button", { name: "Eliminar notaría" }).click();
  await expect(d.getByRole("alert")).toBeVisible();
  await d.getByLabel(/para confirmar/).fill(nombre);
  await d.getByRole("button", { name: "Eliminar notaría" }).click();
  await expect(fila).toHaveCount(0);

  await page.getByRole("tab", { name: "Catálogo" }).click();
  await page.getByLabel("Buscar un acto").fill("poder especial");
  await expect(page.getByRole("button", { name: "Retirar Poder especial" })).toBeVisible();
  // Lo retirado queda a la vista sin recordar su nombre. Un acto que no usa ninguna otra prueba.
  await page.getByLabel("Buscar un acto").fill("aeronave");
  await page.getByRole("button", { name: "Retirar Compraventa de aeronave" }).click();
  await page.getByLabel("Buscar un acto").fill("");
  const retirados = page.getByRole("region", { name: "Retirados" });
  const devolver = retirados.getByRole("button", { name: "Devolver Compraventa de aeronave" });
  await expect(devolver).toBeVisible();
  await sinFallasDeAccesibilidad(page);
  await page.screenshot({ path: "test-results/catalogo.png" });
  await devolver.click();
  await expect(devolver).toHaveCount(0);
  await sitio.servicios.bd.delete(usuarios).where(eq(usuarios.correo, correo));
});
