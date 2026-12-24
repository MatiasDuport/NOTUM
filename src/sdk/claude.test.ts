import { expect, test } from "vitest";
import { z } from "zod";
import { costoDe, crearClienteIA, type Uso } from "./claude.ts";

/** Una respuesta de la API, evento por evento. */
function responder(
  texto: string,
  stop_reason = "end_turn",
  cuerpos: unknown[] = [],
  cache: object = {},
): typeof fetch {
  const eventos = [
    {
      type: "message_start",
      message: {
        id: "m",
        type: "message",
        role: "assistant",
        model: "x",
        content: [],
        stop_reason: null,
        stop_sequence: null,
        usage: { input_tokens: 1000, output_tokens: 1, ...cache },
      },
    },
    {
      type: "content_block_start",
      index: 0,
      content_block: { type: "thinking", thinking: "", signature: "" },
    },
    { type: "content_block_stop", index: 0 },
    { type: "content_block_start", index: 1, content_block: { type: "text", text: "" } },
    { type: "content_block_delta", index: 1, delta: { type: "text_delta", text: texto } },
    { type: "content_block_stop", index: 1 },
    { type: "message_delta", delta: { stop_reason, stop_sequence: null }, usage: { output_tokens: 200 } },
    { type: "message_stop" },
  ];
  return async (_url, init) => {
    cuerpos.push(JSON.parse(String(init?.body)));
    return new Response(eventos.map((e) => `event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`).join(""), {
      headers: { "content-type": "text/event-stream" },
    });
  };
}
const esquema = z.object({ tipo: z.enum(["predial", "poder"]), valor: z.string().nullable() });
const peticion = {
  operacion: "prueba",
  sistema: "s",
  contenido: [{ type: "text" as const, text: "x" }],
  esquema,
};

function cliente(fetch: typeof globalThis.fetch, autorizar = async () => {}) {
  const usos: Uso[] = [];
  const ia = crearClienteIA({ apiKey: "k", autorizar, registrar: async (u) => void usos.push(u), fetch });
  return { ia, usos };
}

test("devuelve lo pedido, aunque cambien las mayúsculas de una lista, y registra lo gastado", async () => {
  const cuerpos: Record<string, unknown>[] = [];
  const { ia, usos } = cliente(responder('{"tipo":"Predial","valor":"A B"}', "end_turn", cuerpos));
  expect(await ia.pedir(peticion)).toEqual({ tipo: "predial", valor: "A B" });
  expect(usos).toMatchObject([{ operacion: "prueba", entrada: 1000, salida: 200, resultado: "bien" }]);
  expect(usos[0]?.costo).toBeCloseTo(0.00022, 8);
  expect(cuerpos[0]).toMatchObject({ model: "claude-haiku-5-5", inference_geo: "us", stream: true });
  expect(cuerpos[0]).not.toHaveProperty("temperature");
});

test.each([
  ["refusal", '{"tipo":"predial","valor":null}', "rechazo"],
  ["max_tokens", '{"tipo":"pre', "largo"],
  ["end_turn", '{"tipo":"otro","valor":null}', "forma"],
])("una respuesta %s no sirve, pero se cobra", async (stop, texto, resultado) => {
  const { ia, usos } = cliente(responder(texto, stop));
  expect(await ia.pedir(peticion)).toBeNull();
  expect(usos).toMatchObject([{ resultado, entrada: 1000 }]);
});

test("sin autorización no llama a Claude", async () => {
  const cuerpos: unknown[] = [];
  const { ia, usos } = cliente(responder("{}", "end_turn", cuerpos), async () => {
    throw new Error("Límite agotado");
  });
  await expect(ia.pedir(peticion)).rejects.toThrow("Límite agotado");
  expect([cuerpos, usos]).toEqual([[], []]);
});

test("un error de la API se registra y se lanza, sin reintentar", async () => {
  let llamadas = 0;
  const { ia, usos } = cliente(async () => {
    llamadas++;
    return new Response('{"type":"error","error":{"type":"overloaded_error","message":"x"}}', {
      status: 529,
    });
  });
  await expect(ia.pedir(peticion)).rejects.toMatchObject({ status: 529 });
  expect([llamadas, usos[0]?.resultado]).toEqual([1, "error"]);
});

test("lo que sale de la caché cuenta como entrada y se cobra a su precio", async () => {
  const cuerpos: Record<string, unknown>[] = [];
  const cache = { cache_creation_input_tokens: 2000, cache_read_input_tokens: 10_000 };
  const { ia, usos } = cliente(responder('{"tipo":"predial","valor":null}', "end_turn", cuerpos, cache));
  await ia.pedir({ ...peticion, sistema: "con caché" });
  expect(cuerpos[0]?.system).toEqual([
    { type: "text", text: "con caché", cache_control: { type: "ephemeral" } },
  ]);
  expect(usos).toMatchObject([{ entrada: 13_000, salida: 200 }]);
  // 1000 nuevos, 2000 guardados a 1,25 y 10.000 reusados a 0,1; más la salida.
  expect(usos[0]?.costo).toBeCloseTo((4500 * 0.11 + 200 * 0.55) / 1e6, 10);
});

test("las que comparten instrucciones esperan a que la primera empiece a responder", async () => {
  const enviadas: (() => void)[] = [];
  const bien = responder('{"tipo":"predial","valor":null}');
  const { ia } = cliente(async (...a) => {
    await new Promise<void>((sigue) => enviadas.push(sigue));
    return bien(...a);
  });
  const pedir = (sistema: string) => ia.pedir({ ...peticion, sistema });
  const varias = [pedir("iguales"), pedir("iguales"), pedir("iguales"), pedir("otras")];
  await expect.poll(() => enviadas.length).toBe(2);
  await new Promise((r) => setTimeout(r, 50));
  expect(enviadas).toHaveLength(2);
  for (const sigue of enviadas.splice(0)) sigue();
  await expect.poll(() => enviadas.length).toBe(2);
  for (const sigue of enviadas) sigue();
  expect(await Promise.all(varias)).toHaveLength(4);
});

test("si la primera falla, las demás no se quedan esperando", async () => {
  let n = 0;
  const bien = responder('{"tipo":"predial","valor":null}');
  const { ia } = cliente(async (...a) => (n++ ? bien(...a) : new Response("{}", { status: 529 })));
  const pedir = () => ia.pedir({ ...peticion, sistema: "falla" });
  const [primera, segunda] = await Promise.allSettled([pedir(), pedir()]);
  expect([primera.status, segunda.status]).toEqual(["rejected", "fulfilled"]);
});

test("pasar de 100.000 tokens de entrada cuesta cinco veces más", () => {
  expect(costoDe(100_001, 0) / costoDe(100_000, 0)).toBeCloseTo(5, 3);
});
