import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  index,
  integer,
  jsonb,
  numeric,
  pgPolicy,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import type { Uso } from "#sdk/claude.ts";
import type { Caso, Documento } from "#shared/caso.ts";
import type { Bloque, DatosNotaria } from "#shared/minuta.ts";

const id = () => uuid().primaryKey().default(sql`uuidv7()`);
const ahora = () => timestamp({ withTimezone: true }).notNull().defaultNow();
/** Segunda barrera: aunque una consulta olvide el filtro, solo se ve lo de la notaría de la transacción. */
const suya = sql`notaria_id = nullif(current_setting('notum.notaria', true), '')::uuid`;
const deNotaria = (tabla: string) => pgPolicy(`${tabla}_notaria`, { using: suya, withCheck: suya });
/** El Desarrollador lee consumo y eventos de todas; ninguna política le abre solicitudes ni documentos. */
const paraDesarrollador = (tabla: string) =>
  pgPolicy(`${tabla}_desarrollador`, {
    for: "select",
    using: sql`current_setting('notum.rol', true) = 'desarrollador'`,
  });

export const notarias = pgTable("notarias", {
  id: id(),
  datos: jsonb().$type<DatosNotaria>().notNull(),
  estado: text({ enum: ["activa", "suspendida"] })
    .notNull()
    .default("activa"),
  /** Cifrada; nunca se devuelve. */
  claveIA: text("clave_ia"),
  limiteUsd: numeric("limite_usd", { precision: 10, scale: 2, mode: "number" }).notNull().default(20),
  cupo: integer().notNull().default(5),
  conservacionDias: integer("conservacion_dias").notNull().default(90),
  creada: ahora(),
});

const deLaNotaria = () =>
  uuid("notaria_id")
    .notNull()
    .references(() => notarias.id, { onDelete: "cascade" });

export const usuarios = pgTable(
  "usuarios",
  {
    id: id(),
    /** Nula solo para el Desarrollador. */
    notariaId: uuid("notaria_id").references(() => notarias.id, { onDelete: "cascade" }),
    rol: text({ enum: ["desarrollador", "notario", "trabajador"] }).notNull(),
    nombre: text().notNull(),
    correo: text().notNull(),
    /** argon2id; nula hasta que active su acceso. */
    clave: text(),
    /** Secreto del segundo factor, cifrado. */
    totp: text(),
    activo: boolean().notNull().default(true),
    creado: ahora(),
  },
  (t) => [uniqueIndex("usuarios_correo").on(sql`lower(${t.correo})`)],
);

export const sesiones = pgTable("sesiones", {
  /** Hash del token: quien lea la tabla no puede entrar. */
  hash: text().primaryKey(),
  usuarioId: uuid("usuario_id")
    .notNull()
    .references(() => usuarios.id, { onDelete: "cascade" }),
  tipo: text({ enum: ["sesion", "enlace"] }).notNull(),
  vence: timestamp({ withTimezone: true }).notNull(),
});

/** Solo los actos retirados: el contenido del catálogo va en la aplicación. */
export const actos = pgTable("actos", { id: text().primaryKey(), retirado: ahora() });

/** Lo que decidieron las personas; lo leído está en `documentos`. */
export type CasoGuardado = Omit<Caso, "documentos">;
export type Estado = "borrador" | "leyendo" | "con preguntas" | "lista";

export const solicitudes = pgTable(
  "solicitudes",
  {
    id: id(),
    notariaId: deLaNotaria(),
    creadaPor: uuid("creada_por").references(() => usuarios.id, { onDelete: "set null" }),
    /** De quiénes es, para reconocerla en la lista. */
    titulo: text().notNull().default(""),
    estado: text().$type<Estado>().notNull().default("borrador"),
    /** Solo sube con cambios de personas: una lectura que termina no estorba a quien edita. */
    version: integer().notNull().default(0),
    caso: jsonb().$type<CasoGuardado>().notNull(),
    minuta: jsonb().$type<Bloque[]>().notNull().default([]),
    /** Catálogo con que se armó `minuta`. */
    catalogo: text().notNull().default(""),
    repasando: boolean().notNull().default(false),
    /** Por qué la IA no pudo terminar. */
    aviso: text(),
    creada: ahora(),
    /** Última actividad: desde aquí cuenta la conservación. */
    actualizada: ahora(),
  },
  (t) => [index("solicitudes_recientes").on(t.notariaId, t.actualizada), deNotaria("solicitudes")],
).enableRLS();

export type EstadoArchivo = "en cola" | "leyendo" | "leido" | "fallo";

/** Una fila por archivo: un PDF o una tanda de fotos. */
export const documentos = pgTable(
  "documentos",
  {
    id: id(),
    notariaId: deLaNotaria(),
    solicitudId: uuid("solicitud_id")
      .notNull()
      .references(() => solicitudes.id, { onDelete: "cascade" }),
    nombre: text().notNull(),
    clase: text({ enum: ["pdf", "fotos"] }).notNull(),
    claves: text().array().notNull(),
    sha256: text().notNull(),
    paginas: integer().notNull(),
    estado: text().$type<EstadoArchivo>().notNull().default("en cola"),
    motivo: text(),
    leidos: jsonb().$type<Documento[]>().notNull().default([]),
    creado: ahora(),
  },
  (t) => [
    index("documentos_solicitud").on(t.solicitudId),
    index("documentos_sha").on(t.notariaId, t.sha256),
    deNotaria("documentos"),
  ],
).enableRLS();

export const consumo = pgTable(
  "consumo",
  {
    id: bigint({ mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
    notariaId: deLaNotaria(),
    /** Sin llave foránea: el consumo queda aunque se borre la solicitud. */
    solicitudId: uuid("solicitud_id"),
    operacion: text().notNull(),
    entrada: integer().notNull(),
    salida: integer().notNull(),
    costo: numeric({ precision: 12, scale: 6, mode: "number" }).notNull(),
    ms: integer().notNull(),
    resultado: text().$type<Uso["resultado"]>().notNull(),
    creado: ahora(),
  },
  (t) => [index("consumo_mes").on(t.notariaId, t.creado), deNotaria("consumo"), paraDesarrollador("consumo")],
).enableRLS();

/** Quién, qué y cuándo. `detalle` nunca lleva el valor de un dato personal. */
export const eventos = pgTable(
  "eventos",
  {
    id: bigint({ mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
    notariaId: deLaNotaria(),
    usuarioId: uuid("usuario_id").references(() => usuarios.id, { onDelete: "set null" }),
    solicitudId: uuid("solicitud_id"),
    tipo: text().notNull(),
    detalle: jsonb().$type<Record<string, unknown>>().notNull().default({}),
    creado: ahora(),
  },
  (t) => [
    index("eventos_recientes").on(t.notariaId, t.creado),
    deNotaria("eventos"),
    paraDesarrollador("eventos"),
  ],
).enableRLS();
