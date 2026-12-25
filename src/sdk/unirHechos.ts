import {
  type Caso,
  type Correccion,
  type Dato,
  type Decision,
  type Documento,
  type Entidad,
  type Hecho,
  ILEGIBLE,
  MANO,
} from "#shared/caso.ts";
import type { Catalogo } from "./catalogo.ts";
import { claveDe, comprobar, recuento } from "./comprobar.ts";
import { noAplica } from "./lectura.ts";
import { clave, juntar, normalizar, partir } from "./valores.ts";

/** Lecturas iguales que respaldan un dato por sí solas. Lo confirma la medición de la fase 1. */
export const LECTURAS_IGUALES = 4;

type Respaldo = Hecho["respaldo"];
/** `crudo`: como lo leyó Claude, con los "?" en su lugar. */
type Doc = {
  id: string;
  archivo: string;
  doc: Documento;
  crudo: Documento | undefined;
  tipo: Respaldo;
  fecha: Respaldo;
};
type Ent = Entidad & { origen: Doc; clave: string };
type Aporte = { origen: Doc; ent: Ent; dato: Dato };

/** Une lo que dicen los documentos y decide qué se sabe y con qué respaldo (docs/PLAN.md, §7.2 y §7.4). */
export function unirHechos(caso: Caso, catalogo: Catalogo): Hecho[] {
  const docs = prepararDocumentos(caso, catalogo);
  const entidades = identificar(docs, catalogo);
  const grupos = agrupar(entidades, catalogo);
  const { superados, fechas, empatados } = compararFechas(entidades, grupos, catalogo);

  const hechos = grupos.flatMap((g) => resolver(g, superados, caso.decisiones, catalogo) ?? []);
  const dudosas = mezcladas(
    entidades.filter((e) => !superados.has(e) || e.clase !== "inmueble"),
    catalogo,
  );
  for (const h of hechos) {
    if (dudosas.has(h.entidad) && IDENTIDAD.has(h.campo)) h.respaldo = null;
    // Si no se sabe qué certificado es el último, no basta lo que solo uno permite calcular.
    const parcial = empatados.get(h.entidad)?.some((id) => !h.documentos.includes(id));
    if (parcial && h.respaldo === "calculo") h.respaldo = null;
  }
  // El titular de un comprobante es alguien a quien ya identifican otros documentos.
  for (const h of hechos) {
    const def = catalogo.campos[h.campo];
    if (!def?.cruza || h.respaldo || h.enConflicto || h.valores.length !== 1) continue;
    const k = clave(def.tipo, h.valores[0] ?? "");
    if (
      hechos.some(
        (p) => p.campo === def.cruza && p.respaldo && p.valores.some((v) => clave(def.tipo, v) === k),
      )
    )
      h.respaldo = "calculo";
  }
  aclararCompradores(hechos, grupos);
  hechos.push(...deducidos(hechos));
  for (const d of docs) {
    if (d.id === MANO) continue;
    const base = { entidad: `documento:${d.id}`, documentos: [d.id], enConflicto: false };
    hechos.push({ ...base, campo: "documento.tipo", valores: [d.doc.tipo], respaldo: d.tipo });
    if (fechas.has(d.id))
      hechos.push({
        ...base,
        campo: "documento.fecha",
        valores: d.doc.fecha ? [d.doc.fecha] : [],
        respaldo: d.fecha,
      });
  }
  return hechos.sort((a, b) => comparar(a.entidad, b.entidad) || comparar(a.campo, b.campo));
}

