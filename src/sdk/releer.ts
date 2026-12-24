import { z } from "zod";
import { type Caso, type Dato, type Documento, type Entidad, ILEGIBLE } from "#shared/caso.ts";
import { ampliar } from "./ampliar.ts";
import type { Catalogo } from "./catalogo.ts";
import type { Bloque, ClienteIA } from "./claude.ts";
import { claveDe, recuento } from "./comprobar.ts";
import {
  claseDe,
  comoTexto,
  conPartes,
  describir,
  entidadLeida,
  entidadSinCita,
  identificadores,
  imagen,
  REFS,
  reglas,
  revisar,
  texto,
} from "./lectura.ts";
import type { Abierto, Pagina, Recuadro } from "./paginas.ts";
import { dichos, documentosListos, LECTURAS_IGUALES, unirHechos } from "./unirHechos.ts";
import { clave, juntar, normalizar, partir } from "./valores.ts";

/** Primera lectura, tres relecturas y, si no bastan, dos más. Después se pregunta: no hay bucles. */
const TANDAS = [LECTURAS_IGUALES - 1, 2];
const MAXIMO = LECTURAS_IGUALES + 2;

type Relectura = { tipo: string; fecha: string | null; entidades: Entidad[] };

/** Los campos pedidos más los que permiten saber de quién son. */
function conIdentidad(campos: string[], catalogo: Catalogo): string[] {
  const clases = new Set<string>(campos.map(claseDe));
  for (const c of campos) {
    const tipo = catalogo.campos[c]?.tipo;
    if (tipo && ["persona", "inmueble", "titulo"].includes(tipo)) clases.add(tipo);
  }
  return [...new Set([...identificadores(catalogo).filter((c) => clases.has(claseDe(c))), ...campos])];
}

/**
 * Vuelve a leer solo esos campos de un documento, cada vez sobre una versión distinta de sus páginas y
 * sin decirle a Claude qué se leyó antes. Devuelve el documento con sus `lecturas` completas.
 */
export async function releer(
  archivo: Abierto,
  documento: Documento,
  campos: string[],
  catalogo: Catalogo,
  ia: ClienteIA,
): Promise<Documento> {
  const suyos = catalogo.documentos[documento.tipo]?.campos ?? [];
  const pedidos = conIdentidad([...campos, ...conPartes(campos).filter((c) => suyos.includes(c))], catalogo);
  // Un documento puede no traer con qué identificar a alguien: callarlo no es que esté ilegible.
  const exigidos = pedidos.filter((c) => suyos.includes(c));
  const leidos = pedidos.length ? pedidos : identificadores(catalogo);
  const respuesta = {
    tipo: z.enum([...Object.keys(catalogo.documentos), "otro"]),
    fecha: z.string().nullable(),
  };
  const nombre = catalogo.documentos[documento.tipo]?.nombre ?? "documento";
  const sistema = (conCita: boolean) => `${reglas(conCita)}

Las páginas traen un documento, y pueden traer partes de otros. Transcribe solo el documento principal: el que está en las páginas marcadas como propias. Si una página viene en dos imágenes, son su mitad de arriba y su mitad de abajo, y comparten unos renglones.

Responde:
- "tipo": uno de estos, o "otro": ${Object.entries(catalogo.documentos)
    .map(([id, d]) => `${id} (${d.nombre})`)
    .join("; ")}.
- "fecha": la de expedición o de firma del documento, AAAA-MM-DD; null si no la dice.
- "entidades": ${REFS} ${pedidos.length ? "Responde todos los campos de cada clase, con su valor, null o " + '"?".' : "Responde []."}

Campos:
${describir(pedidos, catalogo)}`;

  const propias = documento.paginas.flatMap((d) => archivo.paginas.find((p) => p.n === d.n) ?? []);
  const vecinas = vecinasDe(archivo, documento);
  const visibles = new Map([...propias, ...vecinas].map((p) => [p.n, p]));
  const hechas = Math.max(1, documento.lecturas?.tipo.length ?? 1) - 1;

  const una = async (v: number): Promise<Relectura | null> => {
    const contenido: Bloque[] = [];
    // En un PDF con texto se alterna el texto con la imagen de la página.
    const comoImagen = v % 2 === 1;
    const vistas = new Map<number, Pagina>();
    for (const p of [...visibles.values()].sort((a, b) => a.n - b.n)) {
      const propia = propias.includes(p);
      contenido.push(texto(propia ? `[Página ${p.n}, propia]` : `[Página ${p.n}, vecina]`));
      if (p.texto !== null && !comoImagen) {
        contenido.push(comoTexto(p));
        vistas.set(p.n, p);
      } else {
        const recuadro = propia ? documento.paginas.find((d) => d.n === p.n)?.recuadro : undefined;
        contenido.push(...(await p.version(v, recuadro as Recuadro | undefined)).map(imagen));
        vistas.set(p.n, { ...p, texto: null });
      }
    }
    const conCita = [...vistas.values()].some((p) => p.texto !== null);
    const r = await ia.pedir({
      operacion: "releer",
      sistema: sistema(conCita),
      contenido: [...contenido, texto(`El documento principal parece ser: ${nombre}. Transcríbelo.`)],
      esquema: z.object({
        ...respuesta,
        entidades: z.array(conCita ? entidadLeida(leidos) : entidadSinCita(leidos)),
      }),
    });
    return r && { ...r, entidades: revisar(r.entidades, exigidos, vistas, catalogo) };
  };

  const relecturas: Relectura[] = [];
  let resultado = documento;
  for (const [i, cuantas] of TANDAS.entries()) {
    const desde = hechas + relecturas.length;
    const faltan = Math.min(cuantas, MAXIMO - 1 - desde);
    if (faltan <= 0 || (i > 0 && !puedeMejorar(resultado, pedidos, catalogo))) break;
    const nuevas = await Promise.all(Array.from({ length: faltan }, (_, j) => una(desde + j)));
    // Una relectura sin respuesta cuenta como ilegible.
    relecturas.push(...nuevas.map((r) => r ?? { tipo: ILEGIBLE, fecha: ILEGIBLE, entidades: [] }));
    resultado = combinar(documento, relecturas, pedidos, catalogo);
  }
  return confirmar(resultado, propias, pedidos, catalogo, ia);
}

