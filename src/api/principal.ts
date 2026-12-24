import { leerConfig } from "./config.ts";
import { crearApp } from "./server.ts";

const config = leerConfig();
const { app, servicios } = await crearApp(config);
if (process.env.NODE_ENV !== "production") await servicios.almacen.crearSiFalta();
await servicios.trabajos.iniciar();
await app.listen({
  port: config.PUERTO,
  host: process.env.NODE_ENV === "production" ? "0.0.0.0" : "127.0.0.1",
});

for (const s of ["SIGINT", "SIGTERM"] as const)
  process.once(s, () => void app.close().finally(() => process.exit(0)));
