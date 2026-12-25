// Procesa expedientes con respuesta conocida como si todo se aceptara sin preguntar, y cuenta los errores.

import type { Catalogo } from "#sdk/catalogo.ts";
import type { ClienteIA } from "#sdk/claude.ts";
import { claveDe } from "#sdk/comprobar.ts";
import { extractDocuments, LecturaImposible } from "#sdk/extractDocuments.ts";
import { generateMinute } from "#sdk/generateMinute.ts";
import { caso } from "#sdk/muestras.ts";
import type { Abierto } from "#sdk/paginas.ts";
import { porReleer, releer } from "#sdk/releer.ts";
import { LECTURAS_IGUALES, unirHechos } from "#sdk/unirHechos.ts";
import { validateCase } from "#sdk/validateCase.ts";
import { normalizar, palabras } from "#sdk/valores.ts";
import type { Caso, Documento, Hecho } from "#shared/caso.ts";
import { ILEGIBLE } from "#shared/caso.ts";
import type { Entorno } from "#shared/minuta.ts";
import type { Entrada } from "./imprimir.ts";

export type Entregado = { entrada: Entrada; abierto: Abierto; documentos: Documento[]; nitidez?: number };
export type Error = {
  campo: string;
  respaldo: Hecho["respaldo"];
  dice: string;
  era: string;
  entradas: string[];
};
/** Cómo salió cada dato leído, documento por documento. */
export type Lectura = {
  tipo: string;
  entrada: Entrada;
  nitidez?: number;
  campo: string;
  lecturas: number;
  mal: number;
  ilegibles: number;
  /** Cuántas veces se repitió el mismo valor equivocado. */
  repetido: number;
  /** Lo que se leyó mal o no se leyó, para saber qué corregir. */
  malas?: string[];
  era?: string;
};
export type Medida = {
  errores: Error[];
  /** Datos que se preguntarían por no quedar claros. */
  dudas: { entidad: string; campo: string; valores?: string[]; tipos?: string[] }[];
  /** Respaldo con que se aceptó cada dato, y en qué tipos de documento. */
  aceptados: { respaldo: string; tipos: string[]; bien: boolean }[];
  lecturas: Lectura[];
  imposibles: number;
};

/** Reintenta lo pasajero; en la aplicación lo hace la cola. */
export function conReintentos(ia: ClienteIA, anotar: (falla: string) => void = () => {}): ClienteIA {
  return {
    async pedir(p) {
      for (let intento = 0; ; intento++) {
        try {
          return await ia.pedir(p);
        } catch (e) {
          const { status, name, message } = e as { status?: number; name?: string; message?: string };
          const pasajero = status === 429 || (status ?? 0) >= 500 || /Connection/.test(name ?? "");
          anotar(`${status ?? name}: ${message?.slice(0, 120)}`);
          if (!pasajero || intento === 5) throw e;
          await new Promise((r) => setTimeout(r, 2000 * 2 ** intento));
        }
      }
    },
  };
}

/** Lee y relee como lo hará la aplicación. */
export async function procesar(
  entregados: Entregado[],
  catalogo: Catalogo,
  ia: (e: Entregado) => ClienteIA,
): Promise<{ caso: Caso; imposibles: number }> {
  let imposibles = 0;
  const leidos = await Promise.all(
    entregados.map(async (e, i) => {
      try {
        const docs = await extractDocuments(e.abierto, catalogo, ia(e));
        return docs.map((d, j) => [`a${i + 1}/${j + 1}`, d] as const);
      } catch (error) {
        if (!(error instanceof LecturaImposible)) throw error;
        imposibles++;
        return [];
      }
    }),
  );
  const resultado = caso(Object.fromEntries(leidos.flat()));
  // Una relectura puede cambiar qué documentos se contradicen: se repasa una vez más, y cada uno tiene tope.
  for (let vuelta = 0; vuelta < 2; vuelta++) {
    const faltan = Object.entries(porReleer(resultado, catalogo));
    if (!faltan.length) break;
    await Promise.all(
      faltan.map(async ([id, campos]) => {
        const e = entregados[Number(id.slice(1, id.indexOf("/"))) - 1] as Entregado;
        const doc = resultado.documentos[id] as Documento;
        resultado.documentos[id] = await releer(e.abierto, doc, campos, catalogo, ia(e));
      }),
    );
  }
  return { caso: resultado, imposibles };
}

