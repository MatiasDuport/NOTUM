// pnpm admin "Nombre" correo@ejemplo.com: crea a quien administra NOTUM con segundo factor, o le da un acceso nuevo.
import { and, eq, sql } from "drizzle-orm";
import { conectar } from "#db/contexto.ts";
import { usuarios } from "#db/schema.ts";
import { Correo } from "#shared/api.ts";
import { crearEnlace, crearUsuario, ponerTotp } from "./acceso.ts";
import { leerConfig } from "./config.ts";
import { secretoTotp } from "./totp.ts";

const [nombre, crudo] = process.argv.slice(2);
if (!nombre || !crudo) throw new Error('Uso: pnpm admin "Nombre Apellido" correo@ejemplo.com');
const correo = Correo.parse(crudo);
const config = leerConfig();
const { bd, cerrar } = conectar(config.DATABASE_URL);
try {
  const [previo] = await bd
    .select({ id: usuarios.id })
    .from(usuarios)
    .where(and(sql`lower(${usuarios.correo}) = ${correo.toLowerCase()}`, eq(usuarios.rol, "desarrollador")));
  const id =
    previo?.id ?? (await crearUsuario(bd, { notariaId: null, rol: "desarrollador", nombre, correo }));
  // También es la salida si se pierde el teléfono: la clave y el código anteriores dejan de servir.
  await bd.update(usuarios).set({ clave: null }).where(eq(usuarios.id, id));
  const secreto = secretoTotp();
  await ponerTotp(bd, id, secreto, config.CLAVE_MAESTRA);
  const { token } = await crearEnlace(bd, id);
  console.log(`1. En tu aplicación de verificación, agrega una cuenta con esta clave: ${secreto}
2. Abre NOTUM en /activar#${token} y elige tu contraseña. El enlace sirve una vez y vence en 72 horas.`);
} finally {
  await cerrar();
}
