// Una solicitud: cómo se arma a partir de sus filas, qué ve el trabajador y qué puede cambiar.
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { and, asc, eq } from "drizzle-orm";
import type { Tx } from "#db/contexto.ts";
import { actos, documentos, eventos, notarias, solicitudes } from "#db/schema.ts";
import { type Catalogo, cargarCatalogo, sinRetirados } from "#sdk/catalogo.ts";
import { Contexto, claseDeEntidad } from "#sdk/contexto.ts";
import { generateMinute } from "#sdk/generateMinute.ts";
import { liquidar } from "#sdk/liquidar.ts";
import { porReleer } from "#sdk/releer.ts";
import { requisitosDe } from "#sdk/resolveRequirements.ts";
import { confirmar, idNuevo, puedeFaltar, responder } from "#sdk/responder.ts";
import { dichos, IDENTIDAD, unirHechos } from "#sdk/unirHechos.ts";
import { asignarPapeles, nombrar, validateCase } from "#sdk/validateCase.ts";
import { normalizar, partir, type TipoCampo } from "#sdk/valores.ts";
import type { ArchivoVista, Cambio, EntidadVista, Lugar, SolicitudVista } from "#shared/api.ts";
import { type Caso, type Documento, ILEGIBLE, type Pendiente } from "#shared/caso.ts";
import { type Bloque, dejaHueco, type Entorno, enParrafos } from "#shared/minuta.ts";
import { ErrorApi, noExiste } from "./errores.ts";

// --- Catálogo desplegado --------------------------------------------------------------------------

const CARPETA = join(import.meta.dirname, "../../catalogo");
const BASE = cargarCatalogo(CARPETA);
const huella = (rutas: string[]) => {
  const h = createHash("sha256");
  for (const r of rutas) h.update(r.replaceAll("\\", "/")).update(readFileSync(join(CARPETA, r)));
  return h.digest("hex").slice(0, 16);
};
/** Cambia con el texto o las reglas de cualquier acto: marca las cláusulas que cambian al desplegar. */
export const VERSION_CATALOGO = huella(
  readdirSync(CARPETA, { recursive: true, encoding: "utf8" })
    .filter((f) => /\.(yaml|liquid)$/.test(f) && !/[\\/]casos\.yaml$/.test(f))
    .sort(),
);
/** Cambia con lo que se le pide a Claude: una lectura anterior no se reutiliza. */
const VERSION_LECTURA = huella(["campos.yaml", "documentos.yaml"]);
export const huellaArchivo = (contenidos: Buffer[]): string => {
  const h = createHash("sha256").update(VERSION_LECTURA);
  for (const c of contenidos) h.update(createHash("sha256").update(c).digest());
  return h.digest("hex");
};

export async function catalogoVigente(tx: Pick<Tx, "select">, base = BASE): Promise<Catalogo> {
  const retirados = await tx.select({ id: actos.id }).from(actos);
  return retirados.length
    ? sinRetirados(
        base,
        retirados.map((r) => r.id),
      )
    : base;
}

// --- Cargar ---------------------------------------------------------------------------------------

export type Archivo = typeof documentos.$inferSelect;
export type Abierta = {
  fila: typeof solicitudes.$inferSelect;
  archivos: Archivo[];
  caso: Caso;
  notaria: Entorno;
  catalogo: Catalogo;
};

/** `para` = "cambiar": bloquea la fila para que dos cambios a la vez no se pisen. */
export async function abrir(tx: Tx, id: string, base: Catalogo, para?: "cambiar"): Promise<Abierta> {
  const consulta = tx.select().from(solicitudes).where(eq(solicitudes.id, id));
  const [fila] = await (para ? consulta.for("update") : consulta);
  if (!fila) throw noExiste();
  const [n] = await tx
    .select({ datos: notarias.datos })
    .from(notarias)
    .where(eq(notarias.id, fila.notariaId));
  if (!n) throw noExiste();
  const archivos = await tx
    .select()
    .from(documentos)
    .where(eq(documentos.solicitudId, id))
    .orderBy(asc(documentos.id));
  return {
    fila,
    archivos,
    caso: armarCaso(fila.caso, archivos),
    notaria: n.datos,
    catalogo: await catalogoVigente(tx, base),
  };
}