/** Lo que no se confirma en el recorte ampliado deja de tener las lecturas iguales que hacen falta: se pregunta. */
async function confirmar(
  doc: Documento,
  propias: Pagina[],
  campos: string[],
  catalogo: Catalogo,
  ia: ClienteIA,
): Promise<Documento> {
  const revisado = async (d: Dato): Promise<Dato> => {
    const def = catalogo.campos[d.campo];
    const pagina = propias.find((p) => p.n === d.pagina) ?? propias[0];
    if (!def?.amplia || !def.pide || !campos.includes(d.campo) || !d.lecturas || !d.valor) return d;
    if (!pagina || pagina.texto !== null || !firme(d, catalogo)) return d;
    const vistas = await ampliar(pagina, d.valor, def.pide, ia);
    if (!vistas) return d;
    // El recorte quita el respaldo, nunca lo da: ni sus tres lecturas ni las dos previas llegan a cuatro iguales.
    const quedan = [d.valor, d.valor, ...vistas.slice(0, LECTURAS_IGUALES - 1)];
    const relleno = Array<string>(MAXIMO - quedan.length).fill(ILEGIBLE);
    return masLeido({ ...d, lecturas: [...quedan, ...relleno] }, catalogo);
  };
  const entidades = await Promise.all(
    doc.entidades.map(async (e) => ({ ...e, datos: await Promise.all(e.datos.map(revisado)) })),
  );
  return { ...doc, entidades };
}

/** Con varios documentos en el archivo, la primera lectura pudo separarlos mal. */
function vecinasDe(archivo: Abierto, documento: Documento): Pagina[] {
  const suyas = documento.paginas.map((p) => p.n);
  if (!suyas.length || suyas.length === archivo.paginas.length) return [];
  const [primera, ultima] = [Math.min(...suyas), Math.max(...suyas)];
  return archivo.paginas.filter((p) => !suyas.includes(p.n) && (p.n === primera - 1 || p.n === ultima + 1));
}

/** Si dos lecturas más podrían completar las iguales que le faltan a algún dato. */
function puedeMejorar(doc: Documento, campos: string[], catalogo: Catalogo): boolean {
  const deben = (lecturas: (string | null)[], veces: number) =>
    veces < LECTURAS_IGUALES && lecturas.length < MAXIMO && veces + 2 >= LECTURAS_IGUALES;
  return doc.entidades.some((e) =>
    e.datos.some((d) => {
      const def = catalogo.campos[d.campo];
      if (!def || !d.lecturas || !campos.includes(d.campo)) return false;
      const vistas = d.lecturas.map((l) => normalizar(def.tipo, def.multiple, l));
      return deben(d.lecturas, recuento(def, vistas)[0]?.veces ?? 0);
    }),
  );
}

