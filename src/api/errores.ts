import type { FastifyError, FastifyReply, FastifyRequest } from "fastify";
import { ZodError } from "zod";
import { ArchivoRechazado } from "#sdk/paginas.ts";

/** Lo único que se le cuenta a quien usa la aplicación. */
export class ErrorApi extends Error {
  readonly estado: number;
  readonly codigo: string;
  constructor(estado: number, codigo: string, mensaje: string) {
    super(mensaje);
    this.name = "ErrorApi";
    this.estado = estado;
    this.codigo = codigo;
  }
}
export const noExiste = () => new ErrorApi(404, "no-existe", "No existe o ya se borró.");

/** Un error sin su mensaje, que puede traer datos de un expediente: el de Drizzle incluye los de la consulta. */
export function sanear(e: unknown): { nombre: string; codigo?: string; estado?: number; donde: string[] } {
  const x = (e instanceof Error ? e : new Error()) as Error & { code?: unknown; status?: unknown };
  const causa = x.cause as { code?: unknown } | undefined;
  const codigo = [x.code, causa?.code].find((c) => typeof c === "string") as string | undefined;
  return {
    nombre: x.name,
    ...(codigo ? { codigo } : {}),
    ...(typeof x.status === "number" ? { estado: x.status } : {}),
    donde: (x.stack ?? "")
      .split("\n")
      .filter((l) => /^\s+at /.test(l))
      .slice(0, 6)
      .map((l) => l.trim()),
  };
}

export function manejarError(e: FastifyError | Error, req: FastifyRequest, res: FastifyReply): void {
  const responder = (estado: number, codigo: string, mensaje: string) =>
    res.status(estado).send({ codigo, mensaje });
  if (e instanceof ErrorApi) return void responder(e.estado, e.codigo, e.message);
  if (e instanceof ArchivoRechazado) return void responder(422, `archivo-${e.motivo}`, e.message);
  if (e instanceof ZodError) return void responder(400, "datos", "Hay datos que no son válidos.");
  const codigo = (e as FastifyError).code;
  if (codigo === "FST_REQ_FILE_TOO_LARGE")
    return void responder(413, "archivo-tamano", new ArchivoRechazado("tamano").message);
  const estado = (e as FastifyError).statusCode ?? 500;
  if (estado < 500) return void responder(estado, codigo ?? "peticion", "La petición no es válida.");
  req.log.error({ error: sanear(e) }, "fallo");
  responder(500, "fallo", "Algo falló. Inténtalo de nuevo.");
}
