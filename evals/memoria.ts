// Guarda en disco lo que Claude respondió a cada petición: al corregir el código se vuelve a medir sin pagar de nuevo.
// También limita cuántas peticiones salen a la vez: con más de las que caben en la conexión, se caen.
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { ClienteIA, Uso } from "#sdk/claude.ts";
import type { Turnos } from "#sdk/turnos.ts";

const CARPETA = join(import.meta.dirname, "memoria");
type Guardado = { respuesta: unknown; uso: Uso | null };

/** `ia` recibe dónde anotar lo que gastó cada petición; de memoria se anota lo que costó en su momento. */
export async function conMemoria(
  firma: string,
  ia: (registrar: (u: Uso) => void) => ClienteIA,
  registrar: (u: Uso, deMemoria: boolean) => void,
  turnos: Turnos,
): Promise<ClienteIA> {
  await mkdir(CARPETA, { recursive: true });
  // La misma petición repetida son lecturas distintas: cada una tiene su número.
  const veces = new Map<string, number>();
  return {
    async pedir<T>(p: Parameters<ClienteIA["pedir"]>[0]): Promise<T | null> {
      const base = createHash("sha256")
        .update(JSON.stringify([firma, p.operacion, p.sistema, p.contenido]))
        .digest("hex");
      const n = veces.get(base) ?? 0;
      veces.set(base, n + 1);
      const ruta = join(CARPETA, `${base.slice(0, 40)}-${n}.json`);
      const previo = await readFile(ruta, "utf8").then(
        (t) => JSON.parse(t) as Guardado,
        () => null,
      );
      if (previo) {
        if (previo.uso) registrar(previo.uso, true);
        return previo.respuesta as T | null;
      }
      return turnos.usar(async () => {
        let uso: Uso | null = null;
        const anotar = (u: Uso) => {
          uso = u;
          registrar(u, false);
        };
        const respuesta = (await ia(anotar).pedir(p)) as T | null;
        await writeFile(ruta, JSON.stringify({ respuesta, uso } satisfies Guardado));
        return respuesta;
      });
    },
  };
}