/** Los identificadores que se han leído de una entidad, para reconocerla en otra lectura. */
type Registro = { entidad: Entidad; fuertes: Set<string>; debiles: Set<string>; veces: number };

function huellas(e: Entidad, catalogo: Catalogo): { fuerte: string | null; debiles: string[] } {
  const v = (campo: string) => {
    const def = catalogo.campos[`${e.clase}.${campo}`];
    const crudo = e.datos.find((d) => d.campo === `${e.clase}.${campo}`)?.valor ?? null;
    const n = def ? normalizar(def.tipo, false, crudo) : null;
    return n === null || n === ILEGIBLE || !def ? null : clave(def.tipo, n);
  };
  const lista = (...x: (string | null)[]) => x.filter((y) => y !== null);
  switch (e.clase) {
    case "negocio":
      return { fuerte: "negocio", debiles: [] };
    case "anotacion":
      return { fuerte: v("numero"), debiles: [] };
    case "persona":
      return { fuerte: v("numero"), debiles: lista(v("nombre")) };
    case "inmueble":
      return { fuerte: v("matricula"), debiles: lista(v("direccion")) };
    case "titulo": {
      const [n, f] = [v("numero"), v("fecha")];
      return { fuerte: n && f && `${n} ${f}`, debiles: lista(n && `n ${n}`, f && `f ${f}`) };
    }
  }
}

/** Agrega las relecturas al documento, emparejando sus entidades por número o nombre. */
export function combinar(
  documento: Documento,
  relecturas: Relectura[],
  campos: string[],
  catalogo: Catalogo,
): Documento {
  const registros: Registro[] = [];
  const registrar = (entidad: Entidad, veces: number): Registro => {
    const r: Registro = { entidad, fuertes: new Set(), debiles: new Set(), veces };
    registros.push(r);
    return r;
  };
  const recordar = (r: Registro, h: ReturnType<typeof huellas>) => {
    if (h.fuerte) r.fuertes.add(h.fuerte);
    for (const d of h.debiles) r.debiles.add(d);
  };
  for (const e of documento.entidades) recordar(registrar(e, relecturas.length), huellas(e, catalogo));

  const emparejadas = relecturas.map(({ entidades }) => {
    const usados = new Map<Registro, Entidad>();
    const pendientes = new Set(entidades);
    const intentar = (cumple: (r: Registro, h: ReturnType<typeof huellas>) => boolean) => {
      for (const e of pendientes) {
        const h = huellas(e, catalogo);
        const posibles = registros.filter(
          (r) => r.entidad.clase === e.clase && !usados.has(r) && cumple(r, h),
        );
        const [unico] = posibles;
        if (!unico || posibles.length > 1) continue;
        usados.set(unico, e);
        recordar(unico, h);
        pendientes.delete(e);
      }
    };
    intentar((r, h) => h.fuerte !== null && r.fuertes.has(h.fuerte));
    intentar((r, h) => h.debiles.some((d) => r.debiles.has(d)));
    // Un documento con un solo inmueble habla del mismo, aunque una lectura no alcance su número.
    intentar(
      (r) => r.entidad.clase === "inmueble" && entidades.filter((e) => e.clase === "inmueble").length === 1,
    );
    for (const e of pendientes) {
      const h = huellas(e, catalogo);
      if (!h.fuerte && !h.debiles.length) continue;
      const r = registrar({ ref: `nueva-${registros.length}`, clase: e.clase, datos: [] }, 0);
      usados.set(r, e);
      recordar(r, h);
    }
    for (const r of usados.keys()) if (r.entidad.ref.startsWith("nueva-")) r.veces++;
    return usados;
  });

  // Lo que solo vio la minoría de las relecturas es un error de lectura, no otra entidad.
  const vistos = registros.filter((r) => r.veces * 2 > relecturas.length);
  const nuevos = (clase: string) =>
    vistos.filter((r) => r.entidad.clase === clase && r.entidad.ref.startsWith("nueva-")).length;
  const nombrados = new Set(
    documento.entidades.flatMap((e) => e.datos.flatMap((d) => partir(d.valor ?? ""))),
  );
  const respondidas = relecturas.filter((l) => l.entidades.length).length;
  const sobra = (r: Registro): boolean => {
    const { clase, ref, datos } = r.entidad;
    if (
      !["persona", "titulo"].includes(clase) ||
      ref.startsWith("nueva-") ||
      respondidas < LECTURAS_IGUALES - 1
    )
      return false;
    if (!campos.some((c) => claseDe(c) === clase)) return false;
    const veces = emparejadas.filter((usados) => usados.has(r)).length;
    // Alguien de quien la primera lectura no distinguió nada es el que las demás sí vieron.
    if (!veces && !r.fuertes.size && !r.debiles.size && nuevos(clase)) return true;
    // Un tercero mencionado sin número, que nadie nombra.
    const sinNumero = datos.some((d) => d.campo === `${clase}.numero` && d.valor === null);
    return sinNumero && !nombrados.has(ref) && veces * 2 <= respondidas;
  };
  const validos = vistos.filter((r) => !sobra(r));
  const previas = Math.max(1, documento.lecturas?.tipo.length ?? 1);
  const relleno = (n: number) => Array<string | null>(n).fill(ILEGIBLE);

  const entidades = validos.map((r): Entidad => {
    const suyos = campos.filter((c) => claseDe(c) === r.entidad.clase);
    const datos = new Map<string, Dato>(r.entidad.datos.map((d) => [d.campo, d]));
    for (const campo of suyos) {
      const def = catalogo.campos[campo];
      if (!def) continue;
      const previo = datos.get(campo);
      if (previo && !previo.lecturas) continue;
      const dichos = emparejadas.map((usados) => usados.get(r)?.datos.find((d) => d.campo === campo));
      if (!previo && dichos.every((d) => (d?.valor ?? null) === null)) continue;
      const lecturas = previo?.lecturas ?? relleno(previas);
      let ejemplo: Dato | undefined;
      const nuevas = emparejadas.map((usados, i) => {
        const dato = dichos[i];
        const valor = traducir(dato?.valor ?? (dato ? null : ILEGIBLE), def, usados, validos);
        if (valor !== null && valor !== ILEGIBLE) ejemplo ??= dato;
        return valor;
      });
      datos.set(campo, {
        ...(previo ?? { campo, valor: null, ...(ejemplo?.pagina ? { pagina: ejemplo.pagina } : {}) }),
        lecturas: [...lecturas, ...nuevas].slice(0, MAXIMO),
      });
    }
    return { ...r.entidad, datos: [...datos.values()].map((d) => masLeido(d, catalogo)) };
  });
  return {
    ...documento,
    lecturas: {
      tipo: [...(documento.lecturas?.tipo ?? [documento.tipo]), ...relecturas.map((r) => r.tipo)].slice(
        0,
        MAXIMO,
      ),
      fecha: [
        ...(documento.lecturas?.fecha ?? [documento.fecha ?? null]),
        ...relecturas.map((r) => r.fecha),
      ].slice(0, MAXIMO),
    },
    entidades,
  };
}

