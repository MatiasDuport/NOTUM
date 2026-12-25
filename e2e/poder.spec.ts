import { cabe, cargar, entrar, expect, nueva, paso, piezas, sinFallasDeAccesibilidad, test } from "./base.ts";

test("un poder especial con una sola cédula, y las facultades redactadas con IA @telefono", async ({
  page,
  sitio,
}) => {
  const { correo } = await sitio.notaria();
  await entrar(page, sitio, correo);
  await nueva(page, "poder especial");
  await cargar(page, (await piezas(36, (t) => t === "identidad")).slice(0, 1));
  const pregunta = page.getByRole("article").getByRole("heading").first();
  const campo = page.getByRole("article").getByRole("textbox");
  const guardar = page.getByRole("button", { name: "Guardar", exact: true });

  await expect(page.getByRole("status").first()).toHaveText(/^Falta/);
  await paso(page, "Preguntas").click();
  // La única cédula es la de quien da el poder: no se pregunta quién es.
  await expect(pregunta).toHaveText(/estado civil/);
  const respuestas: [RegExp, string][] = [
    [/asunto del poder/, "la venta de un vehículo"],
    [/nombre/, "Darío Peña Ejemplo"],
    [/estado civil/, "soltero"],
    [/domicilio/, "Cali"],
  ];
  const estado = page.getByRole("status").first();
  await expect(estado).toHaveText(/^Falta/);
  for (let n = 0; n < 12 && /^Falta/.test((await estado.textContent()) ?? ""); n++) {
    const texto = (await pregunta.textContent()) ?? "";
    if (/apoderado o apoderados/.test(texto)) {
      // Un poder siempre se da a alguien.
      await expect(page.getByRole("button", { name: "No hay" })).toHaveCount(0);
      await guardar.click();
      await expect(page.getByText("Di al menos uno.")).toBeVisible();
      await campo.fill("CC 79.111.222");
      await guardar.click();
    } else if (/facultades/.test(texto)) {
      sitio.control.redaccion = "1. Vender el vehículo.\n2. Recibir el precio.";
      await campo.fill("que venda el vehículo y reciba la plata");
      await page.getByRole("button", { name: "Redactar con IA" }).click();
      await expect(campo).toHaveValue(sitio.control.redaccion);
      await cabe(page);
      await sinFallasDeAccesibilidad(page);
      await guardar.click();
    } else if (/inmueble|sustituir/.test(texto)) {
      await page.getByRole("article").getByRole("button", { name: "No", exact: true }).click();
    } else {
      const r = respuestas.find(([patron]) => patron.test(texto));
      if (!r) throw new Error(`Sin respuesta para: ${texto}`);
      const opcion = page.getByRole("article").getByRole("button", { name: new RegExp(`^${r[1]}`, "i") });
      if (await opcion.count()) await opcion.first().click();
      else {
        await campo.fill(r[1]);
        await guardar.click();
      }
    }
    await expect(pregunta.filter({ hasText: texto })).toHaveCount(0);
  }
  await expect(estado).toHaveText("Lista para descargar");
  await expect(page.locator(".papel").getByText("Recibir el precio.")).toBeVisible();
});
