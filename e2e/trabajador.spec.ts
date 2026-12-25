import { readFile } from "node:fs/promises";
import type { Download, Page } from "@playwright/test";
import { cargarCatalogo } from "#sdk/catalogo.ts";
import {
  abrirDatos,
  cabe,
  cargar,
  contestarRecibo,
  entrar,
  expect,
  nueva,
  paso,
  piezas,
  sinFallasDeAccesibilidad,
  test,
} from "./base.ts";

const estado = (page: Page) => page.getByRole("status").first();
const archivo = (page: Page, nombre: string) => page.getByRole("paragraph").filter({ hasText: nombre });
const pregunta = (page: Page) => page.getByRole("article").getByRole("heading").first();
const cabecera = async (d: Download) => (await readFile(await d.path())).subarray(0, 4).toString("latin1");

test("un expediente sin dudas solo pregunta qué se ha pagado, llega a la minuta y se descarga @telefono", async ({
  page,
  sitio,
}) => {
  const { correo } = await sitio.notaria();
  await entrar(page, sitio, correo);
  await sinFallasDeAccesibilidad(page);
  await nueva(page, "venta urbano");
  await expect(estado(page)).toHaveText("Carga los documentos para empezar");
  await cabe(page);
  await sinFallasDeAccesibilidad(page);

  await cargar(page, await piezas(55));
  await contestarRecibo(page);
  await expect(estado(page)).toHaveText("Lista para descargar");
  // Con la última respuesta, la minuta se abre sola.
  await expect(paso(page, "Minuta")).toHaveAttribute("data-state", "active");
  await expect(page.getByText("PRIMERA.").first()).toBeVisible();
  await cabe(page);
  await sinFallasDeAccesibilidad(page);

  for (const [boton, firma] of [
    ["Descargar en Word", "PK\u0003\u0004"],
    ["Descargar en PDF", "%PDF"],
  ] as const) {
    const baja = page.waitForEvent("download");
    await page.getByRole("button", { name: boton }).click();
    expect(await cabecera(await baja)).toBe(firma);
  }

  await abrirDatos(page);
  await cabe(page);
  await sinFallasDeAccesibilidad(page);
  await page
    .getByRole("button", { name: /página 1/ })
    .first()
    .click();
  await expect(page.getByRole("dialog").getByRole("img")).toBeVisible();
});

test("la tarifa pide lo que le falta y da el total sin frenar la minuta @telefono", async ({
  page,
  sitio,
}) => {
  const { correo } = await sitio.notaria();
  await entrar(page, sitio, correo);
  await nueva(page, "venta urbano");
  await cargar(page, await piezas(55));
  await contestarRecibo(page);
  await expect(estado(page)).toHaveText("Lista para descargar");
  await page.getByRole("tab", { name: "Tarifa" }).click();
  const total = page.getByRole("row", { name: /^Total estimado/ });
  await expect(total).toContainText("Falta un dato");
  await cabe(page);
  await sinFallasDeAccesibilidad(page);
  await page.getByRole("button", { name: "No", exact: true }).click();
  await expect(total).toContainText(/\$ \d/);
  // Responder para la tarifa no abre preguntas nuevas ni cambia la pestaña.
  await expect(estado(page)).toHaveText("Lista para descargar");
  await expect(page.getByRole("tab", { name: "Tarifa" })).toHaveAttribute("data-state", "active");
  await cabe(page);
  await sinFallasDeAccesibilidad(page);
});