/** Cambia los ref de una relectura por los del documento. */
function traducir(
  valor: string | null,
  def: Catalogo["campos"][string],
  usados: Map<Registro, Entidad>,
  validos: Registro[],
): string | null {
  if (valor === null || valor === ILEGIBLE || !["persona", "inmueble", "titulo"].includes(def.tipo))
    return valor;
  const refs = (def.multiple ? partir(valor) : [valor]).map((ref) => {
    const par = [...usados].find(([, e]) => e.clase === def.tipo && e.ref === ref.trim());
    return par && validos.includes(par[0]) ? par[0].entidad.ref : ILEGIBLE;
  });
  return refs.includes(ILEGIBLE) ? ILEGIBLE : juntar(refs);
}

function masLeido(d: Dato, catalogo: Catalogo): Dato {
  const def = catalogo.campos[d.campo];
  if (!def || !d.lecturas) return d;
  const normales = d.lecturas.map((l) => normalizar(def.tipo, def.multiple, l));
  const primera = recuento(def, normales)[0];
  return { ...d, valor: primera ? primera.valor : ILEGIBLE };
}

/** Con qué se reconoce a una entidad cuando el documento no trae su número. */
const DEBIL: Record<string, string> = {
  "persona.numero": "persona.nombre",
  "inmueble.matricula": "inmueble.direccion",
};

function firme(d: Dato, catalogo: Catalogo): boolean {
  const def = catalogo.campos[d.campo];
  if (!def || !d.lecturas) return true;
  const normales = d.lecturas.map((l) => normalizar(def.tipo, def.multiple, l));
  return (recuento(def, normales)[0]?.veces ?? 0) >= LECTURAS_IGUALES;
}