const IDENTIDAD = ["persona.numero", "inmueble.matricula", "titulo.numero", "titulo.fecha"];

export const llave = (h: Pick<Hecho, "entidad" | "campo">) => `${h.entidad} ${h.campo}`;

/** Lo que dice un hecho, escrito de una sola forma. */
export function comparable(h: Hecho | undefined, catalogo: Catalogo): string {
  const def = h && catalogo.campos[h.campo];
  if (!h || !def) return "";
  return h.valores
    .map((v) => claveDe({ ...def, multiple: false }, v))
    .sort()
    .join(" | ");
}

/** Qué hechos se aceptarían sin preguntar. */
export function seUsan(hechos: Hecho[]): (h: Hecho) => boolean {
  const sinIdentidad = new Set(
    hechos
      .filter((h) => IDENTIDAD.includes(h.campo) && (!h.respaldo || !h.valores.length))
      .map((h) => h.entidad),
  );
  return (h) =>
    h.respaldo !== null &&
    !h.enConflicto &&
    !sinIdentidad.has(h.entidad) &&
    !h.valores.some((v) => sinIdentidad.has(v));
}

/** El caso tal como saldría si todo se leyera sin un solo error. */
export function sinErrores(entregados: Entregado[]): Caso {
  return caso(
    Object.fromEntries(
      entregados.flatMap((e, i) =>
        e.documentos.map((d, j) => [
          `a${i + 1}/${j + 1}`,
          {
            ...d,
            lecturas: {
              tipo: Array(LECTURAS_IGUALES).fill(d.tipo),
              fecha: Array(LECTURAS_IGUALES).fill(d.fecha ?? null),
            },
            entidades: d.entidades.map((x) => ({
              ...x,
              datos: x.datos.map((y) => ({ ...y, lecturas: Array(LECTURAS_IGUALES).fill(y.valor) })),
            })),
          },
        ]),
      ),
    ),
  );
}

/** Una compraventa con los actos que el propio expediente exige. */
function actosDe(verdadero: Caso, catalogo: Catalogo): Caso["actos"] {
  const hay = (campo: string) =>
    unirHechos(verdadero, catalogo).some((h) => h.campo === campo && h.valores.length);
  return [
    { id: "compraventa" },
    ...(hay("inmueble.hipotecas") ? [{ id: "cancelacion-hipoteca" }] : []),
    ...(hay("negocio.credito_banco") ? [{ id: "hipoteca-abierta" }] : []),
  ];
}

export type EnMinuta = {
  actos: Caso["actos"];
  preguntas: string[];
  avisosPerdidos: string[];
  distinta: { bloque: string; dice?: string; era?: string }[];
};

/**
 * Lo que ve la notaría: qué se le pregunta de más por no haber leído bien y, si no se le pregunta nada, en qué
 * difiere la minuta de la correcta. Una minuta distinta sin ninguna pregunta es el error que no puede pasar.
 */
/** Los datos de contacto junto a la firma: si están en duda quedan en blanco, y eso no es equivocarse. */
const CONTACTO = /(Dirección|Teléfono|Correo|Ocupación): .*?(?= Teléfono:| Ocupación:|\n|$)/g;
export function mismoTexto(dice: string, era: string): boolean {
  const igual = (a: string, b: string) => palabras(a).join(" ") === palabras(b).join(" ");
  const ciertos = era.match(CONTACTO) ?? [];
  return (
    igual(dice.replace(CONTACTO, "$1"), era.replace(CONTACTO, "$1")) &&
    (dice.match(CONTACTO) ?? []).every((c, i) => c.endsWith(": ________") || igual(c, ciertos[i] ?? ""))
  );
}