/** Venden los dueños según el certificado; a quien unas lecturas ponen a vender y otras a comprar, compra. */
function aclararCompradores(hechos: Hecho[], grupos: Grupo[]): void {
  const compra = hechos.find((h) => h.campo === "negocio.compradores" && !h.respaldo);
  const certificados = hechos.filter((h) => h.campo === "inmueble.propietarios");
  const venta = hechos.find((h) => h.campo === "negocio.vendedores");
  if (!compra || !venta || !certificados.length || certificados.some((h) => !h.respaldo || h.enConflicto))
    return;
  const veces = (campo: string) => {
    const cuenta = new Map<string, number>();
    for (const { dato } of grupos.filter((g) => g.campo === campo).flatMap((g) => g.aportes))
      for (const l of dato.lecturas ?? [dato.valor])
        for (const p of l && l !== ILEGIBLE ? partir(l) : []) cuenta.set(p, (cuenta.get(p) ?? 0) + 1);
    return cuenta;
  };
  const [compran, venden] = [veces("negocio.compradores"), veces("negocio.vendedores")];
  const duenos = new Set(certificados.flatMap((h) => h.valores));
  const claro =
    compran.size > 0 &&
    [...compran].every(([p, n]) => n > 1 && !duenos.has(p) && !p.startsWith("persona:?")) &&
    [...duenos].every((d) => venden.has(d)) &&
    [...venden.keys()].every((p) => duenos.has(p) || compran.has(p));
  // Si vender se lee firme y no son los dueños, la promesa se contradice de verdad: se pregunta.
  if (!claro || (venta.respaldo && venta.valores.some((p) => !duenos.has(p)))) return;
  for (const [h, valores] of [
    [compra, compran.keys()],
    [venta, duenos],
  ] as const) {
    h.valores = [...valores].sort();
    h.respaldo ??= "calculo";
    h.enConflicto = false;
  }
}

const valoresDe = (v: string | null, def: Def | undefined): string[] =>
  v === null ? [] : def?.multiple && v !== ILEGIBLE ? partir(v) : [v];

/** Cada documento con sus correcciones y lo que calcula el código. */
export const documentosListos = (caso: Caso, catalogo: Catalogo): Map<string, Documento> =>
  new Map(prepararDocumentos(caso, catalogo).map((d) => [d.id, d.doc]));

/** Lo que dice de un dato cada documento, con su lugar: para preguntar y para mostrar su origen. */
export type Dicho = {
  entidad: string;
  campo: string;
  documento: string;
  clase: Entidad["clase"];
  ref: string;
  valor: string | null;
  /** Como en un Hecho: lo que nombra a otra entidad, con su id. */
  valores: string[];
  pagina?: number;
  /** Valores distintos que dieron las lecturas, sin contar las ilegibles. */
  leidos: string[];
  /** Si basta por sí solo: lo escribió una persona o lo repiten sus lecturas. */
  firme: boolean;
};
export function dichos(caso: Caso, catalogo: Catalogo): Dicho[] {
  const entidades = identificar(prepararDocumentos(caso, catalogo), catalogo);
  return agrupar(entidades, catalogo).flatMap(({ entidad, campo, aportes }) =>
    aportes.map(({ origen, ent, dato }) => ({
      entidad,
      campo,
      documento: origen.id,
      clase: ent.clase,
      ref: ent.ref,
      valor: dato.valor,
      valores: valoresDe(dato.valor, catalogo.campos[campo]),
      firme: firme(dato, catalogo.campos[campo] as Def),
      ...(dato.pagina ? { pagina: dato.pagina } : {}),
      leidos: [
        ...new Set((dato.lecturas ?? [dato.valor]).filter((l): l is string => l !== null && l !== ILEGIBLE)),
      ],
    })),
  );
}

const comparar = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

// --- Documentos -----------------------------------------------------------------------------------

function prepararDocumentos(caso: Caso, catalogo: Catalogo): Doc[] {
  const ids = [...new Set([...Object.keys(caso.documentos), ...Object.keys(caso.correcciones)])].sort();
  return ids.map((id) => {
    const correccion = caso.correcciones[id];
    const doc = comprobar(corregir(caso.documentos[id], correccion, id), catalogo);
    return {
      id,
      archivo: id.slice(0, Math.max(0, id.lastIndexOf("/"))) || id,
      doc,
      crudo: caso.documentos[id],
      tipo: correccion?.tipo || id === MANO ? "persona" : respaldoTipo(doc, catalogo),
      fecha: respaldoFecha(doc, correccion),
    };
  });
}

const FECHA = { tipo: "fecha", multiple: false } as const;
const TEXTO = { tipo: "texto", multiple: false } as const;

/** El tipo y la fecha más leídos. Una fecha que no se entiende no es ninguna fecha. */
function masLeido(doc: Documento): Documento {
  const enForma = (v: string | null) => normalizar("fecha", false, v);
  const fechas = doc.lecturas?.fecha.map(enForma) ?? [enForma(doc.fecha ?? null)];
  const { fecha: _, ...resto } = doc;
  const fecha = recuento(FECHA, fechas)[0]?.valor;
  return {
    ...resto,
    tipo: (doc.lecturas && recuento(TEXTO, doc.lecturas.tipo)[0]?.valor) ?? doc.tipo,
    ...(fecha ? { fecha } : {}),
    ...(doc.lecturas ? { lecturas: { ...doc.lecturas, fecha: fechas } } : {}),
  };
}

