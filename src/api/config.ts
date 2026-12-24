import { z } from "zod";

const Config = z.object({
  DATABASE_URL: z.url(),
  CLAVE_MAESTRA: z
    .string()
    .transform((s) => Buffer.from(s, "base64"))
    .refine((b) => b.length === 32, "son 32 bytes en base64"),
  S3_URL: z.url(),
  S3_REGION: z.string().default("auto"),
  S3_BUCKET: z.string().min(1),
  /** Copias de la base y registro de eliminaciones: en producción nada se puede borrar antes de 30 días. */
  S3_BUCKET_COPIAS: z.string().min(1),
  S3_CLAVE: z.string().min(1),
  S3_SECRETO: z.string().min(1),
  GOTENBERG_URL: z.url(),
  PUERTO: z.coerce.number().int().default(3000),
  /** Red de Caddy. Sin ella, la IP de quien llama es la de la conexión. */
  PROXY: z.string().optional(),
  /** Dirección de Healthchecks.io que espera un aviso tras cada purga. */
  AVISO_PURGA: z.url().optional(),
  /** Commit desplegado: se anota en cada descarga. */
  VERSION: z.string().default("desarrollo"),
});
export type Config = z.infer<typeof Config>;

export function leerConfig(entorno: NodeJS.ProcessEnv = process.env): Config {
  // Compose pasa vacío lo que no se configuró.
  const r = Config.safeParse(Object.fromEntries(Object.entries(entorno).filter(([, v]) => v)));
  if (r.success) return r.data;
  // Solo los nombres: un valor mal puesto puede ser una clave.
  throw new Error(`Configuración inválida: ${r.error.issues.map((i) => i.path.join(".")).join(", ")}`);
}
