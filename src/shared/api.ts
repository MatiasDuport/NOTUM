// Contrato entre la API y la web.
import { z } from "zod";
import type { TipoCampo } from "#sdk/valores.ts";
import type { Hecho, Pendiente } from "./caso.ts";
import { type Bloque, DatosNotaria, Parrafo } from "./minuta.ts";

export type Rol = "desarrollador" | "notario" | "trabajador";
export type Yo = { id: string; nombre: string; rol: Rol; notaria: string | null };

const corto = z.string().trim().min(1).max(200);
export const Correo = z.email().max(200);
export const ClaveNueva = z.string().min(12, "Usa al menos 12 caracteres.").max(200);
export const Entrar = z.strictObject({
  correo: z.string().trim().max(200),
  clave: z.string().max(200),
  codigo: z.string().trim().max(10).optional(),
});
export const Activar = z.strictObject({ token: z.string().max(100), clave: ClaveNueva });

// --- Solicitudes ---

/** Un cambio de una persona sobre una solicitud. */
export const Cambio = z.discriminatedUnion("tipo", [
  /** El primero es el tipo de minuta. */
  z.strictObject({ tipo: z.literal("actos"), actos: z.array(corto).max(20) }),
  /** Responde una pregunta o corrige un dato; sin valores = no consta. */
  z.strictObject({
    tipo: z.literal("responder"),
    entidad: corto,
    campo: corto,
    valores: z.array(z.string().trim().min(1).max(20_000)).max(50),
  }),
  /** Da por buenos todos los datos leídos de un documento. */
  z.strictObject({ tipo: z.literal("confirmar"), documento: corto }),
  /** `entidades: null` = que lo asigne el código. */
  z.strictObject({
    tipo: z.literal("papel"),
    acto: corto,
    papel: corto,
    entidades: z.array(corto).max(50).nullable(),
  }),
  z.strictObject({ tipo: z.literal("confirmar-papeles"), acto: corto }),
  /** "Revisado" o "Dejar constancia". */
  z.strictObject({ tipo: z.literal("cerrar"), pendiente: z.string().min(1).max(5000) }),
  /** Dice qué documento es. */
  z.strictObject({ tipo: z.literal("clasificar"), documento: corto, como: corto }),
  /** Llena a mano un archivo que no se pudo leer. */
  z.strictObject({
    tipo: z.literal("llenar"),
    archivo: z.uuid(),
    como: corto,
    datos: z.record(corto, z.string().trim().min(1).max(20_000)),
  }),
  z.strictObject({ tipo: z.literal("editar"), bloque: corto, parrafos: z.array(Parrafo).max(200) }),
  z.strictObject({ tipo: z.literal("conservar"), bloque: corto }),
  z.strictObject({ tipo: z.literal("usar-nuevo"), bloque: corto }),
]);
export type Cambio = z.infer<typeof Cambio>;
export const PedirCambio = z.strictObject({ version: z.int().min(0), cambio: Cambio });
export const NuevaSolicitud = z.strictObject({ actos: z.array(corto).max(20) });
export const PedirRedaccion = z.strictObject({ campo: corto, nota: z.string().trim().min(1).max(5000) });
export type Redaccion = { texto: string };
export const Buscar = z.strictObject({ texto: z.string().trim().max(200) });

export type EstadoSolicitud = "borrador" | "leyendo" | "con preguntas" | "lista";
export type ResumenSolicitud = {
  id: string;
  titulo: string;
  minuta: string;
  estado: EstadoSolicitud;
  actualizada: string;
  /** Días que faltan para que se borre; solo cuando son pocos. */
  seBorraEn?: number;
};

export type ArchivoVista = {
  id: string;
  nombre: string;
  paginas: number;
  estado: "en cola" | "leyendo" | "leido" | "fallo";
  motivo?: string;
  documentos: { id: string; tipo: string; nombre: string; paginas: number[] }[];
};
/** Dónde mirar: una página de un archivo y, si se sabe, qué parte, de 0 a 1. */
export type Lugar = { archivo: string; pagina: number; recuadro?: number[] };
export type DatoVista = {
  campo: string;
  valores: string[];
  respaldo: Hecho["respaldo"];
  enConflicto: boolean;
  lugar?: Lugar;
};
export type EntidadVista = { id: string; nombre: string; datos: DatoVista[] };
export type RequisitoVista = {
  id: string;
  nombre: string;
  de?: string;
  efecto: Pendiente["efecto"] | "apoya";
  aportado: boolean;
};
export type PendienteVista = Pendiente & {
  lugar?: Lugar;
  /** Lo que se va a confirmar de un documento. */
  datos?: { entidad: string; campo: string; valores: string[] }[];
};