function corregir(leido: Documento | undefined, correccion: Correccion | undefined, id: string): Documento {
  const doc = masLeido(leido ?? { tipo: id === MANO ? MANO : "otro", paginas: [], entidades: [] });
  if (!correccion) return doc;
  const cual = (e: Entidad) => `${e.clase} ${e.ref}`;
  const entidades = new Map(doc.entidades.map((e) => [cual(e), e]));
  for (const c of correccion.entidades) {
    if (!c.datos.length) {
      entidades.delete(cual(c));
      continue;
    }
    const campos = new Set(c.datos.map((d) => d.campo));
    const previos = entidades.get(cual(c))?.datos.filter((d) => !campos.has(d.campo)) ?? [];
    const escritos = c.datos.map(({ campo, valor }) => ({ campo, valor }));
    entidades.set(cual(c), { ref: c.ref, clase: c.clase, datos: [...previos, ...escritos] });
  }
  const { fecha: leida, ...resto } = doc;
  const fecha = correccion.fecha ? normalizar("fecha", false, correccion.fecha) : leida;
  return {
    ...resto,
    ...(correccion.tipo ? { tipo: correccion.tipo } : {}),
    ...(fecha && fecha !== ILEGIBLE ? { fecha } : {}),
    entidades: [...entidades.values()],
  };
}

function respaldoFecha(doc: Documento, correccion: Correccion | undefined): Respaldo {
  if (correccion?.fecha) return doc.fecha ? "persona" : null;
  return bastan(doc.lecturas?.fecha, doc.fecha ?? null) ? "relectura" : null;
}

const bastan = (lecturas: (string | null)[] | undefined, valor: string | null): boolean =>
  (lecturas ?? []).filter((l) => l === valor).length >= LECTURAS_IGUALES;

function respaldoTipo(doc: Documento, catalogo: Catalogo): Respaldo {
  // El título respalda el tipo si es el único que lo reconoce.
  const { titulo } = doc;
  const tipos = titulo
    ? Object.keys(catalogo.documentos).filter((id) => catalogo.documentos[id]?.ancla.test(titulo))
    : [];
  if (tipos.length === 1 && tipos[0] === doc.tipo) return "calculo";
  return bastan(doc.lecturas?.tipo, doc.tipo) ? "relectura" : null;
}

function admite(doc: Documento, campo: string, catalogo: Catalogo): boolean {
  if (doc.tipo === MANO) return campo in catalogo.campos;
  const tipo = catalogo.documentos[doc.tipo];
  if (!tipo) return false;
  return (
    Boolean(catalogo.campos[campo]?.identifica) || tipo.campos.includes(campo) || tipo.calcula.includes(campo)
  );
}

// --- Identidad de personas, inmuebles y títulos ---------------------------------------------------

const valorDe = (e: Entidad, campo: string): string | null => {
  const v = e.datos.find((d) => d.campo === campo)?.valor ?? null;
  return v === ILEGIBLE ? null : v;
};

function claveFuerte(e: Entidad, doc: Doc): string | null {
  const v = (campo: string) => valorDe(e, `${e.clase}.${campo}`);
  switch (e.clase) {
    case "negocio":
      return "negocio";
    case "anotacion":
      return v("numero") && `anotacion:${doc.id}/${v("numero")}`;
    case "persona":
      return v("numero") && `persona:${v("numero")}`;
    case "inmueble":
      return v("matricula") && `inmueble:${v("matricula")}`;
    case "titulo":
      return v("numero") && v("fecha") && `titulo:${v("numero")}-${v("fecha")}`;
  }
}

const UNIDAD = /^(AP|CS|GJ|LT|OFICINA|LOCAL|DEPOSITO|PARQUEADERO)\b/;

/**
 * Una dirección corta ("apto 502") corresponde a otra si todas sus partes están en ella y nombran la
 * misma unidad. Una parte es una palabra con sus números: así "torre 3" no se confunde con "calle 3".
 */
