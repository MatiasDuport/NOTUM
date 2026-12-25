import { fork } from "node:child_process";
import { deflateSync } from "node:zlib";
import sharp from "sharp";
import { expect, test, vi } from "vitest";
import { abrirArchivo, nitidez } from "./paginas.ts";

vi.mock("node:child_process", { spy: true });

const hoja = () => sharp({ create: { width: 300, height: 200, channels: 3, background: "#fff" } });

test("rechaza lo que no puede leer y dice por qué", async () => {
  const pdf = (contenido: Buffer) => abrirArchivo({ clase: "pdf", contenido });
  await expect(pdf(Buffer.from("%PDF-1.4 basura"))).rejects.toMatchObject({ motivo: "danado" });
  await expect(pdf(Buffer.alloc(50 * 1024 * 1024 + 1))).rejects.toMatchObject({ motivo: "tamano" });
  const fotos = (contenidos: Buffer[]) => abrirArchivo({ clase: "fotos", contenidos });
  await expect(fotos([Buffer.from("no es una foto")])).rejects.toMatchObject({ motivo: "formato" });
  await expect(fotos([await hoja().webp().toBuffer()])).rejects.toMatchObject({ motivo: "formato" });
  await expect(fotos(Array(13).fill(await hoja().png().toBuffer()))).rejects.toMatchObject({
    motivo: "cantidad",
  });
});

test("endereza la foto según la orientación que guardó el teléfono", async () => {
  const girada = await hoja().withMetadata({ orientation: 6 }).jpeg().toBuffer();
  const { paginas, cerrar } = await abrirArchivo({ clase: "fotos", contenidos: [girada] });
  const { width, height } = await sharp((await paginas[0]?.imagen())?.jpeg).metadata();
  expect(height).toBeGreaterThan(width);
  await cerrar();
});

/** Un PDF mínimo cuyas páginas comparten el mismo contenido comprimido. */
function pdfCon(contenido: string, paginas: number): Buffer {
  const z = deflateSync(contenido);
  const hojas = Array.from({ length: paginas }, (_, i) => i + 4);
  const objetos = [
    "<</Type/Catalog/Pages 2 0 R>>",
    `<</Type/Pages/Count ${paginas}/Kids[${hojas.map((n) => `${n} 0 R`).join(" ")}]>>`,
    Buffer.concat([
      Buffer.from(`<</Length ${z.length}/Filter/FlateDecode>>stream\n`),
      z,
      Buffer.from("\nendstream"),
    ]),
    ...hojas.map(
      () =>
        "<</Type/Page/Parent 2 0 R/MediaBox[0 0 612 792]/Contents 3 0 R/Resources<</Font<</F<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>>>>>>>",
    ),
  ];
  return Buffer.concat([
    Buffer.from("%PDF-1.4\n"),
    ...objetos.flatMap((o, i) => [
      Buffer.from(`${i + 1} 0 obj\n`),
      Buffer.from(o),
      Buffer.from("\nendobj\n"),
    ]),
    Buffer.from(`trailer<</Size ${objetos.length + 1}/Root 1 0 R>>\n%%EOF`),
  ]);
}

test("un PDF que al abrirse agota la memoria se rechaza sin tumbar ni congelar el servicio", async () => {
  const texto = "BT /F 12 Tf (el texto visible de un documento cualquiera) Tj ET\n";
  const contenido = texto + "0 0 m 9 9 l S\n".repeat(1_500_000);
  let [ultimo, peor] = [performance.now(), 0];
  const reloj = setInterval(() => {
    peor = Math.max(peor, performance.now() - ultimo);
    ultimo = performance.now();
  }, 20);
  const pdf = pdfCon(contenido, 20);
  expect(pdf.length).toBeLessThan(100_000);
  ultimo = performance.now();
  peor = 0;
  await expect(abrirArchivo({ clase: "pdf", contenido: pdf })).rejects.toMatchObject({ motivo: "pesado" });
  clearInterval(reloj);
  expect(peor).toBeLessThan(1500);
  const { paginas, cerrar } = await abrirArchivo({ clase: "pdf", contenido: pdfCon(texto, 2) });
  expect(paginas.map((p) => p.texto?.trim())).toEqual(
    Array(2).fill("el texto visible de un documento cualquiera"),
  );
  await cerrar();
}, 90_000);

test("muchos PDF a la vez esperan turno antes de abrir su proceso", async () => {
  const pdf = pdfCon("BT /F 12 Tf (el texto visible de un documento cualquiera) Tj ET", 1);
  vi.mocked(fork).mockClear();
  const todos = Array.from({ length: 7 }, async () => {
    const { paginas, cerrar } = await abrirArchivo({ clase: "pdf", contenido: pdf });
    await cerrar();
    return paginas.length;
  });
  await new Promise(setImmediate);
  expect(fork).toHaveBeenCalledTimes(3);
  expect(await Promise.all(todos)).toEqual(Array(7).fill(1));
  expect(fork).toHaveBeenCalledTimes(7);
}, 30_000);

test("una foto con demasiados píxeles se rechaza al subirla, por poco que pese", async () => {
  const foto = await sharp({ create: { width: 16_000, height: 16_000, channels: 3, background: "#fff" } })
    .png()
    .toBuffer();
  await expect(abrirArchivo({ clase: "fotos", contenidos: [foto] })).rejects.toMatchObject({
    motivo: "pixeles",
  });
  await expect(nitidez(foto)).rejects.toThrow();
});
