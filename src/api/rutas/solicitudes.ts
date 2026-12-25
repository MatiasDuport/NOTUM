import { randomUUID } from "node:crypto";
import { and, desc, eq, ilike, inArray, or, sql } from "drizzle-orm";
import type { FastifyInstance, FastifyRequest } from "fastify";
import { type Tx, withNotaria } from "#db/contexto.ts";
import { documentos, eventos, notarias, solicitudes } from "#db/schema.ts";
import type { Acto, Catalogo } from "#sdk/catalogo.ts";
import { exportMinute } from "#sdk/exportMinute.ts";
import {
  ArchivoRechazado,
  abrirArchivo,
  type Archivo as Entrada,
  LIMITES,
  nitidez,
  type Recuadro,
} from "#sdk/paginas.ts";
import { puedeFaltar } from "#sdk/responder.ts";
import { resumen, searchActs } from "#sdk/searchActs.ts";
import {
  Buscar,
  type CatalogoVista,
  NuevaSolicitud,
  PedirCambio,
  PedirRedaccion,
  type Redaccion,
  type ResumenSolicitud,
  type SolicitudVista,
} from "#shared/api.ts";
import type { Usuario } from "../acceso.ts";
import { eliminarSolicitud, prefijo } from "../eliminar.ts";
import { ErrorApi, noExiste } from "../errores.ts";
import type { Servicios } from "../server.ts";
import {
  abrir,
  calcular,
  cambiar,
  catalogoVigente,
  faltaRepasar,
  guardar,
  huellaArchivo,
  sinArchivo,
  ver,
} from "../solicitudes.ts";
import { reintentarTodo } from "../trabajos.ts";

/** Por debajo se avisa que la foto está borrosa. Provisional: se fija con las fotos impresas de la fase 1. */
const NITIDEZ_MINIMA = 1.5;
const RECIENTES = 50;
const AVISAR_DIAS = 7;

const fecha = sql`${solicitudes.actualizada}`;