function mismaDireccion(a: string, b: string): boolean {
  const partes = (d: string) => new Set(clave("direccion", d).match(/[A-ZÑ]+(?: \d+)*|\d+(?: \d+)*/g));
  const unidades = (p: Set<string>) =>
    [...p]
      .filter((x) => UNIDAD.test(x))
      .sort()
      .join();
  const [x, y] = [partes(a), partes(b)];
  const [corta, larga] = x.size <= y.size ? [x, y] : [y, x];
  return corta.size > 0 && corta.isSubsetOf(larga) && unidades(x) === unidades(y);
}

function mismaIdentidad(e: Entidad, otra: Entidad): boolean {
  if (e.clase !== otra.clase) return false;
  const campo =
    e.clase === "persona" ? "persona.nombre" : e.clase === "inmueble" ? "inmueble.direccion" : null;
  const [a, b] = campo ? [valorDe(e, campo), valorDe(otra, campo)] : [null, null];
  if (!a || !b) return false;
  return e.clase === "persona" ? clave("nombre", a) === clave("nombre", b) : mismaDireccion(a, b);
}

function identificar(docs: Doc[], catalogo: Catalogo): Ent[] {
  const entidades: Ent[] = docs
    .filter((d) => d.doc.tipo === MANO || catalogo.documentos[d.doc.tipo])
    .flatMap((origen) =>
      origen.doc.entidades.map((e) => ({ ...e, origen, clave: claveFuerte(e, origen) ?? "" })),
    );
  const fuertes = entidades.filter((e) => e.clave);
  for (const e of entidades) {
    if (e.clave) continue;
    const posibles = new Set(fuertes.filter((f) => mismaIdentidad(e, f)).map((f) => f.clave));
    e.clave = posibles.size === 1 ? ([...posibles][0] ?? "") : `${e.clase}:?${e.origen.id}/${e.ref}`;
  }
  return entidades;
}

// --- Aportes por entidad y campo ------------------------------------------------------------------

type Grupo = { entidad: string; campo: string; aportes: Aporte[] };

function agrupar(entidades: Ent[], catalogo: Catalogo): Grupo[] {
  const claves = new Map(entidades.map((e) => [`${e.origen.id}\n${e.clase}\n${e.ref}`, e.clave]));
  /** En los campos que apuntan a otra entidad, cambia el `ref` del documento por su clave. */
  const traducir = (d: Dato, doc: Doc): Dato => {
    const def = catalogo.campos[d.campo];
    if (!def || !["persona", "inmueble", "titulo"].includes(def.tipo)) return d;
    const una = (v: string | null): string | null => {
      if (v === null || v === ILEGIBLE) return v;
      const partes = (def.multiple ? partir(v) : [v]).map(
        (r) => claves.get(`${doc.id}\n${def.tipo}\n${r}`) ?? ILEGIBLE,
      );
      return partes.includes(ILEGIBLE) ? ILEGIBLE : juntar(partes);
    };
    if (!d.lecturas) return { ...d, valor: una(d.valor) };
    // Dos `ref` pueden ser la misma persona: se vuelve a elegir la más leída.
    const lecturas = d.lecturas.map(una);
    const primera = recuento(def, lecturas)[0];
    return { ...d, lecturas, valor: primera ? primera.valor : ILEGIBLE };
  };

  const grupos = new Map<string, Grupo>();
  for (const ent of entidades)
    for (const dato of ent.datos) {
      if (!admite(ent.origen.doc, dato.campo, catalogo)) continue;
      if (dato.lecturas && (dato.valor === null || dato.valor === ILEGIBLE) && soloMencionada(ent, catalogo))
        continue;
      const k = `${ent.clave}\n${dato.campo}`;
      const grupo = grupos.get(k) ?? { entidad: ent.clave, campo: dato.campo, aportes: [] };
      grupo.aportes.push({ origen: ent.origen, ent, dato: traducir(dato, ent.origen) });
      grupos.set(k, grupo);
    }
  return [...grupos.values()];
}

