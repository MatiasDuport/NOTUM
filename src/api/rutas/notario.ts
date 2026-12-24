import { and, count, desc, eq, gte, sql } from "drizzle-orm";
import type { FastifyInstance, FastifyRequest } from "fastify";
import { withNotaria } from "#db/contexto.ts";
import { eventos, notarias, solicitudes, usuarios } from "#db/schema.ts";
import { type Enlace, NuevoTrabajador, type PanelNotario } from "#shared/api.ts";
import { crearTrabajador, personasDe, restablecer, revocar, type Usuario } from "../acceso.ts";
import { noExiste } from "../errores.ts";
import type { Servicios } from "../server.ts";
import { inicioDelMes } from "../trabajos.ts";

export const esUuid = (v: string | undefined): string => {
  if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(v ?? "")) throw noExiste();
  return v as string;
};

/** Cifras, estados y accesos. Nunca el contenido de un expediente. */
export function rutasNotario(app: FastifyInstance, { bd }: Servicios): void {
  const notario = { config: { roles: ["notario" as const] } };
  const suya = (req: FastifyRequest) => (req.usuario as Usuario).notariaId as string;
  const persona = (req: FastifyRequest) => esUuid((req.params as { id: string }).id);
  const anotar = (req: FastifyRequest, tipo: string) =>
    withNotaria(bd, suya(req), (tx) =>
      tx.insert(eventos).values({ notariaId: suya(req), usuarioId: (req.usuario as Usuario).id, tipo }),
    );

  app.get("/api/notaria", notario, async (req): Promise<PanelNotario> => {
    const id = suya(req);
    const [n] = await bd.select({ cupo: notarias.cupo }).from(notarias).where(eq(notarias.id, id));
    const panel = await withNotaria(bd, id, async (tx) => {
      const estados = await tx
        .select({ estado: solicitudes.estado, n: count() })
        .from(solicitudes)
        .groupBy(solicitudes.estado);
      const [mes] = await tx
        .select({
          creadas: sql<number>`count(*) filter (where ${eventos.tipo} = 'creó')::int`,
          descargadas: sql<number>`count(distinct ${eventos.solicitudId}) filter (where ${eventos.tipo} = 'descargó' and ${eventos.detalle}->>'borrador' = 'false')::int`,
        })
        .from(eventos)
        .where(gte(eventos.creado, inicioDelMes));
      const actividad = await tx
        .select({ cuando: eventos.creado, quien: usuarios.nombre, que: eventos.tipo })
        .from(eventos)
        .leftJoin(usuarios, and(eq(usuarios.id, eventos.usuarioId)))
        .orderBy(desc(eventos.creado))
        .limit(30);
      return { estados, mes, actividad };
    });
    return {
      trabajadores: await personasDe(bd, id, "trabajador"),
      cupo: n?.cupo ?? 0,
      estados: {
        borrador: 0,
        leyendo: 0,
        "con preguntas": 0,
        lista: 0,
        ...Object.fromEntries(panel.estados.map((e) => [e.estado, e.n])),
      },
      mes: panel.mes ?? { creadas: 0, descargadas: 0 },
      actividad: panel.actividad.map((a) => ({ ...a, cuando: a.cuando.toISOString() })),
    };
  });

  app.post("/api/notaria/trabajadores", notario, async (req, res) => {
    const enlace = await crearTrabajador(bd, suya(req), NuevoTrabajador.parse(req.body));
    await anotar(req, "dio acceso");
    return res.status(201).send(enlace);
  });
  app.post("/api/notaria/trabajadores/:id/enlace", notario, async (req): Promise<Enlace> => {
    const enlace = await restablecer(bd, suya(req), persona(req), "trabajador");
    await anotar(req, "restableció un acceso");
    return enlace;
  });
  app.post("/api/notaria/trabajadores/:id/revocar", notario, async (req, res) => {
    await revocar(bd, suya(req), persona(req));
    await anotar(req, "revocó un acceso");
    return res.status(204).send();
  });
}
