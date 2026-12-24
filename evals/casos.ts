// Arma casos completos para las pruebas: con un expediente del generador, con documentos escritos a mano, o ambos.
import { type Catalogo, cargarCatalogo } from "#sdk/catalogo.ts";
import { Contexto, claseDeEntidad } from "#sdk/contexto.ts";
import { caso, documento, entidad } from "#sdk/muestras.ts";
import { escribir } from "#sdk/responder.ts";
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
  lecturas: { tipo: Array(5).fill(d.tipo), fecha: Array(5).fill(d.fecha ?? null) },
  paginas: [{ n: 1, texto: false }],
  entidades: d.entidades.map((e) => ({
    ...e,
    datos: e.datos.map((x) => ({ ...x, lecturas: Array(5).fill(x.valor) })),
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