/** Un tercero que una promesa menciona sin número y sin que sea parte, como el banco: lo que calle de él no dice nada. */
function soloMencionada(e: Ent, catalogo: Catalogo): boolean {
  const { doc } = e.origen;
  return (
    e.clase === "persona" &&
    !e.clave.startsWith("persona:?") &&
    Boolean(catalogo.documentos[doc.tipo]?.campos.includes("negocio.compradores")) &&
    !e.datos.some((d) => d.campo === "persona.numero" && d.valor !== null) &&
    !doc.entidades.some((x) =>
      x.datos.some(
        (d) =>
          admite(doc, d.campo, catalogo) &&
          catalogo.campos[d.campo]?.tipo === "persona" &&
          partir(d.valor ?? "").includes(e.ref),
      ),
    )
  );
}

const dice = (a: Aporte): boolean => a.dato.valor !== null && a.dato.valor !== ILEGIBLE;

/**
 * Entre dos documentos del mismo tipo sobre la misma entidad vale el más reciente, entero: si el nuevo
 * no permite saber algo, el anterior no lo completa. `fechas`: documentos cuya fecha importa.
 */
function compararFechas(entidades: Ent[], grupos: Grupo[], catalogo: Catalogo) {
  const superados = new Set<Ent>();
  const fechas = new Set<string>();
  const empatados = new Map<string, string[]>();
  const pares = new Map<string, { entidad: string; tipo: string; docs: Set<Doc> }>();
  for (const e of entidades) {
    const tipo = e.origen.doc.tipo;
    if (tipo === MANO || e.clase === "anotacion") continue;
    const k = `${tipo}\n${e.clave}`;
    const par = pares.get(k) ?? { entidad: e.clave, tipo, docs: new Set() };
    par.docs.add(e.origen);
    pares.set(k, par);
  }
  for (const { entidad, tipo, docs } of pares.values()) {
    if (docs.size < 2) continue;
    const calcula = entidad.startsWith("inmueble:") && Boolean(catalogo.documentos[tipo]?.calcula.length);
    const discrepan = grupos.some((g) => {
      const def = catalogo.campos[g.campo];
      if (g.entidad !== entidad || !def) return false;
      const dichos = g.aportes.filter((a) => docs.has(a.origen) && a.dato.valor !== null);
      return new Set(dichos.map((a) => claveDe(def, a.dato.valor ?? ""))).size > 1;
    });
    if (!calcula && !discrepan) continue;
    for (const d of docs) fechas.add(d.id);
    const seguras = [...docs].every((d) => d.doc.fecha && d.fecha && d.tipo);
    const ultima = [...docs]
      .map((d) => d.doc.fecha ?? "")
      .sort(comparar)
      .at(-1);
    const ultimos = [...docs].filter((d) => !seguras || d.doc.fecha === ultima);
    if (calcula && ultimos.length > 1)
      empatados.set(
        entidad,
        ultimos.map((d) => d.id),
      );
    if (!seguras) continue;
    for (const e of entidades) {
      if (!docs.has(e.origen) || e.origen.doc.fecha === ultima) continue;
      // Las anotaciones de un certificado superado tampoco importan ya.
      if (e.clave === entidad || (calcula && e.clase === "anotacion")) superados.add(e);
    }
  }
  return { superados, fechas, empatados };
}

// --- Que lo dicho sea de quien se cree ------------------------------------------------------------

export const IDENTIDAD = new Set(["persona.numero", "inmueble.matricula", "titulo.numero", "titulo.fecha"]);

/**
 * Entidades a las que un documento les atribuye datos sin que se sepa de cierto que habla de ellas: un
 * número mal leído puede ser el de otra persona. Su identidad queda sin respaldo hasta releerlo.
 */
function mezcladas(entidades: Ent[], catalogo: Catalogo): Set<string> {
  const porClave = Map.groupBy(entidades, (e) => e.clave);
  const segura = (e: Ent): boolean => {
    if (e.clase === "negocio" || e.clase === "anotacion") return true;
    const fuerte = e.clase === "titulo" || claveFuerte(e, e.origen) !== null;
    const debil = e.clase === "persona" ? "persona.nombre" : "inmueble.direccion";
    const propios = [...IDENTIDAD].filter((c) => c.startsWith(`${e.clase}.`));
    // El documento sí trae el número, pero no se pudo leer: podría ser un homónimo.
    if (e.datos.some((d) => propios.includes(d.campo) && d.valor === ILEGIBLE) && !unDigitoTapado(e))
      return false;
    const campos = fuerte ? propios : [debil];
    return campos.every((campo) => {
      const def = catalogo.campos[campo] as Def;
      const aportes = (porClave.get(e.clave) ?? []).flatMap((ent) => {
        const dato = ent.datos.find((d) => d.campo === campo);
        return dato ? [{ origen: ent.origen, ent, dato }] : [];
      });
      const propio = aportes.find((a) => a.ent === e);
      if (!propio) return false;
      const k = claveDe(def, propio.dato.valor ?? "");
      return (
        respaldoPropio(propio, def, catalogo) !== null ||
        aportes.some((a) => claveDe(def, a.dato.valor ?? "") === k && seCruzan([propio, a], campo, def))
      );
    });
  };
  return new Set(entidades.filter((e) => !segura(e)).map((e) => e.clave));
}