const armarCaso = (guardado: Omit<Caso, "documentos">, archivos: Archivo[]): Caso => ({
  ...guardado,
  documentos: Object.fromEntries(
    archivos.flatMap((a) =>
      a.estado === "leido" ? a.leidos.map((d, i) => [`${a.id}/${i + 1}`, d] as const) : [],
    ),
  ),
});
const sinDocumentos = ({ documentos: _, ...resto }: Caso) => resto;

// --- Estado ---------------------------------------------------------------------------------------

export type Calculo = { pendientes: Pendiente[]; minuta: Bloque[]; estado: SolicitudVista["estado"] };

export const leyendo = (a: Pick<Archivo, "estado">) => a.estado === "en cola" || a.estado === "leyendo";

/** Todo se calcula a partir del caso: nada de esto se guarda como cierto. */
export function calcular({ fila, archivos, caso, notaria, catalogo }: Abierta): Calculo {
  const pendientes: Pendiente[] = archivos.flatMap((a) =>
    a.estado === "fallo"
      ? [
          {
            id: `archivo/${a.id}`,
            efecto: "bloquea",
            mensaje: `No se pudo leer ${a.nombre}. ${a.motivo ?? ""}`.trim(),
            documento: `${a.id}/1`,
          },
        ]
      : [],
  );
  pendientes.push(...validateCase(caso, catalogo, notaria));
  const bloqueada = pendientes.some((p) => p.efecto === "bloquea");
  // Si la IA no pudo hacer la revisión final, una persona decide si sigue sin ella.
  if (fila.aviso && !bloqueada && !caso.hallazgosIA && !caso.cerrados.includes("sin-revision"))
    pendientes.push({
      id: "sin-revision",
      efecto: "advierte",
      mensaje: "Falta la revisión final con IA. Reinténtala o revisa tú la minuta.",
    });
  const minuta = caso.actos.length
    ? generateMinute(caso, catalogo, notaria, fila.minuta, fila.catalogo !== VERSION_CATALOGO)
    : [];
  const estado =
    archivos.some(leyendo) || fila.repasando
      ? "leyendo"
      : pendientes.length || minuta.some((b) => b.revisar)
        ? archivos.length || caso.correcciones.mano
          ? "con preguntas"
          : "borrador"
        : "lista";
  return { pendientes, minuta, estado };
}

/** La minuta y, al final, las cláusulas editadas que ahora no salen en ella: si vuelven, vuelven editadas. */
function conApartadas(minuta: Bloque[], previa: Bloque[]): Bloque[] {
  const salen = new Set(minuta.map((b) => b.id));
  return [...minuta, ...previa.filter((b) => b.editado && !salen.has(b.id))];
}

/** Las cláusulas editadas de una entidad que cambió de id pasan a las de su id nuevo, si no estaban ya editadas. */
function mudarEditadas(minuta: Bloque[], de: string, a: string): Bloque[] {
  if (de === a) return minuta;
  const editadas = new Set(minuta.filter((b) => b.editado).map((b) => b.id));
  const destino = (b: Bloque) =>
    b.editado && b.id.endsWith(`/${de}`) ? `${b.id.slice(0, -de.length)}${a}` : b.id;
  const mudadas = minuta.flatMap((b) => {
    const id = destino(b);
    return id !== b.id && !editadas.has(id) ? [{ previa: b.id, bloque: { ...b, id } }] : [];
  });
  const sobran = new Set(mudadas.flatMap((m) => [m.previa, m.bloque.id]));
  return [...minuta.filter((b) => !sobran.has(b.id)), ...mudadas.map((m) => m.bloque)];
}

/** Si a la IA le queda algo por hacer: releer lo dudoso que se usa o la revisión única. */
export function faltaRepasar(a: Abierta, pendientes: Pendiente[]): boolean {
  if (a.archivos.some(leyendo) || !Object.keys(a.caso.documentos).length || !a.caso.actos.length)
    return false;
  return (
    Object.keys(porReleer(a.caso, a.catalogo)).length > 0 ||
    (!a.caso.hallazgosIA &&
      !a.caso.cerrados.includes("sin-revision") &&
      !pendientes.some((p) => p.efecto === "bloquea"))
  );
}

