import { leerConfig } from "./config.ts";
import { purgar } from "./eliminar.ts";
import { sanear } from "./errores.ts";
import { crearApp } from "./server.ts";

const config = leerConfig();
const { app, servicios } = await crearApp(config);
// Sin TLS es el almacén propio, que nace vacío; en Cloudflare R2 el bucket se crea aparte, con su jurisdicción.
if (config.S3_URL.startsWith("http://")) {
  await servicios.almacen.crearSiFalta();
  await servicios.copias.crearSiFalta();
}
await servicios.trabajos.iniciar();
await app.listen({
  port: config.PUERTO,
  host: process.env.NODE_ENV === "production" ? "0.0.0.0" : "127.0.0.1",
});

/** Cada hora: si una falla, la siguiente lo termina. Sin el aviso, Healthchecks.io escribe un correo. */
const purga = async () => {
  try {
    await purgar(servicios);
    if (config.AVISO_PURGA) await fetch(config.AVISO_PURGA, { signal: AbortSignal.timeout(10_000) });
  } catch (e) {
    app.log.error({ donde: "purga", error: sanear(e) }, "fallo");
  }
};
void purga();
setInterval(purga, 3_600_000).unref();

for (const s of ["SIGINT", "SIGTERM"] as const)
  process.once(s, () => void app.close().finally(() => process.exit(0)));
