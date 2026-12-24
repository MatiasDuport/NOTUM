import { expect, test } from "vitest";
import { Turnos } from "./turnos.ts";

test("nunca hay más tareas a la vez que turnos, y una que falla devuelve el suyo", async () => {
  const turnos = new Turnos(3);
  let ahora = 0;
  let maximo = 0;
  const tareas = Array.from({ length: 20 }, (_, i) =>
    turnos.usar(async () => {
      maximo = Math.max(maximo, ++ahora);
      await new Promise((r) => setTimeout(r, 1));
      ahora--;
      if (i % 4 === 0) throw new Error("falla");
      return i;
    }),
  );
  const hechas = await Promise.allSettled(tareas);
  expect(maximo).toBe(3);
  expect(turnos.ocioso).toBe(true);
  expect(hechas.filter((h) => h.status === "fulfilled")).toHaveLength(15);
});