test("en modo asistido basta un clic por documento @telefono", async ({ page, asistido }) => {
  const { correo } = await asistido.notaria();
  await entrar(page, asistido, correo);
  await nueva(page, "venta urbano");
  await cargar(page, await piezas(55));
  await expect(page.getByText("8 archivos", { exact: true })).toBeVisible();
  await expect(estado(page)).toHaveText(/Faltan \d+ respuestas/);
  await contestarRecibo(page);
  await expect(page.getByRole("article").getByRole("img")).toBeVisible();
  await cabe(page);
  await sinFallasDeAccesibilidad(page);
  const faltan = async () => Number(/Faltan? (\d+)/.exec((await estado(page).textContent()) ?? "")?.[1] ?? 0);
  let clics = 0;
  for (let n = await faltan(); n > 0; n = await faltan()) {
    await expect(pregunta(page)).toHaveText(/^Confirma/);
    // Se abre desde arriba: los datos se ven antes que el botón, y un Enter de más no los aprueba.
    await expect(pregunta(page)).toBeInViewport();
    const bien = page.getByRole("button", { name: /^(Todo está bien|Está bien)$/ });
    await expect(bien).not.toBeFocused();
    const imagen = page.getByRole("article").getByRole("img");
    if (await imagen.count()) await expect(imagen).toBeInViewport();
    await bien.click();
    clics++;
    await expect.poll(faltan).toBeLessThan(n);
  }
  await expect(estado(page)).toHaveText("Lista para descargar");
  // Ocho documentos y quién es quién.
  expect(clics).toBeLessThanOrEqual(9);
});

test("lo que falta se responde con el teclado", async ({ page, sitio }) => {
  const { correo } = await sitio.notaria();
  await entrar(page, sitio, correo);
  await nueva(page, "venta urbano");
  await cargar(page, await piezas(55, (t) => t !== "promesa-compraventa"));
  await expect(estado(page)).toHaveText(/Faltan? \d+ respuestas?/);
  await paso(page, "Preguntas").click();
  await expect(pregunta(page)).toBeVisible();
  await page.getByText("Ver todas las preguntas").click();
  await sinFallasDeAccesibilidad(page);

  // Sin la promesa, quién compra y el precio los dice una persona.
  await page.getByRole("button", { name: /quién o qué es.*comprador/i }).click();
  await page.getByRole("button", { name: "Agregar una persona" }).click();
  await page.getByLabel("Documento", { exact: true }).fill("no sé");
  await page.getByLabel("Nombre completo").fill("COMPRADORA FICTICIA DE PRUEBA");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("alert")).toContainText("CC 1.234.567");
  await page.getByLabel("Documento", { exact: true }).fill("cc 1.234.567");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("button", { name: /quién o qué es.*comprador/i })).toHaveCount(0);

  await page
    .getByRole("navigation", { name: "Todas las preguntas" })
    .getByRole("button", { name: "Falta: precio." })
    .click();
  const precio = page.getByLabel("Precio", { exact: true });
  await expect(precio).toBeFocused();
  await precio.fill("250.000.000");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("button", { name: "Falta: precio." })).toHaveCount(0);
  await paso(page, "Minuta").click();
  await expect(page.getByText(/DOSCIENTOS CINCUENTA MILLONES/i).first()).toBeVisible();
  await expect(page.locator(".papel").getByText("COMPRADORA FICTICIA DE PRUEBA").first()).toBeVisible();
});