/** Si las lecturas de su número solo dejan un dígito sin distinguir y el resto es el de la entidad con ese nombre. */
function unDigitoTapado(e: Ent): boolean {
  const campo = { persona: "persona.numero", inmueble: "inmueble.matricula" }[e.clase as string];
  const suyo = e.origen.crudo?.entidades.find((x) => x.clase === e.clase && x.ref === e.ref);
  const lecturas = suyo?.datos.find((d) => d.campo === campo)?.lecturas ?? [];
  const junto = (v: string) => v.toUpperCase().replace(/[^A-Z0-9?]/g, "");
  const entero = junto(e.clave.slice(e.clave.indexOf(":") + 1));
  const cabe = (l: string | null) => {
    // El NIT se escribe con dígito de verificación, que no hace parte de la clave.
    const v = junto((l ?? "").replace(/^(NIT.*)-.$/i, "$1"));
    const distintos = [...v].filter((c, i) => c !== entero[i]);
    return v.length === entero.length && distintos.every((c) => c === "?") && distintos.length <= 1;
  };
  return (
    lecturas.length >= LECTURAS_IGUALES &&
    lecturas.every((l) => l === ILEGIBLE || cabe(l)) &&
    lecturas.filter(cabe).length >= LECTURAS_IGUALES
  );
}

// --- Qué vale y con qué respaldo ------------------------------------------------------------------

function resolver(
  grupo: Grupo,
  superados: Set<Ent>,
  decisiones: Decision[],
  catalogo: Catalogo,
): Hecho | null {
  const { entidad, campo } = grupo;
  const def = catalogo.campos[campo];
  if (!def) return null;
  const lista = (v: string) => (def.multiple ? partir(v) : [v]);
  const hecho = (valores: string[], de: Aporte[], respaldo: Respaldo, enConflicto = false): Hecho => ({
    entidad,
    campo,
    valores,
    documentos: [...new Set(de.map((a) => a.origen.id))].sort(),
    respaldo,
    enConflicto,
  });
  const k = (a: Aporte) => claveDe(def, a.dato.valor ?? "");

  const decision = decisiones.findLast((d) => d.entidad === entidad && d.campo === campo);
  if (decision && sigueValiendo(decision, grupo.aportes, def))
    return hecho(decision.valores, grupo.aportes, "persona");

  // De un documento anterior siguen contando las personas y títulos que nombra: otro dato puede usarlos.
  const quien = IDENTIDAD.has(campo) && !entidad.startsWith("inmueble:");
  const aportes = grupo.aportes.filter((a) => quien || !superados.has(a.ent));
  if (!aportes.length) return null;
  const dichos = aportes.filter(dice);

  if (!dichos.length) {
    if (aportes.some((a) => a.origen.id === MANO && a.dato.valor === null))
      return hecho([], aportes, "persona");
    if (noAplica(campo, /^persona:(.+)$/.exec(entidad)?.[1])) return hecho([], aportes, "calculo");
    const respaldos = aportes.map((a) => (a.dato.valor === null ? respaldoPropio(a, def, catalogo) : null));
    return hecho([], aportes, respaldos.includes(null) ? null : (respaldos[0] ?? null));
  }

  const tipoQueManda = def.manda.find((t) => dichos.some((a) => a.origen.doc.tipo === t));
  const mandan = tipoQueManda ? dichos.filter((a) => a.origen.doc.tipo === tipoQueManda) : dichos;
  const candidatos = [...mandan, ...desmienten(mandan, dichos, campo, def)];
  const porValor = Map.groupBy(candidatos, k);

  if (porValor.size > 1) {
    const grupos = [...porValor.values()].sort((a, b) => comparar(k(a[0] as Aporte), k(b[0] as Aporte)));
    const firmes = grupos.every((g) => g.some((a) => respaldoPropio(a, def, catalogo)));
    return hecho(
      grupos.map((g) => g[0]?.dato.valor ?? ""),
      candidatos,
      firmes ? "relectura" : null,
      true,
    );
  }

  const [elegido] = candidatos as [Aporte];
  const iguales = dichos.filter((a) => k(a) === k(elegido));
  const contradicho = iguales.length < dichos.length;
  // Si el documento que manda quedó ilegible, otro no lo reemplaza sin preguntar.
  const mandaIlegible = def.manda
    .slice(0, tipoQueManda ? def.manda.indexOf(tipoQueManda) : undefined)
    .some((t) =>
      aportes.some(
        (a) => a.origen.doc.tipo === t && a.dato.valor === ILEGIBLE && !cabe(a, elegido.dato.valor ?? ""),
      ),
    );

  const propios = (contradicho ? candidatos : iguales).map((a) => respaldoPropio(a, def, catalogo));
  // Lo calculado debe ser firme en todos: uno solo podría ser el certificado anterior.
  const calculado = propios.every((r) => r === "calculo");
  // Un número largo se lee igual de mal en dos imágenes si repite cifras: ahí solo cuenta el cruce con un texto.
  const cuenta = !def.amplia || iguales.some((a) => escrito(a) || a.origen.doc.paginas.every((p) => p.texto));
  const respaldo =
    (propios.includes("persona") ? "persona" : calculado ? "calculo" : null) ??
    (cuenta && !contradicho && seCruzan(iguales, campo, def)
      ? "cruce"
      : propios.includes("relectura")
        ? "relectura"
        : null);
  return hecho(
    lista(elegido.dato.valor ?? ""),
    iguales,
    mandaIlegible && respaldo !== "persona" ? null : respaldo,
  );
}

