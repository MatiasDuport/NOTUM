// Lo que hace la IA, en segundo plano. Nunca espera a Claude ni al almacén con una transacción abierta.
import { and, eq, gte, inArray, sql, sum } from "drizzle-orm";
import { fromDrizzle, type JobWithMetadata, PgBoss } from "pg-boss";
import { type BD, type Tx, withNotaria } from "#db/contexto.ts";
import { consumo, documentos, notarias, solicitudes } from "#db/schema.ts";
import type { Catalogo } from "#sdk/catalogo.ts";
import type { ClienteIA, crearClienteIA } from "#sdk/claude.ts";
import { extractDocuments, LecturaImposible } from "#sdk/extractDocuments.ts";
import { type Abierto, ArchivoRechazado, abrirArchivo } from "#sdk/paginas.ts";
import { redactar } from "#sdk/redactar.ts";
import { porReleer, releer } from "#sdk/releer.ts";
import { reviewCase } from "#sdk/reviewCase.ts";
import { Turnos } from "#sdk/turnos.ts";
import type { Documento, Pendiente } from "#shared/caso.ts";
import type { Almacen } from "./almacen.ts";
import { descifrar } from "./cifrado.ts";
import { ErrorApi, sanear } from "./errores.ts";
import { type Archivo, abrir, calcular, faltaRepasar, guardar, leyendo } from "./solicitudes.ts";

/** Crea el cliente de Claude. Las pruebas ponen uno simulado; `archivo` les dice qué se está leyendo. */
export type CrearIA = (
  op: Parameters<typeof crearClienteIA>[0] & { archivo?: { sha256: string } },
) => ClienteIA;

type Datos = { notaria: string; solicitud: string; documento?: string };
type Trabajo = Pick<JobWithMetadata<Datos>, "data" | "retryCount" | "retryLimit">;

/** No sirve reintentar: hace falta que alguien haga algo. El mensaje dice qué y a quién acudir. */
export class IADetenida extends Error {
  constructor(mensaje: string) {
    super(mensaje);
    this.name = "IADetenida";
  }
}
const LIMITE = "Se alcanzó el límite mensual de lectura con IA. Pide a soporte de NOTUM que lo amplíe.";
const SIN_CLAVE = "La lectura con IA no está configurada. Escribe a soporte de NOTUM.";
const CLAVE_MALA = "La clave de lectura con IA no funciona. Escribe a soporte de NOTUM.";
const SUSPENDIDA = "El acceso de esta notaría está suspendido. Escribe a soporte de NOTUM.";
const CAIDA = "La lectura con IA no responde ahora. Reinténtalo en unos minutos o escribe los datos.";
const MANO = "No se pudo leer. Súbelo de nuevo, en partes, o escribe sus datos.";

const SIN_REDACTAR =
  "La IA no logró redactarlo sin agregar datos. Escribe la nota con más detalle o redacta el texto.";

/** Llamadas a Claude a la vez por solicitud. */
const A_LA_VEZ = 24;
/** Archivos abiertos a la vez entre todas las solicitudes: cada PDF ocupa unos 170 MB. */
const ABIERTOS = 8;

/** La solicitud se borró mientras tanto. Otro error no se tapa: se reintenta. */
const noEsta = (e: unknown): null => {
  if (e instanceof ErrorApi && e.estado === 404) return null;
  throw e;
};

/** Como Promise.all, pero espera a las demás antes de fallar: comparten el archivo abierto. */
async function todas(promesas: Promise<unknown>[]): Promise<void> {
  const fallo = (await Promise.allSettled(promesas)).find((r) => r.status === "rejected");
  if (fallo) throw fallo.reason;
}

/** Gasto del mes en curso, en hora de Colombia. */
export const inicioDelMes = sql`date_trunc('month', now() at time zone 'America/Bogota') at time zone 'America/Bogota'`;

export type Trabajos = ReturnType<typeof crearTrabajos>;