test("una cláusula editada se conserva y avisa si cambia un dato", async ({ page, sitio }) => {
  const { correo } = await sitio.notaria();
  await entrar(page, sitio, correo);
  await nueva(page, "venta urbano");
  await cargar(page, await piezas(55));
  await contestarRecibo(page);
  await expect(estado(page)).toHaveText("Lista para descargar");

  const precio = page.locator(".papel p", { hasText: "precio" }).first();
  await precio.hover();
  const clausula = page.locator(".papel .group", { hasText: "El precio" }).first();
  await clausula.hover();
  await clausula.getByRole("button", { name: /^Editar/ }).click();
  const editor = page.locator(".papel [contenteditable=true]");
  await expect(editor).toBeFocused();
  await page.keyboard.type(" TEXTO PROPIO DE LA PRUEBA");
  await sinFallasDeAccesibilidad(page);
  // Salir de la cláusula la guarda.
  await paso(page, "Documentos").click();
  await paso(page, "Minuta").click();
  await expect(page.getByText("TEXTO PROPIO DE LA PRUEBA")).toBeVisible();
  await expect(estado(page)).toHaveText("Lista para descargar");

  await page.getByRole("button", { name: "Corregir Precio", exact: true }).click();
  // El dato que se mira queda marcado en la minuta.
  await expect(page.locator(".papel mark").first()).toBeInViewport();
  await page.getByRole("button", { name: "Corregir Forma de pago", exact: true }).click();
  await page.getByLabel("Forma de pago", { exact: true }).fill("de contado, a la firma");
  await page.keyboard.press("Enter");
  await expect(estado(page)).toHaveText("Hay 1 cláusula por revisar");
  await expect(page.getByRole("button", { name: "Descargar en Word" })).toHaveCount(0);
  await sinFallasDeAccesibilidad(page);
  await page.getByRole("button", { name: "Conservar mi texto" }).click();
  await expect(estado(page)).toHaveText("Lista para descargar");
  await expect(page.getByText("TEXTO PROPIO DE LA PRUEBA")).toBeVisible();
});

test("las fotos del teléfono aparecen en el PC sin perder lo escrito", async ({ page, browser, sitio }) => {
  const { correo } = await sitio.notaria();
  await entrar(page, sitio, correo);
  await nueva(page, "venta urbano");
  const todas = await piezas(55);
  await cargar(page, todas.slice(0, 1));
  await expect(archivo(page, todas[0]?.name ?? "")).toBeVisible();
  await abrirDatos(page);
  await page.getByLabel("Agregar un dato", { exact: true }).selectOption({ label: "Forma de pago" });
  await page.getByLabel("Forma de pago", { exact: true }).fill("de contado, a la fi");

  const otro = await browser.newContext({ viewport: { width: 375, height: 740 } });
  const telefono = await otro.newPage();
  await entrar(telefono, sitio, correo);
  await telefono.goto(page.url());
  await paso(telefono, "Documentos").click();
  await telefono.getByLabel("Tomar foto").setInputFiles([todas[1] as never]);
  await telefono.getByLabel("Tomar foto").setInputFiles([todas[2] as never]);
  await expect(telefono.getByRole("img", { name: /^Foto/ })).toHaveCount(2);
  // Cambiar de paso no pierde las fotos sin enviar.
  await paso(telefono, "Minuta").click();
  await paso(telefono, "Documentos").click();
  await telefono.getByRole("button", { name: "Leer 2 fotos" }).click();
  await expect(telefono.getByText("2 archivos", { exact: true })).toBeVisible();

  // Llegan al paso Documentos mientras aquí se mira la minuta.
  await expect(
    page.getByRole("listitem", { includeHidden: true }).filter({ hasText: "2 fotos" }),
  ).toHaveCount(1);
  await expect(page.getByLabel("Forma de pago", { exact: true })).toHaveValue("de contado, a la fi");
  await otro.close();
});

test("terminar de leer no aparta de las fotos sin enviar", async ({ page, sitio }) => {
  const { correo } = await sitio.notaria();
  await entrar(page, sitio, correo);
  await nueva(page, "venta urbano");
  const todas = await piezas(55);
  await page.getByLabel("Tomar foto").setInputFiles([todas[0] as never]);
  await cargar(page, todas);
  await expect(estado(page)).toHaveText(/Falta 1 respuesta/);
  await expect(page.getByRole("img", { name: /^Foto/ })).toBeVisible();
  await page.getByRole("button", { name: "Responder" }).click();
  await expect(paso(page, "Preguntas")).toHaveAttribute("data-state", "active");
});

