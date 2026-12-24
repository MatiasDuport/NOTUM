import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

const ALFABETO = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

/** 160 bits en base32, como los piden las aplicaciones de códigos. */
export const secretoTotp = (): string => Array.from(randomBytes(32), (b) => ALFABETO[b % 32]).join("");

function deBase32(s: string): Buffer {
  const bits = [...s].map((c) => ALFABETO.indexOf(c).toString(2).padStart(5, "0")).join("");
  return Buffer.from((bits.match(/.{8}/g) ?? []).map((b) => Number.parseInt(b, 2)));
}

/** RFC 6238: seis cifras que cambian cada 30 segundos. */
export function codigoTotp(secreto: string, paso: number): string {
  const cuenta = Buffer.alloc(8);
  cuenta.writeBigUInt64BE(BigInt(paso));
  const h = createHmac("sha1", deBase32(secreto)).update(cuenta).digest();
  const n = (h.readUInt32BE((h[19] as number) & 15) & 0x7fffffff) % 1_000_000;
  return String(n).padStart(6, "0");
}

export const pasoTotp = (ms = Date.now()): number => Math.floor(ms / 30_000);

/** El paso del código, o null si no es válido. Admite el anterior y el siguiente por relojes desfasados. */
export function verificarTotp(secreto: string, codigo: string, ahora = Date.now()): number | null {
  const dado = Buffer.from(codigo);
  for (const d of [0, -1, 1]) {
    const paso = pasoTotp(ahora) + d;
    const bueno = Buffer.from(codigoTotp(secreto, paso));
    if (dado.length === bueno.length && timingSafeEqual(dado, bueno)) return paso;
  }
  return null;
}
