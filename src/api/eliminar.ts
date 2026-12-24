// Todo lo que borra expedientes. Antes de borrar se anota qué, junto a las copias: al restaurar una, se repite.
import { and, eq, lt, sql } from "drizzle-orm";
import { conectar, withNotaria } from "#db/contexto.ts";
import { notarias, sesiones, solicitudes, usuarios } from "#db/schema.ts";
import { type Almacen, abrirAlmacen } from "./almacen.ts";
import { leerConfig } from "./config.ts";
import type { Servicios } from "./server.ts";

/** Donde van los archivos de una solicitud. */
export const prefijo = (notaria: string, solicitud: string) => `${notaria}/${solicitud}/`;

type Con = Pick<Servicios, "bd"> & {
  almacen: Pick<Almacen, "borrar">;
  copias: Pick<Almacen, "guardar" | "listar">;
};

/** Con la hora en la clave: en ese bucket nada se reescribe, y repetir un borrado a medias debe poder anotarse. */
const anotar = (copias: Con["copias"], notaria: string, que: string) =>
  copias.guardar(`eliminados/${notaria}/${que}/${Date.now()}`, Buffer.alloc(0));

/** Borra archivos y filas, en ese orden: si se corta, la solicitud sigue a la vista y se puede repetir. */
export async function eliminarSolicitud(s: Con, notaria: string, solicitud: string): Promise<void> {
  await anotar(s.copias, notaria, solicitud);
  await borrarSolicitud(s, notaria, solicitud);
}
async function borrarSolicitud({ bd, almacen }: Con, notaria: string, solicitud: string): Promise<void> {
  await almacen.borrar(prefijo(notaria, solicitud));
  await withNotaria(bd, notaria, (tx) => tx.delete(solicitudes).where(eq(solicitudes.id, solicitud)));
  // Lo que terminó de subir mientras tanto.
  await almacen.borrar(prefijo(notaria, solicitud));
}

export async function eliminarNotaria(s: Con, notaria: string): Promise<void> {
  await anotar(s.copias, notaria, "notaria");
  await borrarNotaria(s, notaria);
}
async function borrarNotaria({ bd, almacen }: Con, notaria: string): Promise<void> {
  await almacen.borrar(`${notaria}/`);
  await bd.delete(notarias).where(eq(notarias.id, notaria));
  await almacen.borrar(`${notaria}/`);
}

/** Borra lo que cumplió la conservación de su notaría, y las sesiones y enlaces vencidos. */
export async function purgar(s: Con): Promise<void> {
  const { bd } = s;
  await bd.delete(sesiones).where(lt(sesiones.vence, sql`now()`));
  for (const n of await bd.select({ id: notarias.id, dias: notarias.conservacionDias }).from(notarias)) {
    const vencidas = (id?: string) =>
      withNotaria(bd, n.id, (tx) =>
        tx
          .select({ id: solicitudes.id })
          .from(solicitudes)
          .where(
            and(
              eq(solicitudes.notariaId, n.id),
              lt(solicitudes.actualizada, sql`now() - make_interval(days => ${n.dias})`),
              id ? eq(solicitudes.id, id) : undefined,
            ),
          ),
      );
    // Se vuelve a mirar cada una: alguien pudo retomarla mientras se borraban las demás.
    for (const { id } of await vencidas())
      if ((await vencidas(id)).length) await eliminarSolicitud(s, n.id, id);
  }
}

/** Tras restaurar una copia: vuelve a borrar lo que ya se había eliminado. Los identificadores no se reutilizan. */
export async function repetirEliminaciones(s: Con): Promise<number> {
  const claves = await s.copias.listar("eliminados/");
  const unicas = new Set(claves.map((c) => c.split("/").slice(1, 3).join("/")));
  for (const u of unicas) {
    const [notaria = "", que = ""] = u.split("/");
    await (que === "notaria" ? borrarNotaria(s, notaria) : borrarSolicitud(s, notaria, que));
  }
  return unicas.size;
}

if (import.meta.main) {
  const config = leerConfig();
  const { bd, cerrar } = conectar(config.DATABASE_URL);
  const s = {
    bd,
    almacen: abrirAlmacen(config, config.S3_BUCKET),
    copias: abrirAlmacen(config, config.S3_BUCKET_COPIAS),
  };
  const n = await repetirEliminaciones(s);
  await purgar(s);
  // La copia trae las sesiones de entonces, y como activos los accesos que se revocaron después.
  await bd.delete(sesiones);
  const activos = await bd
    .select({ notaria: usuarios.notariaId, rol: usuarios.rol, correo: usuarios.correo })
    .from(usuarios)
    .where(eq(usuarios.activo, true))
    .orderBy(usuarios.notariaId, usuarios.correo);
  s.almacen.cerrar();
  s.copias.cerrar();
  await cerrar();
  console.log(`Eliminaciones repetidas: ${n}. Purga hecha y sesiones cerradas.
Accesos activos: revoca los que se habían revocado después de la copia, y suspende lo que estuviera suspendido.`);
  console.table(activos);
}
