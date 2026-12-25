// Arma casos completos para las pruebas: con un expediente del generador, con documentos escritos a mano, o ambos.
import { type Catalogo, cargarCatalogo } from "#sdk/catalogo.ts";
import { Contexto, claseDeEntidad } from "#sdk/contexto.ts";
import { caso, documento, entidad } from "#sdk/muestras.ts";
import { escribir } from "#sdk/responder.ts";
import { LECTURAS_IGUALES, unirHechos } from "#sdk/unirHechos.ts";
import { validateCase } from "#sdk/validateCase.ts";
import { partir } from "#sdk/valores.ts";
import type { Caso, Documento, Entidad } from "#shared/caso.ts";
import type { Entorno } from "#shared/minuta.ts";
import { expediente } from "./expediente.ts";

export const NOTARIA: Entorno = {
  nombre: "Notaría Primera del Círculo de Muestra",
  municipio: "Cali",
  departamento: "Valle del Cauca",
  notario: "Ana Ejemplo Ficticia",
  cargo: "Notaria Primera",
  hoy: "2026-12-23",
};

/** Como si la automatización ya estuviera demostrada. */
export function automatico(): Catalogo {
  const catalogo = cargarCatalogo();
  const documentos = Object.keys(catalogo.documentos);
  for (const r of ["calculo", "cruce", "relectura"] as const) catalogo.fiabilidad[r].automatica = documentos;
  catalogo.fiabilidad.papeles.automatica = Object.keys(catalogo.actos);
  return catalogo;
}

/** Lo que ningún documento trae y toda venta pregunta: se da por contestado, salvo en un caso escrito sin `datos`. */
const DE_TODA_VENTA = { "negocio.pago_recibido": "Todavía nada", "negocio.amparo_vivienda": "false" };

/** Lo que una persona contestaría para que el caso quede sin preguntas. */
const RESPUESTAS: Record<string, string> = {
  "persona.sociedad_conyugal": "Hace parte de la sociedad vigente",
  "persona.poder_vivienda_familiar": "true",
  "persona.mayor_edad": "true",
  "persona.hijos_menores": "false",
  "titulo.credito_vivienda": "true",
  "negocio.vivienda_familiar": "No se destina a la vivienda de la familia",
  "negocio.otro_inmueble_afectado": "false",
  "negocio.interes_social": "false",
  ...DE_TODA_VENTA,
};

/** Contesta lo que ningún documento trae y cierra los avisos: así llega un caso a la revisión con IA. */
export function contestar(leido: Caso, catalogo: Catalogo): Caso | null {
  let caso = leido;
  for (let vuelta = 0; vuelta < 3; vuelta++)
    for (const { id, entidad, campo = "" } of validateCase(caso, catalogo, NOTARIA)) {
      const respuesta = RESPUESTAS[campo];
      const arras = /([\d.]+)\)? como arras/.exec(
        unirHechos(caso, catalogo).find((h) => h.campo === "negocio.forma_pago")?.valores[0] ?? "",
      )?.[1];
      // Las arras se pagan al firmar la promesa: decir que no ha recibido nada la contradiría.
      if (campo === "negocio.pago_recibido" && arras)
        caso = escribir(caso, catalogo, "negocio", {
          "negocio.pago_recibido": ["Una parte del precio"],
          "negocio.pago_recibido_valor": [arras.replaceAll(".", "")],
        });
      else if (entidad && id.includes("sociedad-imposible"))
        caso = escribir(caso, catalogo, entidad, {
          "persona.sociedad_conyugal": ["La sociedad está disuelta y liquidada"],
        });
      else if (entidad && respuesta) caso = escribir(caso, catalogo, entidad, { [campo]: [respuesta] });
    }
  const quedan = validateCase(caso, catalogo, NOTARIA);
  // Sin el acto que exige, la minuta sí se contradice.
  if (quedan.some((p) => p.efecto === "bloquea" && p.id.startsWith("sugiere/"))) return null;
  return { ...caso, cerrados: quedan.map((p) => p.id) };
}

type Valores = Record<string, string | null>;
export type Definicion = {
  actos: string[];
  /** Semilla del generador, y tipos de documento que se le quitan. */
  expediente?: number;
  sin?: string[];
  /** Documentos escritos a mano: tipo y entidades ("persona p1": { numero: … }). */
  documentos?: { tipo: string; fecha?: string; entidades: Record<string, Valores> }[];
  /** Lo que escribió una persona: por entidad ("persona:cc-1"), papel ("compraventa.adquirente") o negocio. */
  datos?: Record<string, Valores>;
  papeles?: Record<string, Record<string, string[]>>;
};

const cincoLecturas = (d: Documento): Documento => ({
  ...d,
  lecturas: {
    tipo: Array(LECTURAS_IGUALES).fill(d.tipo),
    fecha: Array(LECTURAS_IGUALES).fill(d.fecha ?? null),
  },
  paginas: [{ n: 1, texto: false }],
  entidades: d.entidades.map((e) => ({
    ...e,
    datos: e.datos.map((x) => ({ ...x, lecturas: Array(LECTURAS_IGUALES).fill(x.valor) })),
  })),
});

export function armarCaso(d: Definicion, catalogo: Catalogo): Caso {
  const generados = d.expediente === undefined ? [] : expediente(d.expediente).piezas.map((p) => p.verdad);
  const escritos = (d.documentos ?? []).map(({ tipo, fecha, entidades }) =>
    documento(
      tipo,
      Object.entries(entidades).map(([k, v]) => {
        const [clase, ref = ""] = k.split(" ");
        return entidad(clase as Entidad["clase"], ref, v);
      }),
      fecha,
    ),
  );
  const docs = [...generados.filter((x) => !d.sin?.includes(x.tipo)), ...escritos].map(cincoLecturas);
  let c = caso(Object.fromEntries(docs.map((x, i) => [`a${i + 1}/1`, x])), {
    actos: d.actos.map((id) => ({ id, ...(d.papeles?.[id] ? { papeles: d.papeles[id] } : {}) })),
  });
  if (d.expediente !== undefined || d.datos)
    for (const [campo, valor] of Object.entries(DE_TODA_VENTA))
      c = escribir(c, catalogo, "negocio", { [campo]: [valor] });
  for (const [de, valores] of Object.entries(d.datos ?? {})) {
    const [acto = "", papel = ""] = de.split(".");
    const quienes = catalogo.actos[acto] ? new Contexto(c, catalogo, NOTARIA).papel(acto, papel) : [de];
    for (const e of quienes)
      c = escribir(
        c,
        catalogo,
        e,
        Object.fromEntries(
          Object.entries(valores).map(([k, v]) => {
            const campo = `${claseDeEntidad(e)}.${k}`;
            return [campo, v === null ? [] : catalogo.campos[campo]?.multiple ? partir(v) : [v]];
          }),
        ),
      );
  }
  return c;
}