/** Los nombres de quienes intervienen en el acto principal y el inmueble. */
function titular({ caso, catalogo, notaria }: Abierta): string {
  const ctx = new Contexto(caso, catalogo, notaria);
  const [principal] = asignarPapeles(caso, catalogo, notaria);
  const quienes = [...new Set(Object.values(principal?.papeles ?? {}).flat())];
  return quienes
    .filter((e) => ["persona", "inmueble"].includes(claseDeEntidad(e)))
    .map((e) => nombrar(ctx, e))
    .join(" · ")
    .slice(0, 300);
}

/** Guarda lo calculado. No sube la versión: eso es solo de los cambios de personas. */
export async function guardar(tx: Tx, a: Abierta, extra: Partial<Abierta["fila"]> = {}): Promise<Calculo> {
  const abierta = { ...a, fila: { ...a.fila, ...extra } };
  const calculo = calcular(abierta);
  await tx
    .update(solicitudes)
    .set({
      ...extra,
      caso: sinDocumentos(a.caso),
      minuta: conApartadas(calculo.minuta, abierta.fila.minuta),
      catalogo: VERSION_CATALOGO,
      estado: calculo.estado,
      titulo: titular(abierta),
    })
    .where(eq(solicitudes.id, a.fila.id));
  return calculo;
}

// --- Vista ----------------------------------------------------------------------------------------

export function ver(a: Abierta): SolicitudVista {
  const { fila, archivos, caso, catalogo, notaria } = a;
  const { pendientes, minuta, estado } = calcular(a);
  const ctx = new Contexto(caso, catalogo, notaria);
  const dicho = dichos(caso, catalogo);

  const lugarDe = (documento: string, pagina?: number): Lugar | undefined => {
    const [archivo = ""] = documento.split("/");
    const doc = caso.documentos[documento];
    const p = doc?.paginas.find((x) => x.n === pagina) ?? doc?.paginas[0];
    if (!p) return archivos.some((x) => x.id === archivo) ? { archivo, pagina: 1 } : undefined;
    return { archivo, pagina: p.n, ...(p.recuadro ? { recuadro: p.recuadro } : {}) };
  };
  const conLugar = (entidad?: string, campo?: string, documento?: string): { lugar?: Lugar } => {
    const suyos = dicho.filter(
      (d) => d.entidad === entidad && d.campo === campo && caso.documentos[d.documento],
    );
    const d = suyos.find((x) => x.documento === documento) ?? suyos.find((x) => x.pagina) ?? suyos[0];
    const donde = documento ?? d?.documento;
    const lugar = donde && lugarDe(donde, d?.documento === donde ? d.pagina : undefined);
    return lugar ? { lugar } : {};
  };

  const entidades = new Map<string, EntidadVista>();
  for (const h of ctx.hechos) {
    if (!(h.campo in catalogo.campos) || claseDeEntidad(h.entidad) === "anotacion") continue;
    const e = entidades.get(h.entidad) ?? { id: h.entidad, nombre: nombrar(ctx, h.entidad), datos: [] };
    e.datos.push({
      campo: h.campo,
      valores: h.valores,
      respaldo: h.respaldo,
      enConflicto: h.enConflicto,
      ...conLugar(h.entidad, h.campo),
    });
    entidades.set(h.entidad, e);
  }

  return {
    id: fila.id,
    version: fila.version,
    titulo: fila.titulo,
    estado,
    ...(fila.aviso ? { aviso: fila.aviso } : {}),
    actos: asignarPapeles(caso, catalogo, notaria).map(({ id, papeles }) => ({
      id,
      papeles: papeles ?? {},
      aMano: Object.keys(caso.actos.find((x) => x.id === id)?.papeles ?? {}),
    })),
    archivos: archivos.map(
      (x): ArchivoVista => ({
        id: x.id,
        nombre: x.nombre,
        paginas: x.paginas,
        estado: x.estado,
        ...(x.motivo ? { motivo: x.motivo } : {}),
        documentos: x.leidos.map((d, i) => {
          const id = `${x.id}/${i + 1}`;
          const tipo = caso.correcciones[id]?.tipo ?? d.tipo;
          const nombre = catalogo.documentos[tipo]?.nombre ?? "Sin reconocer";
          return { id, tipo, nombre, paginas: d.paginas.map((p) => p.n) };
        }),
      }),
    ),
    requisitos: requisitosDe(ctx)
      .filter((r) => r.documentos.length)
      .map((r) => ({
        id: r.id,
        nombre: r.nombre,
        ...(r.entidad ? { de: nombrar(ctx, r.entidad) } : {}),
        efecto: r.efecto,
        aportado: r.aportado.length > 0,
      })),
    pendientes: pendientes.map((p) => ({
      ...p,
      ...conLugar(p.entidad, p.campo, p.documento),
      ...(p.id.startsWith("confirmar/")
        ? {
            datos: dicho
              .filter(
                (d) => d.documento === p.documento && d.valor !== ILEGIBLE && d.campo in catalogo.campos,
              )
              .map(({ entidad, campo, valores }) => ({ entidad, campo, valores })),
          }
        : {}),
    })),
    entidades: [...entidades.values()],
    minuta,
    tarifa: liquidar(caso, catalogo, notaria),
  };
}