/** Los que coinciden en un código catastral que solo cambia una o dos cifras del que se leyó en la foto que manda. */
function desmienten(mandan: Aporte[], dichos: Aporte[], campo: string, def: Def): Aporte[] {
  if (def.tipo !== "catastral") return [];
  const k = (a: Aporte) => claveDe(def, a.dato.valor ?? "");
  const casi = (a: string, b: string) =>
    a !== b && a.length === b.length && [...a].filter((x, i) => x !== b[i]).length < 3;
  const cerca = dichos.filter((a) =>
    mandan.some((m) => m.origen.doc.paginas.some((p) => !p.texto) && casi(k(m), k(a))),
  );
  return [...Map.groupBy(cerca, k).values()].filter((g) => seCruzan(g, campo, def)).flat();
}

/** Si más de la mitad de sus lecturas es ese valor, con un trozo sin distinguir. */
function cabe(a: Aporte, valor: string): boolean {
  const junto = (v: string) => v.toUpperCase().replace(/[^A-Z0-9?]/g, "");
  const suya = a.origen.crudo?.entidades.find((x) => x.clase === a.ent.clase && x.ref === a.ent.ref);
  const lecturas = (suya?.datos.find((d) => d.campo === a.dato.campo)?.lecturas ?? []).map((l) =>
    junto(l ?? ""),
  );
  const caben = lecturas.filter(
    (l) =>
      l.length > 1 &&
      l.split("?").length === 2 &&
      new RegExp(`^${l.replace("?", "[A-Z0-9]{1,3}")}$`).test(junto(valor)),
  );
  return caben.length * 2 > lecturas.length;
}

type Def = Catalogo["campos"][string];

const todoTexto = (doc: Documento): boolean => doc.paginas.length > 0 && doc.paginas.every((p) => p.texto);

const escrito = (a: Aporte): boolean => !a.dato.lecturas && !a.dato.calculo;

/** El respaldo que un documento da por sí solo a lo que dice. */
function respaldoPropio(a: Aporte, def: Def, catalogo: Catalogo): Respaldo {
  if (escrito(a)) return "persona";
  if (!a.origen.tipo) return null;
  // `revisar` ya comprobó letra por letra que el texto del PDF lo trae.
  if (def.tipo === "literal" && a.dato.valor && a.dato.valor !== ILEGIBLE && todoTexto(a.origen.doc))
    return "calculo";
  if (a.dato.calculo) return anotacionesFirmes(a.origen.doc, a.dato.campo, catalogo) ? "calculo" : null;
  return firme(a.dato, def) ? "relectura" : null;
}

