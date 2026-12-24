import { randomBytes } from "node:crypto";
import { expect, test } from "vitest";
import { cifrar, descifrar } from "./cifrado.ts";
import { leerConfig } from "./config.ts";
import { sanear } from "./errores.ts";
import { codigoTotp, pasoTotp, secretoTotp, verificarTotp } from "./totp.ts";

test("lo cifrado solo se abre con su llave y para su dueño", () => {
  const llave = randomBytes(32);
  const c = cifrar("sk-secreto", llave, "notaria:1");
  expect(c).not.toContain("secreto");
  expect(cifrar("sk-secreto", llave, "notaria:1")).not.toBe(c);
  expect(descifrar(c, llave, "notaria:1")).toBe("sk-secreto");
  expect(() => descifrar(c, llave, "notaria:2")).toThrow();
  expect(() => descifrar(c, randomBytes(32), "notaria:1")).toThrow();
  expect(() => descifrar(`${c.slice(0, -2)}AA`, llave, "notaria:1")).toThrow();
});

test("códigos de RFC 6238", () => {
  const secreto = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ";
  // Apéndice B, con las seis últimas cifras.
  for (const [s, codigo] of [
    [59, "287082"],
    [1111111109, "081804"],
    [2000000000, "279037"],
  ] as const) {
    expect(codigoTotp(secreto, Math.floor(s / 30))).toBe(codigo);
    expect(verificarTotp(secreto, codigo, s * 1000)).toBe(Math.floor(s / 30));
    expect(verificarTotp(secreto, codigo, (s + 90) * 1000)).toBeNull();
  }
  expect(secretoTotp()).toMatch(/^[A-Z2-7]{32}$/);
  expect(verificarTotp(secreto, "", pasoTotp() * 30_000)).toBeNull();
});

test("un error saneado no lleva su mensaje ni los datos de la consulta", () => {
  const e = new Error("Failed query: insert … params: CC 1.234.567", { cause: { code: "23505" } });
  const s = sanear(e);
  expect(s).toMatchObject({ nombre: "Error", codigo: "23505" });
  expect(JSON.stringify(s)).not.toContain("1.234.567");
  expect(JSON.stringify(sanear("CC 1.234.567"))).not.toContain("1.234.567");
});

test("una configuración inválida nombra la variable, no su valor", () => {
  expect(() => leerConfig({ CLAVE_MAESTRA: "corta" })).toThrow(/DATABASE_URL.*CLAVE_MAESTRA/);
  expect(() => leerConfig({ CLAVE_MAESTRA: "corta" })).not.toThrow(/corta/);
  // Compose pasa vacío lo opcional que no se configuró.
  expect(() => leerConfig({ AVISO_PURGA: "" })).not.toThrow(/AVISO_PURGA/);
});
