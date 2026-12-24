import sharp from "sharp";
import { expect, test } from "vitest";
import { abrirArchivo } from "./paginas.ts";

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
