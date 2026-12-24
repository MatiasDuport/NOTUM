import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import type { ContentBlockParam } from "@anthropic-ai/sdk/resources/messages";
import type { z } from "zod";

export const MODELO = "claude-haiku-5-5";
/** Desde aquí toda la petición cuesta cinco veces más. */
export const TOKENS_BARATOS = 100_000;
/** US$ por millón de tokens, con el recargo por procesar en Estados Unidos. Consultado el 2026-12-23. */
const PRECIO = { entrada: 0.1 * 1.1, salida: 0.5 * 1.1, largo: 5 };

export type Uso = {
  operacion: string;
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

export const costoDe = (entrada: number, salida: number): number =>
  ((entrada * PRECIO.entrada + salida * PRECIO.salida) / 1e6) * (entrada > TOKENS_BARATOS ? PRECIO.largo : 1);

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
      const inicio = Date.now();
      const anotar = (resultado: Uso["resultado"], entrada = 0, salida = 0) =>
        op.registrar({
          operacion,
          entrada,
          salida,
          costo: costoDe(entrada, salida),
          ms: Date.now() - inicio,
          resultado,
        });
      const { schema } = zodOutputFormat(esquema);
      const flujo = api.messages.stream({
        model: MODELO,
        max_tokens: 64_000,
        inference_geo: "us",
        system: sistema,
        messages: [{ role: "user", content: contenido }],
        output_config: { effort: op.esfuerzo ?? "medium", format: { type: "json_schema", schema } },
      });
      const mensaje = await flujo.finalMessage().catch(async (e: unknown) => {
        // Lo que alcanzó a salir también se cobra.
        const u = flujo.currentMessage?.usage;
        await anotar("error", u?.input_tokens, u?.output_tokens);
        throw e;
      });
      const { input_tokens, output_tokens } = mensaje.usage;
      const texto = mensaje.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("");
      let salida: unknown;
      try {
        salida = mensaje.stop_reason === "end_turn" ? leerJson(texto) : undefined;
      } catch {}
      const leido = esquema.safeParse(salida);
      const fallo = ({ refusal: "rechazo", max_tokens: "largo" } as const)[mensaje.stop_reason as "refusal"];
      await anotar(leido.success ? "bien" : (fallo ?? "forma"), input_tokens, output_tokens);
      return leido.success ? leido.data : null;
    },
  };
}