function firme(dato: Dato, def: Def): boolean {
  if (!dato.lecturas) return dato.valor !== ILEGIBLE;
  const grupos = recuento(def, dato.lecturas);
  // Si una sola lectura vio algo, las que dicen que no consta pudieron pasarlo por alto.
  if (!grupos[0]?.valor && grupos.length > 1) return false;
  return (grupos[0]?.veces ?? 0) >= LECTURAS_IGUALES;
}

/** Lo calculado vale lo que valga la más débil de las lecturas de que sale. */
function anotacionesFirmes(doc: Documento, campo: string, catalogo: Catalogo): boolean {
  return doc.entidades.every((e) =>
    e.datos.every((d) => {
      if (d.campo === "anotacion.valor" && campo !== "titulo.cuantia") return true;
      const def = catalogo.campos[d.campo];
      const cuenta = e.clase === "anotacion" || d.campo === "inmueble.total_anotaciones";
      return !cuenta || !def || firme(d, def);
    }),
  );
}

/**
 * Dos documentos de tipos distintos dicen lo mismo, sin compartir la lectura en que coinciden. Lo que
 * una persona escribió o confirmó en uno también respalda al otro.
 */
function seCruzan(iguales: Aporte[], campo: string, def: Def): boolean {
  const masLeido = (a: Aporte, desde: number): string | null => {
    if (escrito(a)) return dice(a) ? claveDe(def, a.dato.valor ?? "") : null;
    const [primero, segundo] = recuento(def, (a.dato.lecturas ?? []).slice(desde));
    return primero?.valor != null && primero.veces !== segundo?.veces ? claveDe(def, primero.valor) : null;
  };
  return iguales.some((a, i) =>
    iguales.slice(i + 1).some((b) => {
      if (a.origen.doc.tipo === b.origen.doc.tipo || !a.origen.tipo || !b.origen.tipo) return false;
      const desde = a.origen.archivo === b.origen.archivo ? 1 : 0;
      const leido = masLeido(a, desde);
      if (leido === null || leido !== masLeido(b, desde) || leido !== claveDe(def, a.dato.valor ?? ""))
        return false;
      // Un número solo cuenta junto al nombre o la dirección de su dueño.
      return !["persona.numero", "inmueble.matricula"].includes(campo) || mismaIdentidad(a.ent, b.ent);
    }),
  );
}

/** Cada documento que siga cargado dice lo que la persona vio, y ninguno nuevo dice otra cosa. */
function sigueValiendo(decision: Decision, aportes: Aporte[], def: Def): boolean {
  const igual = (a: string[], b: string[]) =>
    juntar(a.map((v) => clave(def.tipo, v))) === juntar(b.map((v) => clave(def.tipo, v)));
  const valores = (a: Aporte) => valoresDe(a.dato.valor, def);
  return [...Map.groupBy(aportes, (a) => a.origen.id)].every(([id, suyos]) => {
    const visto = decision.vistos[id];
    if (visto) return igual(suyos.flatMap(valores), visto);
    return suyos.every((a) => !dice(a) || igual(valores(a), decision.valores));
  });
}

/** Lo que se sabe de una persona por la clase de su número. */
function deducidos(hechos: Hecho[]): Hecho[] {
  const existe = new Set(hechos.map((h) => `${h.entidad}\n${h.campo}`));
  return hechos
    .filter((h) => h.campo === "persona.numero" && h.valores.length === 1 && !h.enConflicto)
    .flatMap((h) => {
      const clase = h.valores[0]?.slice(0, h.valores[0].indexOf("-"));
      const nuevo = (campo: string, valor: string): Hecho => ({
        ...h,
        campo,
        valores: [valor],
        respaldo: h.respaldo && "calculo",
      });
      return [
        nuevo("persona.tipo", clase === "nit" ? "juridica" : "natural"),
        ...(clase === "cc" || clase === "ti" ? [nuevo("persona.mayor_edad", String(clase === "cc"))] : []),
      ];
    })
    .filter((h) => !existe.has(`${h.entidad}\n${h.campo}`));
}