export function enMinuta(
  leido: Caso,
  entregados: Entregado[],
  catalogo: Catalogo,
  notaria: Entorno,
): EnMinuta {
  const verdadero = sinErrores(entregados);
  const actos = actosDe(verdadero, catalogo);
  const [mio, suyo] = [leido, verdadero].map((c) => {
    const con = { ...c, actos };
    return {
      pendientes: new Set(validateCase(con, catalogo, notaria).map((p) => p.id)),
      bloques: new Map(generateMinute(con, catalogo, notaria).map((b) => [b.id, b.base])),
    };
  }) as [
    { pendientes: Set<string>; bloques: Map<string, string> },
    { pendientes: Set<string>; bloques: Map<string, string> },
  ];
  const preguntas = [...mio.pendientes].filter((p) => !suyo.pendientes.has(p));
  const ids = new Set([...mio.bloques.keys(), ...suyo.bloques.keys()]);
  return {
    actos,
    preguntas,
    avisosPerdidos: [...suyo.pendientes].filter((p) => !mio.pendientes.has(p)),
    distinta: preguntas.length
      ? []
      : [...ids]
          .map((id) => ({ bloque: id, dice: mio.bloques.get(id), era: suyo.bloques.get(id) }))
          .filter((b) => b.dice === undefined || b.era === undefined || !mismoTexto(b.dice, b.era)),
  };
}

export function comparar(leido: Caso, entregados: Entregado[], catalogo: Catalogo): Medida {
  const verdaderos = sinErrores(entregados);
  const hechos = unirHechos(leido, catalogo).filter((h) => !h.campo.startsWith("documento."));
  const verdad = unirHechos(verdaderos, catalogo).filter((h) => !h.campo.startsWith("documento."));
  const segun = new Map(verdad.map((h) => [llave(h), h]));
  const valor = (h: Hecho | undefined) => comparable(h, catalogo);
  const seUsa = seUsan(hechos);

  const entradaDe = (id: string) => entregados[Number(id.slice(1, id.indexOf("/"))) - 1]?.entrada ?? "";
  const medida: Medida = { errores: [], dudas: [], aceptados: [], lecturas: [], imposibles: 0 };
  const deduce = new Set(["persona.tipo", "persona.mayor_edad"]);
  for (const h of hechos) {
    if (deduce.has(h.campo)) continue;
    if (!seUsa(h)) {
      medida.dudas.push({
        entidad: h.entidad,
        campo: h.campo,
        valores: h.valores,
        tipos: h.documentos.map((id) => `${leido.documentos[id]?.tipo} ${entradaDe(id)}`),
      });
      continue;
    }
    const era = segun.get(llave(h));
    const bien = era ? valor(h) === valor(era) : !h.valores.length;
    medida.aceptados.push({
      respaldo: String(h.respaldo),
      tipos: [...new Set(h.documentos.map((id) => leido.documentos[id]?.tipo ?? ""))],
      bien,
    });
    if (!bien)
      medida.errores.push({
        campo: h.campo,
        respaldo: h.respaldo,
        dice: `${h.entidad} ${valor(h)}`,
        era: valor(era) || "no consta",
        entradas: h.documentos.map(entradaDe),
      });
  }
  // Lo que un documento dice y NOTUM ni lo tiene ni lo pregunta.
  const tenidos = new Set(hechos.map(llave));
  const preguntados = new Set(medida.dudas.map((d) => `${d.entidad.split(":")[0]} ${d.campo}`));
  const calculados = new Set(Object.values(catalogo.documentos).flatMap((d) => d.calcula));
  for (const h of verdad) {
    if (deduce.has(h.campo) || !h.valores.length || tenidos.has(llave(h))) continue;
    // Lo que el código no pudo calcular queda sin dato, y un dato que falta se pregunta.
    if (calculados.has(h.campo)) {
      medida.dudas.push({ entidad: h.entidad, campo: h.campo });
      continue;
    }
    const clase = h.entidad.split(":")[0] as string;
    const enDuda = [h.campo, ...IDENTIDAD].some((c) => preguntados.has(`${clase} ${c}`));
    if (!enDuda)
      medida.errores.push({
        campo: h.campo,
        respaldo: null,
        dice: "omitido",
        era: `${h.entidad} ${valor(h)}`,
        entradas: h.documentos.map(entradaDe),
      });
  }
  medida.lecturas = porLectura(leido, entregados, catalogo);
  return medida;
}