test("dos personas en la misma solicitud: la segunda ve el aviso y no pisa el cambio", async ({
  page,
  sitio,
}) => {
  const { correo } = await sitio.notaria();
  await entrar(page, sitio, correo);
  await nueva(page, "venta urbano");
  const id = page.url().split("/").at(-1);
  await page.getByRole("button", { name: "Agregar otro acto" }).click();
  const casilla = page.getByRole("checkbox", { name: /Hipoteca abierta/ });
  await expect(casilla).toBeEnabled();
  // Otra persona cambia la solicitud justo antes.
  const ajeno = await page.request.post(`${sitio.url}/api/solicitudes/${id}/cambios`, {
    headers: { origin: sitio.url },
    data: {
      version: 0,
      cambio: { tipo: "responder", entidad: "negocio", campo: "negocio.precio", valores: ["100000000"] },
    },
  });
  expect(ajeno.status()).toBe(200);
  await casilla.click();
  await expect(page.getByRole("alert")).toContainText("Otra persona cambió esta solicitud");
  await casilla.click();
  await expect(casilla).toBeChecked();
  await expect(page.getByRole("alert")).toHaveCount(0);
});

test("cada minuta ofrece solo los actos que admite y salen los que elige la persona @telefono", async ({
  page,
  sitio,
}) => {
  const { actos } = cargarCatalogo();
  const nombres = (ids: string[]) => ids.map((id) => actos[id]?.nombre ?? "").sort();
  const { correo } = await sitio.notaria();
  await entrar(page, sitio, correo);
  await nueva(page, "venta urbano");
  const casillas = page.getByRole("group", { name: "Actos de esta minuta" }).getByRole("checkbox");
  await expect(casillas).toHaveCount(0);
  await page.getByRole("button", { name: "Agregar otro acto" }).click();
  const ofrecidos = (actos.compraventa?.admite ?? []).map((id) => actos[id]);
  await expect(casillas).toHaveCount(ofrecidos.length);
  for (const a of ofrecidos)
    await expect(page.getByRole("checkbox", { name: a?.nombre ?? "" })).toBeVisible();
  await cabe(page);
  await sinFallasDeAccesibilidad(page);

  const elegir = (id: string) => page.getByRole("checkbox", { name: actos[id]?.nombre ?? "" }).click();
  const titulos = async () => {
    await paso(page, "Minuta").click();
    const texto = (await page.locator(".papel").innerText()).split("\n").map((l) => l.trim());
    await paso(page, "Documentos").click();
    return nombres(Object.keys(actos)).filter((n) => texto.includes(n.toLocaleUpperCase("es")));
  };
  await elegir("hipoteca-cerrada");
  await expect(casillas.and(page.locator(":checked"))).toHaveCount(1);
  await elegir("cancelacion-hipoteca");
  await expect(casillas.and(page.locator(":checked"))).toHaveCount(2);
  await expect.poll(titulos).toEqual(nombres(["compraventa", "hipoteca-cerrada", "cancelacion-hipoteca"]));
  await elegir("hipoteca-cerrada");
  await expect.poll(titulos).toEqual(nombres(["compraventa", "cancelacion-hipoteca"]));

  // Un testamento va solo: no se ofrece agregar nada.
  await page.goto(sitio.url);
  await nueva(page, "testamento abierto");
  await expect(casillas).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Agregar otro acto" })).toHaveCount(0);
});

test("cambiar el tipo conserva los archivos y desmarca lo que no admite, con aviso", async ({
  page,
  sitio,
}) => {
  const { correo } = await sitio.notaria();
  await entrar(page, sitio, correo);
  await nueva(page, "venta urbano");
  const [una] = await piezas(55, (t) => t === "predial");
  await cargar(page, [una as never]);
  await page.getByRole("button", { name: "Agregar otro acto" }).click();
  const patrimonio = page.getByRole("checkbox", { name: /^Patrimonio de familia/ });
  await patrimonio.click();
  await expect(patrimonio).toBeChecked();
  // Ya leído, el archivo muestra otro menú: el de qué documento es.
  await expect(page.getByLabel(/^Qué documento es/)).toBeVisible();
  await page.getByRole("button", { name: /Tipo de minuta/ }).click();
  await page.getByPlaceholder(/^Busca:/).fill("cancelacion hipoteca");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("alert")).toContainText("la nueva minuta no lo admite");
  await expect(archivo(page, una?.name ?? "")).toBeVisible();
  await expect(page.getByRole("button", { name: /Tipo de minuta: Cancelación/ })).toBeVisible();
});