/** Se avisa si un documento los trae distintos (validateCase). */
const SE_COMPARAN = new Set(["persona.nombre", "inmueble.codigo_catastral"]);

/**
 * Qué falta releer, por documento. Va todo lo que no tiene respaldo, lo use o no la solicitud: el tope de
 * lecturas es por documento, y al saberse quién es quién hacen falta datos que antes no se usaban.
 */
export function porReleer(caso: Caso, catalogo: Catalogo): Record<string, string[]> {
  const pedidos = new Map<string, Set<string>>();
  const pedir = (id: string, campo?: string) => {
    const doc = caso.documentos[id];
    if (!doc || caso.correcciones[id]?.tipo || (doc.lecturas?.tipo.length ?? 1) >= MAXIMO) return;
    const campos = pedidos.get(id) ?? new Set();
    if (campo) campos.add(campo);
    pedidos.set(id, campos);
  };
  const tiene = (doc: Documento, campo: string) =>
    doc.entidades.some((e) => e.datos.some((d) => d.campo === campo));
  const calculados = new Set(Object.values(catalogo.documentos).flatMap((d) => d.calcula));

  const hechos = unirHechos(caso, catalogo);
  const listos = documentosListos(caso, catalogo);
  for (const h of hechos) {
    // Un número que no se entiende se relee aunque otro documento ya lo respalde: ese podría ser de otra persona.
    if (h.campo === "persona.numero")
      for (const [id, doc] of listos)
        if (doc.entidades.some((e) => e.datos.some((d) => d.campo === h.campo && d.valor === ILEGIBLE)))
          pedir(id, h.campo);
    if (h.respaldo !== null || calculados.has(h.campo)) continue;
    if (h.campo.startsWith("documento.")) {
      for (const id of h.documentos) pedir(id);
      continue;
    }
    const def = catalogo.campos[h.campo];
    if (!def?.pide) continue;
    // Un número largo que coincide en varias imágenes se confirma en una: en la del documento que manda.
    const manda = def.amplia && !h.enConflicto && h.documentos.length > 1 ? def.manda[0] : undefined;
    const solo = h.documentos.find((id) => {
      const doc = caso.documentos[id];
      return manda && doc?.tipo === manda && (doc.lecturas?.tipo.length ?? 1) === 1;
    });
    for (const [id, doc] of Object.entries(caso.documentos)) {
      if (solo && id !== solo) continue;
      const suyo =
        h.documentos.includes(id) ||
        listos
          .get(id)
          ?.entidades.some((e) => e.datos.some((d) => d.campo === h.campo && d.valor === ILEGIBLE));
      if (suyo && tiene(doc, h.campo)) pedir(id, h.campo);
      // La duda puede venir de un documento que solo trae el nombre o la dirección.
      const debil = DEBIL[h.campo];
      if (!debil) continue;
      for (const e of doc.entidades) {
        const numero = e.datos.find((d) => d.campo === h.campo)?.valor ?? null;
        const dato = e.datos.find((d) => d.campo === debil);
        if (numero === null && dato?.valor && !firme(dato, catalogo)) pedir(id, debil);
      }
    }
  }
  // Lo que otro documento contradice se relee ahí: puede ser una contradicción o un dígito mal visto.
  for (const d of dichos(caso, catalogo)) {
    const def = catalogo.campos[d.campo];
    const h = hechos.find((x) => x.entidad === d.entidad && x.campo === d.campo);
    if (!def || !SE_COMPARAN.has(d.campo) || d.firme || !d.valor || d.valor === ILEGIBLE) continue;
    if (h?.valores.length === 1 && claveDe(def, h.valores[0] ?? "") !== claveDe(def, d.valor))
      pedir(d.documento, d.campo);
  }
  // De las anotaciones sale quién es el dueño: se releen siempre, todas.
  for (const [id, doc] of Object.entries(caso.documentos)) {
    if (!catalogo.documentos[doc.tipo]?.calcula.length || (doc.lecturas?.tipo.length ?? 1) > 1) continue;
    for (const c of catalogo.documentos[doc.tipo]?.campos ?? [])
      if (claseDe(c) === "anotacion" || c === "inmueble.total_anotaciones") pedir(id, c);
  }
  return Object.fromEntries([...pedidos].map(([id, campos]) => [id, [...campos].sort()]));
}