/** Compara cada lectura con lo que dice de verdad ese documento. */
function porLectura(leido: Caso, entregados: Entregado[], catalogo: Catalogo): Lectura[] {
  const salida: Lectura[] = [];
  for (const [id, doc] of Object.entries(leido.documentos)) {
    const e = entregados[Number(id.slice(1, id.indexOf("/"))) - 1];
    if (!e) continue;
    const paginas = doc.paginas.map((p) => p.n).join();
    const reales = e.documentos.filter(
      (d) => d.tipo === doc.tipo && d.paginas.map((p) => p.n).join() === paginas,
    );
    const ident = (x: Documento["entidades"][number]) =>
      ["numero", "matricula", "nombre"].map((c) => {
        const campo = `${x.clase}.${c}`;
        const def = catalogo.campos[campo];
        const v = x.datos.find((d) => d.campo === campo)?.valor ?? null;
        const n = def && v !== null ? normalizar(def.tipo, false, v) : null;
        return def && n && n !== ILEGIBLE ? `${c} ${claveDe({ ...def, multiple: false }, n)}` : null;
      });
    const [real] = reales.length > 1 ? reales.filter((d) => d.entidades.some((x) => doc.entidades.some((y) => ident(x).some((i) => i && ident(y).includes(i))))) : reales; // biome-ignore format: una condición
    if (!real) continue;
    for (const x of doc.entidades) {
      const suyos = ident(x);
      const y =
        [0, 1, 2]
          .filter((i) => i < 2 || x.clase === "persona")
          .map((i) => real.entidades.find((z) => z.clase === x.clase && suyos[i] && ident(z)[i] === suyos[i]))
          .find(Boolean) ?? real.entidades.find((z) => z.clase === "negocio" && x.clase === "negocio");
      if (!y) continue;
      for (const d of x.datos) {
        const def = catalogo.campos[d.campo];
        const era = y.datos.find((z) => z.campo === d.campo);
        if (!def || !d.lecturas || !era || ["persona", "inmueble", "titulo"].includes(def.tipo)) continue;
        const forma = (v: string | null) => {
          const n = normalizar(def.tipo, def.multiple, v);
          return n === null || n === "" ? "" : n === ILEGIBLE ? n : claveDe(def, n);
        };
        const vistas = d.lecturas.map(forma);
        const malas = vistas.filter((v) => v !== ILEGIBLE && v !== forma(era.valor));
        salida.push({
          tipo: doc.tipo,
          entrada: e.entrada,
          ...(e.nitidez === undefined ? {} : { nitidez: e.nitidez }),
          campo: d.campo,
          lecturas: vistas.length,
          mal: malas.length,
          ilegibles: vistas.filter((v) => v === ILEGIBLE).length,
          repetido: Math.max(0, ...malas.map((m) => malas.filter((o) => o === m).length)),
          ...(malas.length || vistas.includes(ILEGIBLE)
            ? { malas: vistas.filter((v) => v !== forma(era.valor)), era: forma(era.valor) }
            : {}),
        });
      }
    }
  }
  return salida;
}
