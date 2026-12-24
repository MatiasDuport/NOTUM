// Casos dorados: cada acto trae los suyos en casos.yaml. Lo esperado se lee en casos/<nombre>.txt; si un cambio es
// correcto, se actualiza con `pnpm vitest run evals/casos -u` y se revisa el diff.
import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, test } from "vitest";
import { parse } from "yaml";
import { generateMinute } from "#sdk/generateMinute.ts";
import { validateCase } from "#sdk/validateCase.ts";
import { ordinales } from "#shared/minuta.ts";
import { armarCaso, automatico, type Definicion, NOTARIA } from "./casos.ts";

const catalogo = automatico();
const ACTOS = resolve("catalogo/actos");

describe.each(readdirSync(ACTOS))("%s", (acto) => {
  const casos: Record<string, Definicion> = parse(readFileSync(join(ACTOS, acto, "casos.yaml"), "utf8"));
  test("tiene al menos cuatro casos", () => expect(Object.keys(casos).length).toBeGreaterThanOrEqual(4));

  test.each(Object.entries(casos))("%s", async (nombre, definicion) => {
    const caso = armarCaso(definicion, catalogo);
    const pendientes = validateCase(caso, catalogo, NOTARIA);
    const minuta = generateMinute(caso, catalogo, NOTARIA);
    const orden = ordinales(minuta);
    const texto = minuta.map((b, i) => (orden[i] ? `${orden[i]}. ${b.base}` : b.base)).join("\n\n");
    const lista = pendientes.map((p) => `- ${p.efecto}: ${p.mensaje}`).join("\n") || "- Ninguno";
    await expect(`PENDIENTES\n${lista}\n\nMINUTA\n\n${texto}\n`).toMatchFileSnapshot(
      join(ACTOS, acto, "casos", `${nombre}.txt`),
    );
    // Sin nada que lo impida, no queda ningún hueco; con huecos, siempre algo lo impide.
    const bloqueado = pendientes.some((p) => p.efecto === "bloquea");
    if (texto.includes("[PENDIENTE")) expect(bloqueado).toBe(true);
  });
});
