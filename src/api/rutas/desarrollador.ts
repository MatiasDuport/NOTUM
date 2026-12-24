import { and, count, countDistinct, desc, eq, gte, max, sql, sum } from "drizzle-orm";
import type { FastifyInstance, FastifyRequest } from "fastify";
import { type BD, type Tx, withDesarrollador, withNotaria } from "#db/contexto.ts";
import { actos, consumo, eventos, notarias, usuarios } from "#db/schema.ts";
import { searchActs } from "#sdk/searchActs.ts";
import {
  type ActoAdmin,
  CrearNotaria,
  EditarNotaria,
  EliminarNotaria,
  type Enlace,
  EstadoNotaria,
  type NotariaVista,
  PonerClaveIA,
  type VersionVista,
} from "#shared/api.ts";
import { crearEnlace, crearUsuario, restablecer, type Usuario } from "../acceso.ts";
import { cifrar } from "../cifrado.ts";
import { eliminarNotaria } from "../eliminar.ts";
import { ErrorApi, noExiste } from "../errores.ts";
import type { Servicios } from "../server.ts";
import { catalogoVigente } from "../solicitudes.ts";
import { inicioDelMes } from "../trabajos.ts";
import { esUuid } from "./notario.ts";

/** Una notaría con su notario, que aún debe activar su acceso. */
export const crearNotaria = (
  bd: BD,
  { correo, ...d }: ReturnType<typeof CrearNotaria.parse>,
): Promise<{ id: string; enlace: Enlace }> =>
  bd.transaction(async (tx) => {
    const [n] = await tx.insert(notarias).values(d).returning({ id: notarias.id });
    if (!n) throw new Error("No se creó");
    const notario = await crearUsuario(tx, {
      notariaId: n.id,
      rol: "notario",
      nombre: d.datos.notario,
      correo,
    });
    return { id: n.id, enlace: await crearEnlace(tx, notario) };
  });

export const ponerClaveIA = async (bd: BD | Tx, llave: Buffer, id: string, clave: string): Promise<void> => {
  const [n] = await bd
    .update(notarias)
    .set({ claveIA: cifrar(clave, llave, `ia:${id}`) })
    .where(eq(notarias.id, id))
    .returning({ id: notarias.id });
  if (!n) throw noExiste();
};