export function rutasSolicitudes(app: FastifyInstance, servicios: Servicios): void {
  const { bd, almacen, trabajos, config, catalogo: base } = servicios;
  const trabajador = { config: { roles: ["trabajador" as const] } };
  const quien = (req: FastifyRequest) => {
    const { id, notariaId } = req.usuario as Usuario;
    return { id, notaria: notariaId as string };
  };
  const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
  const parametro = (req: FastifyRequest, nombre: string): string => {
    const v = (req.params as Record<string, string>)[nombre] ?? "";
    if (!UUID.test(v)) throw noExiste();
    return v;
  };
  const mia = <T>(req: FastifyRequest, fn: (tx: Tx) => Promise<T>, para?: "leer") =>
    withNotaria(bd, quien(req).notaria, fn, para);

  // --- Catálogo ---

  app.get("/api/catalogo", trabajador, (req) =>
    mia(req, async (tx): Promise<CatalogoVista> => {
      const catalogo = await catalogoVigente(tx, base);
      const recientes = await tx
        .select({ caso: solicitudes.caso })
        .from(solicitudes)
        .orderBy(desc(fecha))
        .limit(200);
      return {
        ...vistaCatalogo(catalogo),
        frecuentes: frecuentes(
          recientes.map((r) => r.caso),
          catalogo,
        ),
      };
    }),
  );

  // --- Lista ---

  const listar = async (tx: Tx, texto: string): Promise<ResumenSolicitud[]> => {
    const catalogo = await catalogoVigente(tx, base);
    const nombre = (id: string | undefined) => (id ? resumen(id, catalogo).nombre : "Minuta sin tipo");
    const como = `%${texto.replace(/[\\%_]/g, "\\$&")}%`;
    const porActo = /\p{L}/u.test(texto) ? searchActs(texto, catalogo).map((t) => t.id) : [];
    const acto = sql<string>`${solicitudes.caso}->'actos'->0->>'id'`;
    const filas = await tx
      .select({
        id: solicitudes.id,
        titulo: solicitudes.titulo,
        estado: solicitudes.estado,
        actualizada: solicitudes.actualizada,
        acto,
        queda: sql<number>`${notarias.conservacionDias} - extract(day from now() - ${solicitudes.actualizada})::int`,
      })
      .from(solicitudes)
      .innerJoin(notarias, eq(notarias.id, solicitudes.notariaId))
      .where(
        texto
          ? or(ilike(solicitudes.titulo, como), porActo.length ? inArray(acto, porActo) : undefined)
          : undefined,
      )
      .orderBy(desc(fecha))
      .limit(RECIENTES);
    return filas.map((f) => ({
      id: f.id,
      titulo: f.titulo,
      minuta: nombre(f.acto ?? undefined),
      estado: f.estado,
      actualizada: f.actualizada.toISOString(),
      ...(f.queda <= AVISAR_DIAS ? { seBorraEn: Math.max(0, f.queda) } : {}),
    }));
  };
  // La búsqueda trae nombres de personas: va en el cuerpo, nunca en la dirección.
  app.post("/api/solicitudes/buscar", trabajador, (req) => {
    const { texto } = Buscar.parse(req.body);
    return mia(req, (tx) => listar(tx, texto));
  });

  // --- Una solicitud ---

  const anotar = (tx: Tx, req: FastifyRequest, tipo: string, solicitudId: string, detalle = {}) =>
    tx
      .insert(eventos)
      .values({ notariaId: quien(req).notaria, usuarioId: quien(req).id, tipo, solicitudId, detalle });

  app.post("/api/solicitudes", trabajador, async (req, res) => {
    const { actos } = NuevaSolicitud.parse(req.body);
    const { id: usuario, notaria } = quien(req);
    const id = await mia(req, async (tx) => {
      const caso = { actos: [], correcciones: {}, decisiones: [], cerrados: [] };
      const [s] = await tx
        .insert(solicitudes)
        .values({ notariaId: notaria, creadaPor: usuario, caso })
        .returning({ id: solicitudes.id });
      if (!s) throw new Error("No se creó");
      const a = await abrir(tx, s.id, base, "cambiar");
      await guardar(tx, await cambiar(tx, a, { tipo: "actos", actos }, usuario));
      await anotar(tx, req, "creó", s.id, { actos });
      return s.id;
    });
    return res.status(201).send({ id });
  });

  app.get("/api/solicitudes/:id", trabajador, (req): Promise<SolicitudVista> => {
    const id = parametro(req, "id");
    return mia(req, async (tx) => ver(await abrir(tx, id, base)), "leer");
  });

  app.post("/api/solicitudes/:id/cambios", trabajador, (req): Promise<SolicitudVista> => {
    const id = parametro(req, "id");
    const { version, cambio } = PedirCambio.parse(req.body);
    const { id: usuario, notaria } = quien(req);
    return mia(req, async (tx) => {
      const previa = await abrir(tx, id, base, "cambiar");
      if (previa.fila.version !== version)
        throw new ErrorApi(
          409,
          "version",
          "Otra persona cambió esta solicitud. Ya ves lo último: repite tu cambio.",
        );
      const a = await cambiar(tx, previa, cambio, usuario);
      return seguir(tx, a, notaria);
    });
  });
  /** Guarda el cambio de una persona y le devuelve el turno a la IA si le queda algo por hacer. */
  const seguir = async (tx: Tx, a: Awaited<ReturnType<typeof abrir>>, notaria: string) => {
    // Un aviso (límite, clave) no se borra por editar: solo al reintentar.
    const repasar = !a.fila.aviso && faltaRepasar(a, calcular(a).pendientes);
    const extra = {
      version: a.fila.version + 1,
      actualizada: new Date(),
      ...(repasar ? { repasando: true } : {}),
    };
    await guardar(tx, a, extra);
    if (repasar) await trabajos.encolar(tx, "repasar", { notaria, solicitud: a.fila.id });
    return ver(await abrir(tx, a.fila.id, base));
  };

  app.post("/api/solicitudes/:id/reintentar", trabajador, (req): Promise<SolicitudVista> => {
    const id = parametro(req, "id");
    return mia(req, async (tx) => {
      await abrir(tx, id, base, "cambiar");
      await reintentarTodo(tx, trabajos, quien(req).notaria, id);
      return ver(await abrir(tx, id, base));
    });
  });

  app.delete("/api/solicitudes/:id", trabajador, async (req, res) => {
    const id = parametro(req, "id");
    await mia(req, async (tx) => {
      await abrir(tx, id, base);
      await anotar(tx, req, "borró", id);
    });
    await eliminarSolicitud(servicios, quien(req).notaria, id);
    return res.status(204).send();
  });

  // --- Archivos ---

  const recibir = async (req: FastifyRequest): Promise<{ nombre: string; contenido: Buffer }[]> => {
    const partes = [];
    let total = 0;
    for await (const p of req.files()) {
      const contenido = await p.toBuffer();
      total += contenido.length;
      if (total > LIMITES.mb * 1024 * 1024) throw new ArchivoRechazado("tamano");
      partes.push({ nombre: p.filename.trim().slice(0, 200) || "archivo", contenido });
    }
    if (!partes.length) throw new ErrorApi(400, "archivo", "No llegó ningún archivo.");
    return partes;
  };
  const esPdf = (b: Buffer) => b.subarray(0, 1024).includes("%PDF-");

  app.post("/api/nitidez", trabajador, async (req) => {
    const [foto] = await recibir(req);
    const valor = foto ? await nitidez(foto.contenido).catch(() => null) : null;
    // Lo que no se puede medir se rechaza, con su motivo, al subirlo.
    return { borrosa: valor !== null && valor < NITIDEZ_MINIMA };
  });

  /** Un PDF, o las fotos de una tanda. */
  app.post("/api/solicitudes/:id/archivos", trabajador, async (req, res) => {
    const solicitud = parametro(req, "id");
    const { notaria } = quien(req);
    await mia(req, (tx) => abrir(tx, solicitud, base));
    const partes = await recibir(req);
    const contenidos = partes.map((p) => p.contenido);
    const primero = contenidos[0] as Buffer;
    const clase = esPdf(primero) ? "pdf" : "fotos";
    if (clase === "pdf" && contenidos.length > 1)
      throw new ErrorApi(400, "archivo", "Los PDF se suben de uno en uno.");
    const entrada: Entrada = clase === "pdf" ? { clase, contenido: primero } : { clase, contenidos };
    const abierto = await abrirArchivo(entrada);
    const paginas = abierto.paginas.length;
    await abierto.cerrar();

    const sha256 = huellaArchivo(contenidos);
    const grupo = randomUUID();
    const claves = contenidos.map((_, i) => `${prefijo(notaria, solicitud)}${grupo}-${i + 1}`);
    const nombre =
      clase === "pdf" || partes.length === 1 ? (partes[0]?.nombre ?? "") : `${partes.length} fotos`;
    const registrar = async (tx: Tx) => {
      const a = await abrir(tx, solicitud, base, "cambiar");
      // Se cortó la señal antes de la respuesta y se volvió a subir: ya está.
      const igual = a.archivos.find((x) => x.sha256 === sha256);
      if (igual && igual.estado !== "fallo") return { id: igual.id, repetido: true };
      // Si había fallado, se vuelve a leer el que ya está guardado.
      const [d] = igual
        ? await tx
            .update(documentos)
            .set({ estado: "en cola", motivo: null })
            .where(eq(documentos.id, igual.id))
            .returning()
        : await tx
            .insert(documentos)
            .values({
              notariaId: notaria,
              solicitudId: solicitud,
              nombre,
              clase,
              claves,
              sha256,
              paginas,
            })
            .returning();
      if (!d) throw new Error("No se guardó");
      const archivos = [...a.archivos.filter((x) => x !== igual), d];
      await guardar(tx, { ...a, archivos }, { actualizada: new Date(), aviso: null });
      await trabajos.encolar(tx, "leer", { notaria, solicitud, documento: d.id });
      return { id: d.id, repetido: Boolean(igual) };
    };
    let subido: Awaited<ReturnType<typeof registrar>>;
    try {
      await Promise.all(claves.map((k, i) => almacen.guardar(k, contenidos[i] as Buffer)));
      subido = await mia(req, registrar);
    } catch (e) {
      // Sin su fila en la base nadie volvería a encontrarlos, ni la purga.
      await almacen.borrarUnos(claves);
      throw e;
    }
    if (subido.repetido) await almacen.borrarUnos(claves);
    return res.status(201).send({ id: subido.id });
  });

  app.delete("/api/solicitudes/:id/archivos/:archivo", trabajador, async (req): Promise<SolicitudVista> => {
    const id = parametro(req, "id");
    const archivoId = parametro(req, "archivo");
    const { notaria } = quien(req);
    const { vista, claves } = await mia(req, async (tx) => {
      const a = await abrir(tx, id, base, "cambiar");
      const archivo = a.archivos.find((x) => x.id === archivoId);
      if (!archivo) throw noExiste();
      await tx.delete(documentos).where(and(eq(documentos.id, archivoId), eq(documentos.solicitudId, id)));
      return { vista: await seguir(tx, sinArchivo(a, archivoId), notaria), claves: archivo.claves };
    });
    await almacen.borrarUnos(claves);
    return vista;
  });

  app.get("/api/solicitudes/:id/archivos/:archivo/paginas/:n", trabajador, async (req, res) => {
    const id = parametro(req, "id");
    const archivoId = parametro(req, "archivo");
    const n = Number((req.params as { n: string }).n);
    const [a] = await mia(req, (tx) =>
      tx
        .select()
        .from(documentos)
        .where(and(eq(documentos.id, archivoId), eq(documentos.solicitudId, id))),
    );
    if (!a || !Number.isInteger(n) || n < 1 || n > a.paginas) throw noExiste();
    const claves = a.clase === "pdf" ? a.claves : a.claves.slice(n - 1, n);
    const contenidos = await Promise.all(claves.map((k) => almacen.leer(k)));
    const abierto = await abrirArchivo(
      a.clase === "pdf"
        ? { clase: "pdf", contenido: contenidos[0] as Buffer }
        : { clase: "fotos", contenidos },
      a.clase === "pdf" ? [n] : undefined,
    );
    try {
      const pagina = abierto.paginas[0];
      if (!pagina) throw noExiste();
      const recuadro = recuadroDe(req);
      const jpeg = recuadro ? await pagina.recorte(recuadro) : (await pagina.imagen()).jpeg;
      return res.type("image/jpeg").send(jpeg);
    } finally {
      await abierto.cerrar();
    }
  });

  // --- Redacción ---

  app.post("/api/solicitudes/:id/redactar", trabajador, async (req): Promise<Redaccion> => {
    const id = parametro(req, "id");
    const { campo, nota } = PedirRedaccion.parse(req.body);
    const def = base.campos[campo];
    if (!def?.redacta) throw new ErrorApi(400, "campo", "Ese dato no se redacta con IA.");
    await mia(req, (tx) => abrir(tx, id, base), "leer");
    const { notaria } = quien(req);
    return {
      texto: await trabajos.redactar(
        { notaria, solicitud: id },
        { nombre: def.nombre, guia: def.redacta, nota },
      ),
    };
  });

  // --- Descarga ---

  for (const formato of ["docx", "pdf"] as const)
    app.get(`/api/solicitudes/:id/minuta.${formato}`, trabajador, async (req, res) => {
      const id = parametro(req, "id");
      const borrador = (req.query as { borrador?: string }).borrador === "1";
      const { minuta, actos } = await mia(
        req,
        async (tx) => {
          const a = await abrir(tx, id, base);
          const c = calcular(a);
          if (!borrador && c.estado !== "lista")
            throw new ErrorApi(
              409,
              "pendientes",
              "Todavía hay algo por resolver. Puedes descargar un borrador.",
            );
          if (!c.minuta.length) throw new ErrorApi(409, "pendientes", "Elige primero el tipo de minuta.");
          return { minuta: c.minuta, actos: a.caso.actos.map((x) => x.id) };
        },
        "leer",
      );
      const archivo = await exportMinute(minuta, { formato, borrador, gotenberg: config.GOTENBERG_URL });
      await mia(req, (tx) =>
        anotar(tx, req, "descargó", id, { actos, formato, borrador, version: config.VERSION }),
      );
      return res
        .type(
          formato === "pdf"
            ? "application/pdf"
            : "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        )
        .header(
          "content-disposition",
          `attachment; filename="minuta${borrador ? "-borrador" : ""}.${formato}"`,
        )
        .send(archivo);
    });
}

function recuadroDe(req: FastifyRequest): Recuadro | undefined {
  const { r } = req.query as { r?: string };
  const v = (r ?? "").split(",").map(Number);
  const [x1 = 0, y1 = 0, x2 = 0, y2 = 0] = v;
  const bien = v.length === 4 && v.every((x) => x >= 0 && x <= 1) && x2 - x1 > 0.01 && y2 - y1 > 0.01;
  return bien ? [x1, y1, x2, y2] : undefined;
}

export function vistaCatalogo(catalogo: Catalogo): Omit<CatalogoVista, "frecuentes"> {
  const todos = { ...catalogo.noDisponibles, ...catalogo.actos };
  return {
    tipos: searchActs("", catalogo).map((t) => ({ ...t, sinonimos: todos[t.id]?.sinonimos ?? [] })),
    papeles: Object.fromEntries(
      Object.entries(catalogo.actos).map(([id, a]: [string, Acto]) => [
        id,
        Object.fromEntries(
          Object.entries(a.papeles).map(([p, { etiqueta, tipo }]) => [p, { etiqueta, tipo }]),
        ),
      ]),
    ),
    campos: Object.fromEntries(
      Object.entries(catalogo.campos).map(([id, c]) => [
        id,
        {
          nombre: c.nombre,
          tipo: c.tipo,
          multiple: c.multiple,
          puedeFaltar: puedeFaltar(catalogo, id),
          ...(c.opciones ? { opciones: c.opciones } : {}),
          ...(c.redacta ? { seRedacta: true } : {}),
        },
      ]),
    ),
    documentos: Object.fromEntries(
      Object.entries(catalogo.documentos).map(([id, d]) => [id, { nombre: d.nombre, campos: d.campos }]),
    ),
  };
}

/** Las combinaciones más usadas, con lo que sigue disponible. */
function frecuentes(casos: { actos: { id: string }[] }[], catalogo: Catalogo): string[][] {
  const veces = new Map<string, number>();
  for (const { actos } of casos) {
    const [principal, ...otros] = actos.map((a) => a.id);
    if (!principal || !actos.every((a) => catalogo.actos[a.id])) continue;
    const k = [principal, ...otros.sort()].join(" ");
    veces.set(k, (veces.get(k) ?? 0) + 1);
  }
  return [...veces]
    .sort(([, a], [, b]) => b - a)
    .slice(0, 4)
    .map(([k]) => k.split(" "));
}
