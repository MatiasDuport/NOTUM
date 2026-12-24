import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

/** AES-256-GCM. `uso` ata el texto cifrado a su dueño: no sirve si se copia a otra fila. */
export function cifrar(texto: string, llave: Buffer, uso: string): string {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", llave, iv).setAAD(Buffer.from(uso));
  const cuerpo = Buffer.concat([c.update(texto, "utf8"), c.final()]);
  return `v1.${Buffer.concat([iv, c.getAuthTag(), cuerpo]).toString("base64url")}`;
}

export function descifrar(cifrado: string, llave: Buffer, uso: string): string {
  const [version, datos = ""] = cifrado.split(".");
  if (version !== "v1") throw new Error("Cifrado desconocido");
  const b = Buffer.from(datos, "base64url");
  const d = createDecipheriv("aes-256-gcm", llave, b.subarray(0, 12), { authTagLength: 16 })
    .setAAD(Buffer.from(uso))
    .setAuthTag(b.subarray(12, 28));
  return Buffer.concat([d.update(b.subarray(28)), d.final()]).toString("utf8");
}