/** Configuración y consumo de todas las notarías; nunca sus expedientes. */
export function rutasDesarrollador(app: FastifyInstance, servicios: Servicios): void {
  const { bd, llave, catalogo: base } = servicios;
  const desarrollador = { config: { roles: ["desarrollador" as const] } };
  const suId = (req: FastifyRequest) => esUuid((req.params as { id: string }).id);

  app.get("/api/notarias", desarrollador, async (): Promise<NotariaVista[]> => {
    const filas = await bd.select().from(notarias).orderBy(sql`${notarias.datos}->>'nombre'`);
    const personas = await bd
      .select({
        id: usuarios.id,
        notaria: usuarios.notariaId,
        rol: usuarios.rol,
        correo: usuarios.correo,
        activo: usuarios.activo,
      })
      .from(usuarios);
    const { gasto, corregidos } = await withDesarrollador(bd, async (tx) => ({
      gasto: await tx
        .select({ id: consumo.notariaId, total: sum(consumo.costo), n: count() })
        .from(consumo)
        .where(gte(consumo.creado, inicioDelMes))
        .groupBy(consumo.notariaId),
      corregidos: await tx
        .select({ id: eventos.notariaId, n: count() })
        .from(eventos)
        .where(and(gte(eventos.creado, inicioDelMes), eq(eventos.tipo, "corrigió")))
        .groupBy(eventos.notariaId),
    }));
    return filas.map((n) => {
      const suyas = personas.filter((p) => p.notaria === n.id);
      const notario = suyas.find((p) => p.rol === "notario");
      const g = gasto.find((x) => x.id === n.id);
      return {
        id: n.id,
        datos: n.datos,
        estado: n.estado,
        limiteUsd: n.limiteUsd,
        cupo: n.cupo,
        conservacionDias: n.conservacionDias,
        tieneClave: n.claveIA !== null,
        notarioId: notario?.id ?? null,
        correo: notario?.correo ?? null,
        trabajadores: suyas.filter((p) => p.rol === "trabajador" && p.activo).length,
        gastoMes: Number(g?.total ?? 0),
        llamadasMes: g?.n ?? 0,
        corregidosMes: corregidos.find((x) => x.id === n.id)?.n ?? 0,
      };
    });
  });

  app.post("/api/notarias", desarrollador, async (req, res) =>
    res.status(201).send(await crearNotaria(bd, CrearNotaria.parse(req.body))),
  );

  const actualizar = async (id: string, cambio: Partial<typeof notarias.$inferInsert>) => {
    const [n] = await bd
      .update(notarias)
      .set(cambio)
      .where(eq(notarias.id, id))
      .returning({ id: notarias.id });
    if (!n) throw noExiste();
  };
  app.put("/api/notarias/:id", desarrollador, async (req, res) => {
    await actualizar(suId(req), EditarNotaria.parse(req.body));
    return res.status(204).send();
  });
  app.put("/api/notarias/:id/estado", desarrollador, async (req, res) => {
    await actualizar(suId(req), EstadoNotaria.parse(req.body));
    return res.status(204).send();
  });
  /** Se comprueba con Anthropic antes de guardarla y no vuelve a mostrarse. */
  app.put("/api/notarias/:id/clave-ia", desarrollador, async (req, res) => {
    const { clave } = PonerClaveIA.parse(req.body);
    if (!(await servicios.probarClave(clave)))
      throw new ErrorApi(
        422,
        "clave-ia",
        "Anthropic no aceptó esa clave. Revisa que esté completa y activa.",
      );
    await ponerClaveIA(bd, llave, suId(req), clave);
    return res.status(204).send();
  });
  app.post("/api/notarias/:id/enlace", desarrollador, async (req): Promise<Enlace> => {
    const id = suId(req);
    const [u] = await bd
      .select({ id: usuarios.id })
      .from(usuarios)
      .where(and(eq(usuarios.notariaId, id), eq(usuarios.rol, "notario")));
    if (!u) throw noExiste();
    const enlace = await restablecer(bd, id, u.id, "notario");
    await withNotaria(bd, id, (tx) =>
      tx
        .insert(eventos)
        .values({ notariaId: id, usuarioId: (req.usuario as Usuario).id, tipo: "dio enlace al notario" }),
    );
    return enlace;
  });
  /** Hay que escribir su nombre. Primero se corta el acceso; después se borran archivos y filas. */
  app.delete("/api/notarias/:id", desarrollador, async (req, res) => {
    const id = suId(req);
    const { nombre } = EliminarNotaria.parse(req.body);
    const [n] = await bd.select({ datos: notarias.datos }).from(notarias).where(eq(notarias.id, id));
    if (!n) throw noExiste();
    if (nombre.trim() !== n.datos.nombre)
      throw new ErrorApi(422, "nombre", "Escribe el nombre de la notaría tal como aparece.");
    await actualizar(id, { estado: "suspendida" });
    await eliminarNotaria(servicios, id);
    return res.status(204).send();
  });

  // --- Catálogo ---

  app.get("/api/actos", desarrollador, async (): Promise<ActoAdmin[]> => {
    const retirados = new Set((await bd.select({ id: actos.id }).from(actos)).map((a) => a.id));
    const descargas = await withDesarrollador(bd, (tx) =>
      tx
        .select({
          acto: sql<string>`jsonb_array_elements_text(${eventos.detalle}->'actos')`,
          n: count(),
        })
        .from(eventos)
        .where(and(eq(eventos.tipo, "descargó"), sql`${eventos.detalle}->>'borrador' = 'false'`))
        .groupBy(sql`1`),
    );
    const vigente = await catalogoVigente(bd, base);
    const solos = Object.entries({ ...vigente.noDisponibles, ...vigente.actos }).filter(
      ([, a]) => a.solo_con,
    );
    return [
      ...searchActs("", vigente),
      ...solos.map(([id, a]) => ({
        id,
        nombre: a.nombre,
        familia: a.familia,
        disponible: id in vigente.actos,
      })),
    ].map(({ id, nombre, familia, disponible }) => ({
      id,
      nombre,
      familia,
      disponible,
      retirado: retirados.has(id),
      descargas: descargas.find((d) => d.acto === id)?.n ?? 0,
    }));
  });
  app.get("/api/versiones", desarrollador, (): Promise<VersionVista[]> => {
    const version = sql<string>`${eventos.detalle}->>'version'`;
    const ultima = max(eventos.creado);
    return withDesarrollador(bd, async (tx) =>
      (
        await tx
          .select({
            version,
            notaria: sql<string>`${notarias.datos}->>'nombre'`,
            minutas: countDistinct(eventos.solicitudId),
            ultima,
          })
          .from(eventos)
          .innerJoin(notarias, eq(notarias.id, eventos.notariaId))
          .where(and(eq(eventos.tipo, "descargó"), sql`${eventos.detalle}->>'borrador' = 'false'`))
          .groupBy(version, notarias.id)
          .orderBy(desc(ultima))
      ).map((v) => ({ ...v, ultima: v.ultima?.toISOString() ?? "" })),
    );
  });
  app.put("/api/actos/:id/retirado", desarrollador, async (req, res) => {
    const { id } = req.params as { id: string };
    if (!base.actos[id]) throw noExiste();
    await bd.insert(actos).values({ id }).onConflictDoNothing();
    return res.status(204).send();
  });
  app.delete("/api/actos/:id/retirado", desarrollador, async (req, res) => {
    const { id } = req.params as { id: string };
    if (!base.actos[id]) throw noExiste();
    await bd.delete(actos).where(eq(actos.id, id));
    return res.status(204).send();
  });
}