export type LineaTarifa = {
  /** Sin él, es un concepto que se suma a la escritura. */
  acto?: string;
  concepto: string;
  /** Sobre qué se calculó. */
  base?: number;
  /** null = falta un dato para saberlo. */
  valor: number | null;
  /** Por qué es cero. */
  cobro?: "exento" | "incluido";
  norma: string;
  nota?: string;
};
/** Lo que cobra la notaría por la escritura: la minuta no se cobra (Ley 1 de 1962, art. 8). */
export type TarifaVista = {
  resolucion: string;
  enlace: string;
  anio: number;
  /** Ya es otro año: los valores pueden haber cambiado. */
  vencida: boolean;
  lineas: LineaTarifa[];
  iva: number | null;
  recaudo: number | null;
  normas: { iva: string; recaudo: string };
  total: number | null;
  faltan: { entidad: string; campo: string }[];
  aparte: { concepto: string; valor: number; norma: string }[];
  /** Lo que NOTUM no puede saber y cambiaría el cobro. */
  revisar: string[];
};

export type SolicitudVista = {
  id: string;
  version: number;
  titulo: string;
  estado: EstadoSolicitud;
  /** Por qué la IA no pudo terminar, y a quién acudir. */
  aviso?: string;
  /** `aMano`: los papeles que decidió una persona. */
  actos: { id: string; papeles: Record<string, string[]>; aMano: string[] }[];
  archivos: ArchivoVista[];
  requisitos: RequisitoVista[];
  pendientes: PendienteVista[];
  entidades: EntidadVista[];
  minuta: Bloque[];
  tarifa: TarifaVista;
};

export type ActoVista = {
  id: string;
  nombre: string;
  familia: string;
  disponible: boolean;
  motivo?: string;
  solo_con?: string[];
};
export type CatalogoVista = {
  tipos: (ActoVista & { sinonimos: string[]; admite: ActoVista[] })[];
  /** Combinaciones que más usa esta notaría. */
  frecuentes: string[][];
  papeles: Record<string, Record<string, { etiqueta: string; tipo: string }>>;
  /** `puedeFaltar`: "no hay" es una respuesta válida. */
  campos: Record<
    string,
    {
      nombre: string;
      tipo: TipoCampo;
      multiple: boolean;
      puedeFaltar: boolean;
      opciones?: string[];
      /** La IA puede redactarlo a partir de una nota. */
      seRedacta?: boolean;
    }
  >;
  documentos: Record<string, { nombre: string; campos: string[] }>;
};

// --- Notario ---

export const NuevoTrabajador = z.strictObject({ nombre: corto, correo: Correo });
export type PersonaVista = {
  id: string;
  nombre: string;
  correo: string;
  activo: boolean;
  /** Ya puso su clave. */
  entro: boolean;
};
export type PanelNotario = {
  trabajadores: PersonaVista[];
  cupo: number;
  estados: Record<EstadoSolicitud, number>;
  mes: { creadas: number; descargadas: number };
  actividad: { cuando: string; quien: string | null; que: string }[];
};
/** `token` va tras `#` en la dirección: no llega al servidor ni a sus registros. */
export type Enlace = { token: string; vence: string };

// --- Desarrollador ---

export const EditarNotaria = z.strictObject({
  datos: DatosNotaria,
  limiteUsd: z.number().min(0).max(10_000),
  cupo: z.int().min(1).max(200),
  conservacionDias: z.int().min(7).max(3650),
});
export const CrearNotaria = EditarNotaria.extend({ correo: Correo });
export const PonerClaveIA = z.strictObject({ clave: z.string().trim().min(10).max(300) });
export const EliminarNotaria = z.strictObject({ nombre: z.string() });
export const EstadoNotaria = z.strictObject({ estado: z.enum(["activa", "suspendida"]) });
export type NotariaVista = z.infer<typeof EditarNotaria> & {
  id: string;
  estado: "activa" | "suspendida";
  tieneClave: boolean;
  notarioId: string | null;
  correo: string | null;
  trabajadores: number;
  gastoMes: number;
  llamadasMes: number;
  /** Datos aceptados sin preguntar que una persona corrigió este mes. */
  corregidosMes: number;
};
export type ActoAdmin = ActoVista & { retirado: boolean; descargas: number };
/** Minutas finales que descargó una notaría con una versión: a quién avisar si esa versión tenía un error. */
export type VersionVista = { version: string; notaria: string; minutas: number; ultima: string };