// --- Cambios --------------------------------------------------------------------------------------

const invalido = (mensaje: string) => new ErrorApi(422, "cambio", mensaje);

const EJEMPLO: Partial<Record<TipoCampo, string>> = {
  documento: "CC 1.234.567 o NIT 900.123.456-7",
  persona: "CC 1.234.567 o NIT 900.123.456-7",
  matricula: "50C-123456",
  inmueble: "50C-123456",
  dinero: "250.000.000, y menos de un billón",
  fecha: "2026-05-31",
  titulo: "1234 del 2015-03-10",
  entero: "un número, sin letras",
};
/** Lo que escribió una persona, en la forma que usa NOTUM. Lo que no se entiende se devuelve con un ejemplo. */
export function entender(def: Catalogo["campos"][string], escrito: string): string {
  const id = escrito.replace(/^(persona|inmueble|titulo):/, "");
  const leer = (tipo: TipoCampo, v: string) => {
    const n = normalizar(tipo, false, v);
    if (n === null || n === ILEGIBLE)
      throw invalido(`No se entiende "${v}". Escríbelo así: ${EJEMPLO[def.tipo] ?? "con letras y números"}.`);
    return n;
  };
  switch (def.tipo) {
    case "persona":
      return `persona:${leer("documento", id)}`;
    case "inmueble":
      return `inmueble:${leer("matricula", id)}`;
    case "titulo": {
      const [, numero = "", fecha = ""] =
        /^(.+?)[\s-]+(?:del?\s+)?(\d{4}-\d{2}-\d{2})$/.exec(id.slice(0, 200)) ?? [];
      return `titulo:${leer("numero", numero)}-${leer("fecha", fecha)}`;
    }
    default:
      return leer(def.tipo, escrito);
  }
}

/** Quita los papeles puestos a mano que nombran a alguien que ya no existe: se asignan de nuevo. */
function sinPapelesSueltos(caso: Caso, catalogo: Catalogo): Caso {
  const existen = new Set(unirHechos(caso, catalogo).map((h) => h.entidad));
  const actosNuevos = caso.actos.map(({ id, papeles }) => {
    const quedan = Object.entries(papeles ?? {}).filter(([, es]) => es.every((e) => existen.has(e)));
    return { id, ...(quedan.length ? { papeles: Object.fromEntries(quedan) } : {}) };
  });
  return { ...caso, actos: actosNuevos };
}

/** Escribe los datos de un archivo que Claude no leyó: una entidad por clase, sin lecturas que respaldar. */
function llenado(
  archivo: Archivo,
  como: string,
  datos: Record<string, string>,
  catalogo: Catalogo,
): Documento {
  const tipo = catalogo.documentos[como];
  if (!tipo) throw invalido("Ese tipo de documento no existe.");
  const porClase = Map.groupBy(Object.entries(datos), ([campo]) => {
    const def = catalogo.campos[campo];
    const simple = def && !def.multiple && !["persona", "inmueble", "titulo"].includes(def.tipo);
    if (!simple || !tipo.campos.includes(campo)) throw invalido(`${tipo.nombre} no trae ese dato.`);
    return claseDeEntidad(campo.replace(".", ":")) as Documento["entidades"][number]["clase"];
  });
  return {
    tipo: como,
    paginas: Array.from({ length: archivo.paginas }, (_, i) => ({ n: i + 1, texto: false })),
    entidades: [...porClase].map(([clase, suyos]) => ({
      clase,
      ref: `${clase}-1`,
      datos: suyos.map(([campo, valor]) => ({
        campo,
        valor: entender(catalogo.campos[campo] as Catalogo["campos"][string], valor),
      })),
    })),
  };
}