export function crearTrabajos(op: {
  bd: BD;
  url: string;
  almacen: Almacen;
  catalogo: Catalogo;
  llave: Buffer;
  crearIA: CrearIA;
  avisar: (e: unknown, donde: string) => void;
}) {
  const { bd, almacen, avisar } = op;
  const boss = new PgBoss({
    connectionString: op.url,
    max: 4,
    migrate: false,
    createSchema: false,
    // El rol de la aplicación no es dueño de los índices.
    reindex: false,
    monitorVacuum: false,
    superviseIntervalSeconds: 10,
    monitorIntervalSeconds: 10,
  });
  boss.on("error", (e) => avisar(e, "cola"));

  // shortcut: turnos en memoria, valen con un solo proceso; con dos, contarlos en PostgreSQL.
  const abiertos = new Turnos(ABIERTOS);
  const turnos = new Map<string, Turnos>();
  const conTurno = async <T>(solicitud: string, fn: () => Promise<T>): Promise<T> => {
    const t = turnos.get(solicitud) ?? new Turnos(A_LA_VEZ);
    turnos.set(solicitud, t);
    try {
      return await t.usar(fn);
    } finally {
      if (t.ocioso) turnos.delete(solicitud);
    }
  };

  const encolar = (tx: Tx, cola: "leer" | "repasar", data: Datos) =>
    boss.send(cola, data, {
      db: fromDrizzle(tx, sql),
      singletonKey: data.documento ?? data.solicitud,
    });

  /** El cliente de Claude de una notaría: antes de cada llamada comprueba que siga activa y con saldo. */
  async function clienteDe(d: Datos, archivo?: Archivo): Promise<ClienteIA> {
    const [n] = await bd.select().from(notarias).where(eq(notarias.id, d.notaria));
    if (!n?.claveIA) throw new IADetenida(SIN_CLAVE);
    const ia = op.crearIA({
      apiKey: descifrar(n.claveIA, op.llave, `ia:${n.id}`),
      ...(archivo ? { archivo: { sha256: archivo.sha256 } } : {}),
      autorizar: async () => {
        const [actual] = await bd
          .select({ estado: notarias.estado, limite: notarias.limiteUsd })
          .from(notarias)
          .where(eq(notarias.id, d.notaria));
        if (actual?.estado !== "activa") throw new IADetenida(SUSPENDIDA);
        // shortcut: no reserva lo que ya está en curso, así que puede pasarse por unas 36 llamadas (centavos).
        if ((await gastoDelMes(bd, d.notaria)) >= actual.limite) throw new IADetenida(LIMITE);
      },
      registrar: async (uso) => {
        await withNotaria(bd, d.notaria, (tx) =>
          tx.insert(consumo).values({ notariaId: d.notaria, solicitudId: d.solicitud, ...uso }),
        );
      },
    });
    return { pedir: (p) => conTurno(d.solicitud, () => ia.pedir(p)) };
  }

  /** Qué decirle a la persona si no se va a reintentar; null = reintentar. */
  function definitivo(e: unknown, t: Trabajo): string | null {
    if (e instanceof IADetenida || e instanceof LecturaImposible || e instanceof ArchivoRechazado)
      return e.message;
    const estado = (e as { status?: unknown } | null)?.status;
    if (estado === 401 || estado === 403) return CLAVE_MALA;
    if (estado === 400 || estado === 413) return MANO;
    return t.retryCount >= t.retryLimit ? CAIDA : null;
  }
  /** Redacta en el momento: hay alguien esperando, así que nada se reintenta en segundo plano. */
  async function redactarYa(d: Datos, que: Parameters<typeof redactar>[0]): Promise<string> {
    const texto = await clienteDe(d)
      .then((ia) => redactar(que, ia))
      .catch((e) => {
        const aviso = definitivo(e, { data: d, retryCount: 1, retryLimit: 1 });
        if (!(e instanceof IADetenida)) avisar(e, "redactar");
        throw new ErrorApi(503, "ia", aviso ?? CAIDA);
      });
    if (!texto) throw new ErrorApi(422, "redaccion", SIN_REDACTAR);
    return texto;
  }
  /** pg-boss guarda el error: que no lleve nada del expediente. */
  const reintentar = (e: unknown, donde: string): never => {
    avisar(e, donde);
    const { nombre, codigo, estado } = sanear(e);
    const limpio = new Error([nombre, codigo, estado].filter(Boolean).join(" "));
    delete limpio.stack;
    throw limpio;
  };

  const conAbierto = <T>(a: Archivo, fn: (abierto: Abierto) => Promise<T>): Promise<T> =>
    abiertos.usar(async () => {
      const [primero, ...resto] = await Promise.all(a.claves.map((k) => almacen.leer(k)));
      if (!primero) throw new ArchivoRechazado("danado");
      const abierto = await abrirArchivo(
        a.clase === "pdf"
          ? { clase: "pdf", contenido: primero }
          : { clase: "fotos", contenidos: [primero, ...resto] },
      );
      try {
        return await fn(abierto);
      } finally {
        await abierto.cerrar();
      }
    });

  /** Al terminar un archivo, la relectura espera a que no quede ninguno leyéndose. */
  async function terminar(tx: Tx, d: Datos): Promise<void> {
    const a = await abrir(tx, d.solicitud, op.catalogo, "cambiar").catch(noEsta);
    if (!a) return;
    const repasando = faltaRepasar(a, calcular(a).pendientes);
    await guardar(tx, a, { repasando });
    if (repasando) await encolar(tx, "repasar", { notaria: d.notaria, solicitud: d.solicitud });
  }

  async function leer(t: Trabajo): Promise<void> {
    const d = t.data;
    const id = d.documento ?? "";
    const acabar = (cambio: Partial<Archivo>) =>
      withNotaria(bd, d.notaria, async (tx) => {
        await tx.update(documentos).set(cambio).where(eq(documentos.id, id));
        await terminar(tx, d);
      });
    try {
      const [archivo, igual] = await withNotaria(bd, d.notaria, async (tx) => {
        const [suyo] = await tx
          .update(documentos)
          .set({ estado: "leyendo" })
          .where(and(eq(documentos.id, id), inArray(documentos.estado, ["en cola", "leyendo"])))
          .returning();
        if (!suyo) return [];
        // El mismo archivo ya leído en esta notaría no se paga dos veces.
        const [otro] = await tx
          .select({ leidos: documentos.leidos })
          .from(documentos)
          .where(
            and(
              eq(documentos.notariaId, d.notaria),
              eq(documentos.sha256, suyo.sha256),
              eq(documentos.estado, "leido"),
              // Lo que llenó una persona no es una lectura.
              sql`${documentos.leidos}->0 ? 'lecturas'`,
            ),
          )
          .limit(1);
        return [suyo, otro];
      });
      if (!archivo) return;
      let leidos: Documento[] | undefined = igual?.leidos;
      if (!leidos) {
        const ia = await clienteDe(d, archivo);
        leidos = await conAbierto(archivo, (abierto) => extractDocuments(abierto, op.catalogo, ia));
      }
      await acabar({ estado: "leido", motivo: null, leidos });
    } catch (e) {
      const motivo = definitivo(e, t);
      if (!motivo) return reintentar(e, "leer");
      if (!(e instanceof IADetenida)) avisar(e, "leer");
      await acabar({ estado: "fallo", motivo });
    }
  }

  /** Relee lo dudoso que usa la solicitud y, cuando ya no quedan preguntas, hace la revisión única. */
  async function repasar(t: Trabajo): Promise<void> {
    const d = t.data;
    const cargar = () =>
      withNotaria(bd, d.notaria, (tx) => abrir(tx, d.solicitud, op.catalogo), "leer").catch(noEsta);
    const cerrar = (aviso: string | null, hallazgosIA?: Pendiente[]) =>
      withNotaria(bd, d.notaria, async (tx) => {
        const a = await abrir(tx, d.solicitud, op.catalogo, "cambiar").catch(noEsta);
        if (!a) return;
        if (hallazgosIA) a.caso = { ...a.caso, hallazgosIA };
        const nuevo = { ...a, fila: { ...a.fila, aviso } };
        // Lo que cambió mientras tanto puede pedir otra vuelta; con un aviso, espera a una persona.
        const otra = !aviso && faltaRepasar(nuevo, calcular(nuevo).pendientes);
        await guardar(tx, nuevo, { repasando: otra, aviso });
        if (otra) await encolar(tx, "repasar", d);
      });
    try {
      const a = await cargar();
      if (!a) return;
      // Se cierra con la fila bloqueada: si la última lectura está terminando, su aviso no se pierde.
      if (a.archivos.some(leyendo)) return cerrar(null);
      const faltan = Object.entries(porReleer(a.caso, a.catalogo));
      if (faltan.length) {
        await todas(
          [...Map.groupBy(faltan, ([id]) => id.split("/")[0] as string)].map(async ([archivoId, suyos]) => {
            const archivo = a.archivos.find((x) => x.id === archivoId);
            if (!archivo) return;
            const ia = await clienteDe(d, archivo);
            await conAbierto(archivo, (abierto) =>
              todas(
                suyos.map(async ([id, campos]) => {
                  const doc = a.caso.documentos[id];
                  if (!doc) return;
                  const nuevo = await releer(abierto, doc, campos, a.catalogo, ia);
                  const i = Number(id.split("/")[1]) - 1;
                  await withNotaria(bd, d.notaria, (tx) =>
                    tx
                      .update(documentos)
                      .set({
                        leidos: sql`jsonb_set(${documentos.leidos}, array[${String(i)}], ${JSON.stringify(nuevo)}::jsonb)`,
                      })
                      .where(eq(documentos.id, archivo.id)),
                  );
                }),
              ),
            );
          }),
        );
        return cerrar(null);
      }
      if (faltaRepasar(a, calcular(a).pendientes)) {
        const hallazgos = await reviewCase(a.caso, a.catalogo, a.notaria, await clienteDe(d));
        return cerrar(hallazgos ? null : CAIDA, hallazgos ?? undefined);
      }
      return cerrar(null);
    } catch (e) {
      const aviso = definitivo(e, t);
      if (!aviso) return reintentar(e, "repasar");
      if (!(e instanceof IADetenida)) avisar(e, "repasar");
      await cerrar(aviso);
    }
  }

  async function abandonar({ data: d }: Trabajo): Promise<void> {
    await withNotaria(bd, d.notaria, async (tx) => {
      if (d.documento)
        await tx
          .update(documentos)
          .set({ estado: "fallo", motivo: MANO })
          .where(and(eq(documentos.id, d.documento), inArray(documentos.estado, ["en cola", "leyendo"])));
      const a = await abrir(tx, d.solicitud, op.catalogo, "cambiar").catch(noEsta);
      if (a) await guardar(tx, a, d.documento ? {} : { repasando: false, aviso: CAIDA });
    });
  }

  return {
    encolar,
    redactar: redactarYa,
    leer,
    repasar,
    async iniciar(): Promise<void> {
      await boss.start();
      const opciones = { includeMetadata: true, pollingIntervalSeconds: 0.5 } as const;
      const uno =
        (fn: (t: Trabajo) => Promise<void>) =>
        async ([t]: JobWithMetadata<Datos>[]): Promise<void> => {
          if (t) await fn(t);
        };
      await boss.work("leer", { ...opciones, localConcurrency: ABIERTOS }, uno(leer));
      await boss.work("repasar", { ...opciones, localConcurrency: 4 }, uno(repasar));
      await boss.work("abandonados", { ...opciones, pollingIntervalSeconds: 5 }, uno(abandonar));
    },
    /** Lo que esté a medias vuelve a la cola y se retoma al arrancar. */
    detener: () => boss.stop({ graceful: true, timeout: 2000 }),
  };
}

export async function gastoDelMes(bd: BD, notaria: string): Promise<number> {
  const [r] = await withNotaria(bd, notaria, (tx) =>
    tx
      .select({ total: sum(consumo.costo) })
      .from(consumo)
      .where(and(eq(consumo.notariaId, notaria), gte(consumo.creado, inicioDelMes))),
  );
  return Number(r?.total ?? 0);
}

/** Vuelve a poner en cola los archivos que fallaron, o la revisión pendiente. */
export async function reintentarTodo(
  tx: Tx,
  trabajos: Trabajos,
  notaria: string,
  solicitud: string,
): Promise<void> {
  const fallidos = await tx
    .update(documentos)
    .set({ estado: "en cola", motivo: null })
    .where(and(eq(documentos.solicitudId, solicitud), eq(documentos.estado, "fallo")))
    .returning({ id: documentos.id });
  for (const { id } of fallidos) await trabajos.encolar(tx, "leer", { notaria, solicitud, documento: id });
  await tx
    .update(solicitudes)
    .set({ aviso: null, repasando: true, estado: "leyendo" })
    .where(eq(solicitudes.id, solicitud));
  await trabajos.encolar(tx, "repasar", { notaria, solicitud });
}
