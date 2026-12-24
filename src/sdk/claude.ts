import { createHash } from "node:crypto";
import { setTimeout } from "node:timers/promises";
import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import type { ContentBlockParam, Usage } from "@anthropic-ai/sdk/resources/messages";
import type { z } from "zod";

export const MODELO = "claude-haiku-5-5";
/** Desde aquí toda la petición cuesta cinco veces más. */
export const TOKENS_BARATOS = 100_000;
/** US$ por millón de tokens, con el recargo por procesar en Estados Unidos. Consultado el 2026-12-23. */
const PRECIO = { entrada: 0.1 * 1.1, salida: 0.5 * 1.1, largo: 5, guardar: 1.25, reusar: 0.1 };
/** Lo que Anthropic conserva las instrucciones ya procesadas desde su último uso; menos un margen. */
const CACHE_MS = 4.5 * 60_000;
/** Lo más que se espera por ese ahorro. */
const ESPERA_MS = 5000;

export type Uso = {
  operacion: string;
  /** Toda la entrada, también la que salió de la caché. */
  entrada: number;
  salida: number;
  /** US$ */
  costo: number;
  ms: number;
  resultado: "bien" | "rechazo" | "largo" | "forma" | "error";
};
export type Bloque = ContentBlockParam;
export type Peticion<T> = {
  operacion: string;
  sistema: string;
  contenido: Bloque[];
  esquema: z.ZodType<T>;
};
/** null = la respuesta no sirve y repetir la misma petición tampoco serviría. */
export type ClienteIA = { pedir<T>(peticion: Peticion<T>): Promise<T | null> };

/** `guardada` y `reusada`: la parte de la entrada que se escribió en la caché o salió de ella. */
export const costoDe = (entrada: number, salida: number, guardada = 0, reusada = 0): number => {
  const pagada = entrada + guardada * (PRECIO.guardar - 1) + reusada * (PRECIO.reusar - 1);
  const largo = entrada > TOKENS_BARATOS ? PRECIO.largo : 1;
  return ((pagada * PRECIO.entrada + salida * PRECIO.salida) / 1e6) * largo;
};

/** Cuándo se usó cada juego de instrucciones y cuándo quedó en la caché. */
const usadas = new Map<string, { hora: number; lista: Promise<void> }>();

/** Las peticiones iguales que salen a la vez no se aprovechan entre sí: esperan a que la primera empiece a responder. */
async function trasLaPrimera(clave: string): Promise<() => void> {
  const previa = usadas.get(clave);
  if (previa && Date.now() - previa.hora < CACHE_MS) {
    await Promise.race([previa.lista, setTimeout(ESPERA_MS, undefined, { ref: false })]);
    previa.hora = Date.now();
    return () => {};
  }
  const { promise, resolve } = Promise.withResolvers<void>();
  usadas.set(clave, { hora: Date.now(), lista: promise });
  return resolve;
}

/** Claude puede cambiar las mayúsculas de un valor de lista cerrada. */
const CERRADOS = new Set(["tipo", "clase", "campo"]);
const leerJson = (texto: string): unknown =>
  JSON.parse(texto, (k, v) => (CERRADOS.has(k) && typeof v === "string" ? v.toLowerCase() : v));

/** Si Anthropic acepta la clave y con ella se puede usar el modelo. No gasta. Lanza un error si no responde. */
export async function probarClave(apiKey: string): Promise<boolean> {
  try {
    await new Anthropic({ apiKey, maxRetries: 1, timeout: 15_000 }).models.retrieve(MODELO);
    return true;
  } catch (e) {
    if (e instanceof Anthropic.APIError && e.status && e.status < 500 && e.status !== 429) return false;
    throw e;
  }
}

/** El único lugar que llama a la API de Claude. Los reintentos por fallas de red son de quien lo usa. */
export function crearClienteIA(op: {
  apiKey: string;
  /** Lanza un error si no se puede gastar más. */
  autorizar: () => Promise<void>;
  registrar: (uso: Uso) => Promise<void>;
  esfuerzo?: "medium" | "high";
  fetch?: typeof fetch;
}): ClienteIA {
  const api = new Anthropic({
    apiKey: op.apiKey,
    maxRetries: 0,
    timeout: 8 * 60_000,
    ...(op.fetch ? { fetch: op.fetch } : {}),
  });
  return {
    async pedir({ operacion, sistema, contenido, esquema }) {
      await op.autorizar();
      const avisar = await trasLaPrimera(
        createHash("sha256").update(op.apiKey).update(sistema).digest("hex"),
      );
      const inicio = Date.now();
      const anotar = (resultado: Uso["resultado"], u?: Usage) => {
        const [guardada, reusada] = [u?.cache_creation_input_tokens ?? 0, u?.cache_read_input_tokens ?? 0];
        const entrada = (u?.input_tokens ?? 0) + guardada + reusada;
        const salida = u?.output_tokens ?? 0;
        const costo = costoDe(entrada, salida, guardada, reusada);
        return op.registrar({ operacion, entrada, salida, costo, ms: Date.now() - inicio, resultado });
      };
      const { schema } = zodOutputFormat(esquema);
      const flujo = api.messages.stream({
        model: MODELO,
        max_tokens: 64_000,
        inference_geo: "us",
        system: [{ type: "text", text: sistema, cache_control: { type: "ephemeral" } }],
        messages: [{ role: "user", content: contenido }],
        output_config: { effort: op.esfuerzo ?? "medium", format: { type: "json_schema", schema } },
      });
      flujo.once("streamEvent", avisar);
      const mensaje = await flujo
        .finalMessage()
        .catch(async (e: unknown) => {
          // Lo que alcanzó a salir también se cobra.
          await anotar("error", flujo.currentMessage?.usage);
          throw e;
        })
        .finally(avisar);
      const texto = mensaje.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("");
      let salida: unknown;
      try {
        salida = mensaje.stop_reason === "end_turn" ? leerJson(texto) : undefined;
      } catch {}
      const leido = esquema.safeParse(salida);
      const fallo = ({ refusal: "rechazo", max_tokens: "largo" } as const)[mensaje.stop_reason as "refusal"];
      await anotar(leido.success ? "bien" : (fallo ?? "forma"), mensaje.usage);
      return leido.success ? leido.data : null;
    },
  };
}