/** Aplica el cambio de una persona. Lanza un error si no tiene sentido. */
export async function cambiar(tx: Tx, a: Abierta, cambio: Cambio, usuarioId: string): Promise<Abierta> {
  const { catalogo, caso, notaria } = a;
  const con = (parte: Partial<Caso>): Abierta => ({ ...a, caso: { ...caso, ...parte } });
  const existeDocumento = (id: string) => {
    if (!caso.documentos[id]) throw invalido("Ese documento ya no está.");
  };
  const enActo = (id: string, papeles: (previos: Record<string, string[]>) => Record<string, string[]>) => {
    if (!caso.actos.some((x) => x.id === id) || !catalogo.actos[id])
      throw invalido("Ese acto no está marcado.");
    return con({
      actos: caso.actos.map((x) => (x.id === id ? { id, papeles: papeles(x.papeles ?? {}) } : x)),
    });
  };
  const bloque = (id: string, nuevo: (b: Bloque) => Bloque): Abierta => {
    const { minuta } = calcular(a);
    if (!minuta.some((b) => b.id === id)) throw invalido("Esa cláusula ya no está en la minuta.");
    return {
      ...a,
      fila: {
        ...a.fila,
        minuta: conApartadas(
          minuta.map((b) => (b.id === id ? nuevo(b) : b)),
          a.fila.minuta,
        ),
        catalogo: VERSION_CATALOGO,
      },
    };
  };

  switch (cambio.tipo) {
    case "actos": {
      const ids = [...new Set(cambio.actos)];
      const [tipo = ""] = ids;
      for (const id of ids) {
        if (!catalogo.actos[id] && !catalogo.noDisponibles[id]) throw invalido("Ese acto no existe.");
        if (id !== tipo && !catalogo.actos[tipo]?.admite.includes(id))
          throw invalido("Esa minuta no admite uno de los actos.");
      }
      return con({ actos: ids.map((id) => caso.actos.find((x) => x.id === id) ?? { id }) });
    }
    case "responder": {
      const { entidad, campo, valores } = cambio;
      const def = catalogo.campos[campo];
      if (!def || claseDeEntidad(campo.replace(".", ":")) !== claseDeEntidad(entidad))
        throw invalido("Ese dato no existe.");
      if (!def.multiple && valores.length > 1) throw invalido("Ese dato admite un solo valor.");
      if (def.multiple && !valores.length && !puedeFaltar(catalogo, campo))
        throw invalido("Di al menos uno.");
      const hechos = unirHechos(caso, catalogo);
      const existen = new Set(hechos.map((x) => x.entidad));
      if (entidad !== "negocio" && !existen.has(entidad)) {
        const clase = claseDeEntidad(entidad) as TipoCampo;
        if (entender({ ...def, tipo: clase }, entidad) !== entidad) throw invalido("Ese dato no existe.");
      }
      const h = hechos.find((x) => x.entidad === entidad && x.campo === campo);
      const preguntas = calcular(a).pendientes.filter((p) => p.entidad === entidad && p.campo === campo);
      const preguntado = preguntas.length > 0;
      // Lo que ofreció NOTUM ya está en su forma, y puede ser alguien cuyo número aún no se sabe.
      const ofrecidos = new Set([
        ...existen,
        ...preguntas.flatMap((p) => (p.opciones ?? []).flatMap(partir)),
      ]);
      if (h?.respaldo && h.respaldo !== "persona" && !preguntado) {
        const de = [...new Set(h.documentos.map((d) => caso.documentos[d]?.tipo ?? "mano"))];
        const entradas = h.documentos.map((d) => a.archivos.find((x) => d.startsWith(x.id))?.clase);
        // Nunca el valor: solo dónde falló lo que se aceptó sin preguntar.
        await tx.insert(eventos).values({
          notariaId: a.fila.notariaId,
          solicitudId: a.fila.id,
          usuarioId,
          tipo: "corrigió",
          detalle: { campo, respaldo: h.respaldo, documentos: de, entradas: [...new Set(entradas)] },
        });
      }
      const nuevo = responder(
        caso,
        catalogo,
        { entidad, campo },
        valores.map((v) => (ofrecidos.has(v) ? v : entender(def, v))),
      );
      if (!IDENTIDAD.has(campo)) return { ...a, caso: nuevo };
      const minuta = mudarEditadas(a.fila.minuta, entidad, idNuevo(caso, nuevo, catalogo, entidad));
      return { ...a, fila: { ...a.fila, minuta }, caso: sinPapelesSueltos(nuevo, catalogo) };
    }
    case "confirmar":
      existeDocumento(cambio.documento);
      return { ...a, caso: confirmar(caso, catalogo, cambio.documento) };
    case "papel": {
      const { acto, papel, entidades } = cambio;
      const def = catalogo.actos[acto]?.papeles[papel];
      if (!def || def.si) throw invalido("Ese papel no existe.");
      if (entidades?.some((e) => claseDeEntidad(e) !== def.tipo))
        throw invalido("Ese papel es de otra clase.");
      return enActo(acto, ({ [papel]: _, ...otros }) =>
        entidades ? { ...otros, [papel]: entidades } : otros,
      );
    }
    case "confirmar-papeles":
      return enActo(
        cambio.acto,
        () => asignarPapeles(caso, catalogo, notaria).find((x) => x.id === cambio.acto)?.papeles ?? {},
      );
    case "cerrar": {
      const p = calcular(a).pendientes.find((x) => x.id === cambio.pendiente);
      if (!p) return a;
      if (p.efecto === "bloquea") throw invalido("Eso hay que resolverlo: no basta con marcarlo.");
      return con({ cerrados: [...caso.cerrados, p.id] });
    }
    case "clasificar": {
      existeDocumento(cambio.documento);
      if (cambio.como !== "otro" && !catalogo.documentos[cambio.como])
        throw invalido("Ese tipo de documento no existe.");
      const previa = caso.correcciones[cambio.documento] ?? { entidades: [] };
      return con({
        correcciones: { ...caso.correcciones, [cambio.documento]: { ...previa, tipo: cambio.como } },
      });
    }
    case "llenar": {
      const archivo = a.archivos.find((x) => x.id === cambio.archivo);
      if (archivo?.estado !== "fallo") throw invalido("Ese archivo ya se leyó.");
      const doc = llenado(archivo, cambio.como, cambio.datos, catalogo);
      await tx
        .update(documentos)
        .set({ estado: "leido", motivo: null, leidos: [doc] })
        .where(and(eq(documentos.id, archivo.id), eq(documentos.estado, "fallo")));
      const archivos = a.archivos.map((x) =>
        x === archivo ? { ...x, estado: "leido" as const, motivo: null, leidos: [doc] } : x,
      );
      const correcciones = {
        ...caso.correcciones,
        [`${archivo.id}/1`]: { tipo: doc.tipo, entidades: doc.entidades },
      };
      return { ...a, archivos, caso: { ...armarCaso(caso, archivos), correcciones } };
    }
    case "editar":
      return bloque(cambio.bloque, (b) => ({
        ...b,
        parrafos: cambio.parrafos,
        editado: true,
        revisar: false,
      }));
    case "conservar":
      return bloque(cambio.bloque, (b) => {
        if (dejaHueco(b))
          throw invalido(
            "Tu texto todavía tiene un dato pendiente. Edítalo para completarlo o usa el nuevo.",
          );
        return { ...b, revisar: false };
      });
    case "usar-nuevo":
      return bloque(cambio.bloque, (b) => ({
        ...b,
        parrafos: enParrafos(b.base),
        editado: false,
        revisar: false,
      }));
  }
}

/** Al quitar un archivo se van también las correcciones hechas sobre él. */
export function sinArchivo(a: Abierta, archivoId: string): Abierta {
  const archivos = a.archivos.filter((x) => x.id !== archivoId);
  const correcciones = Object.fromEntries(
    Object.entries(a.caso.correcciones).filter(([id]) => !id.startsWith(`${archivoId}/`)),
  );
  const caso = armarCaso({ ...a.caso, correcciones }, archivos);
  return { ...a, archivos, caso: sinPapelesSueltos(caso, a.catalogo) };
}