test("un archivo que no se pudo leer se llena a mano", async ({ page, sitio }) => {
  const { correo } = await sitio.notaria();
  await entrar(page, sitio, correo);
  await nueva(page, "venta urbano");
  sitio.control.antes = () => {
    throw Object.assign(new Error("clave mala"), { status: 401 });
  };
  try {
    await cargar(page, await piezas(55, (t) => t === "predial"));
    await expect(page.getByText("No se pudo leer", { exact: true })).toBeVisible();
  } finally {
    sitio.control.antes = undefined as never;
  }
  await paso(page, "Preguntas").click();
  await page.getByLabel(/Qué documento es\?/).selectOption({ label: "Impuesto predial" });
  await sinFallasDeAccesibilidad(page);
  await page.getByLabel("Número del recibo predial").fill("12345");
  await page.getByRole("button", { name: "Usar estos datos" }).click();
  await expect(page.getByText("No se pudo leer", { exact: true })).toHaveCount(0);
});

test("lo que no sirve se rechaza al subirlo y dice qué hacer", async ({ page, sitio }) => {
  const { correo } = await sitio.notaria();
  await entrar(page, sitio, correo);
  await nueva(page, "venta urbano");
  await page
    .getByLabel("Elegir archivos")
    .setInputFiles([
      { name: "foto.heic", mimeType: "image/heic", buffer: Buffer.from("ftypheic no es una foto") },
    ]);
  await expect(page.getByRole("alert")).toContainText(/JPEG|PNG|foto/i);
  await page.getByRole("button", { name: "Descartar" }).click();
  await expect(page.getByRole("alert")).toHaveCount(0);
});

test("buscar, abrir y borrar una solicitud", async ({ page, sitio }) => {
  const { correo } = await sitio.notaria();
  await entrar(page, sitio, correo);
  await expect(page.getByText("Todavía no hay solicitudes")).toBeVisible();
  await nueva(page, "venta urbano");
  await page.getByRole("link", { name: "Solicitudes" }).click();
  const buscador = page.getByRole("searchbox", { name: /una solicitud$/ });
  await buscador.fill("no existe esto");
  await expect(page.getByText("Ninguna solicitud coincide")).toBeVisible();
  await buscador.fill("compraventa");
  await page.getByRole("link", { name: /Compraventa/ }).click();
  await page.getByRole("button", { name: "Más opciones" }).click();
  await page.getByRole("menuitem", { name: "Borrar la solicitud" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Borrar la solicitud" }).click();
  await expect(page.getByText("Todavía no hay solicitudes")).toBeVisible();
});

test("las minutas se encuentran por categoría y las que no se pueden hacer dicen por qué @telefono", async ({
  page,
  sitio,
}) => {
  const { correo } = await sitio.notaria();
  await entrar(page, sitio, correo);
  // Sin frecuentes todavía, las categorías están a la vista.
  await page.getByRole("button", { name: /^Hipotecas y cancelaciones/ }).click();
  await expect(page.getByText("No disponible")).toHaveCount(0);
  await page.getByRole("button", { name: "Ver las que no se pueden hacer y por qué" }).click();
  await expect(page.getByText(/se cede con una nota al pie/)).toBeVisible();
  await cabe(page);
  await sinFallasDeAccesibilidad(page);
  await page.getByRole("button", { name: "Cancelación de hipoteca", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Cancelación de hipoteca" })).toBeVisible();
});
