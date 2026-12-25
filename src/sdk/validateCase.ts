import type { Caso, Hecho, Pendiente } from "#shared/caso.ts";
import { ILEGIBLE } from "#shared/caso.ts";
import type { Entorno } from "#shared/minuta.ts";
import type { Catalogo } from "./catalogo.ts";
import { Contexto, claseDeEntidad, sePuedeUsar } from "./contexto.ts";
import { medidaDudosa } from "./filtros.ts";
import { armar } from "./generateMinute.ts";
import { type Requisito, requisitosDe } from "./resolveRequirements.ts";
import { resumen } from "./searchActs.ts";
import { type Dicho, dichos, IDENTIDAD } from "./unirHechos.ts";
import { clave, juntar, mismoValor } from "./valores.ts";

/** Los actos de la solicitud con quién ocupa cada papel, lo haya puesto el código o una persona. */
export function asignarPapeles(caso: Caso, catalogo: Catalogo, notaria: Entorno): Caso["actos"] {
  const ctx = new Contexto(caso, catalogo, notaria);
  return caso.actos.map(({ id }) => ({
    id,
    papeles: Object.fromEntries(
      Object.entries(catalogo.actos[id]?.papeles ?? {})
        // Un papel condicionado se recalcula siempre: la condición puede cambiar.
        .filter(([, p]) => !p.si)
        .map(([papel]) => [papel, ctx.papel(id, papel)]),
    ),
  }));
}

/** Todo lo que debe resolver una persona. Vacío = la minuta está lista. */
export function validateCase(caso: Caso, catalogo: Catalogo, notaria: Entorno): Pendiente[] {
  const actos = deActos(caso, catalogo);
  if (actos.some((p) => p.efecto === "bloquea") && !caso.actos.some((a) => catalogo.actos[a.id]))
    return actos;
  const ctx = new Contexto(caso, catalogo, notaria);
  const requisitos = revisar(ctx);
  const dicho = dichos(caso, catalogo);
  const papeles = dePapeles(ctx, requisitos);
  const todos = [
    ...actos,
    // Primero quién es quién, si ningún documento lo dice: de eso dependen las demás preguntas.
    ...papeles.filter((p) => p.id.startsWith("papel/")),
    ...deDatos(ctx, requisitos, dicho),
    ...deMedidas(ctx),
    // Lo demás de los papeles sale de los documentos: antes se confirman ellos.
    ...deConfirmar(ctx, caso),
    ...papeles.filter((p) => !p.id.startsWith("papel/")),
    ...deRequisitos(ctx, requisitos),
    ...deSugerencias(ctx),
    ...advertencias(ctx, dicho, caso),
    ...(caso.hallazgosIA ?? []),
  ];
  const cerrados = new Set(caso.cerrados);
  const unicos = new Map(todos.map((p) => [p.id, p]));
  // Un cierre nunca tapa lo que bloquea.
  return [...unicos.values()].filter((p) => p.efecto === "bloquea" || !cerrados.has(p.id));
}

/** Recorre toda la minuta para saber qué datos usa. */
function revisar(ctx: Contexto): Requisito[] {
  armar(ctx);
  for (const s of sugeridos(ctx)) ctx.cumple(s.si, s.alcance);
  return requisitosDe(ctx);
}

/** Cómo se nombra una entidad ante una persona. */
const DE_INMUEBLE = [
  "certificado-tradicion",
  "predial",
  "paz-y-salvo-municipal",
  "paz-y-salvo-administracion",
];

export function nombrar(ctx: Contexto, entidad: string): string {
  const v = (campo: string) => ctx.hecho(entidad, campo)?.valores[0];
  const [clase, resto = ""] = [claseDeEntidad(entidad), entidad.slice(entidad.indexOf(":") + 1)];
  if (clase === "persona") return v("persona.nombre") ?? resto.toUpperCase().replace(/^\?.*/, "una persona");
  if (clase === "inmueble") return v("inmueble.matricula") ?? v("inmueble.direccion") ?? "un inmueble";
  if (clase === "titulo")
    return `el título ${v("titulo.numero") ?? ""}${v("titulo.fecha") ? ` del ${v("titulo.fecha")}` : ""}`;
  return "este negocio";
}

// --- Actos ----------------------------------------------------------------------------------------

function deActos(caso: Caso, catalogo: Catalogo): Pendiente[] {
  const [principal, ...otros] = caso.actos.map((a) => a.id);
  const bloquea = (acto: string, mensaje: string): Pendiente => ({
    id: `acto/${acto || "ninguno"}`,
    efecto: "bloquea",
    mensaje,
    ...(acto ? { acto } : {}),
  });
  if (!principal) return [bloquea("", "Elige el tipo de minuta.")];
  const salida: Pendiente[] = [];
  const ids = [principal, ...otros];
  for (const id of ids) {
    const { nombre, disponible, solo_con } = resumen(id, catalogo);
    if (!disponible)
      salida.push(bloquea(id, `${nombre} no está disponible. Quítalo o cambia el tipo de minuta.`));
    else if (id === principal && solo_con)
      salida.push(bloquea(id, `${nombre} no es un tipo de minuta: solo se marca junto a otro acto.`));
    else if (id !== principal && !catalogo.actos[principal]?.admite.includes(id))
      salida.push(bloquea(id, `Esta minuta no admite ${nombre}. Quítalo.`));
    else if (solo_con && !solo_con.some((s) => ids.includes(s)))
      salida.push(
        bloquea(id, `${nombre} necesita ${solo_con.map((s) => resumen(s, catalogo).nombre).join(" o ")}.`),
      );
  }
  return salida;
}

// --- Datos ----------------------------------------------------------------------------------------

/** Lo que traerá un documento que ya se está pidiendo no se pregunta aparte. */
function porVenir(ctx: Contexto, requisitos: Requisito[]) {
  const { documentos } = ctx.catalogo;
  const pedidos = requisitos.filter(
    (r) => r.efecto === "bloquea" && r.documentos.length && !r.aportado.length,
  );
  return (campo: string, entidad?: string): boolean =>
    pedidos.some(
      (r) =>
        (!r.entidad ||
          !entidad ||
          r.entidad === entidad ||
          claseDeEntidad(r.entidad) !== claseDeEntidad(entidad)) &&
        r.documentos.some((d) =>
          [...(documentos[d]?.campos ?? []), ...(documentos[d]?.calcula ?? [])].includes(campo),
        ),
    );
}

/** Dentro de una frase, sin tocar las siglas. */
const minuscula = (s: string) => (/^\p{Lu}{2}/u.test(s) ? s : s.charAt(0).toLowerCase() + s.slice(1));

function deDatos(ctx: Contexto, requisitos: Requisito[], dicho: Dicho[]): Pendiente[] {
  const { campos } = ctx.catalogo;
  const porDato = Map.groupBy(dicho, (d) => `${d.entidad}\n${d.campo}`);
  // La fecha de un poder no es la de un título: sin número y sin que nadie lo nombre, no se usa en nada.
  const ajeno = (e: string) =>
    e.startsWith("titulo:?") &&
    !ctx.hecho(e, "titulo.numero") &&
    !ctx.hechos.some((h) => h.valores.includes(e));
  const dudas = ctx.hechos.filter((h) => IDENTIDAD.has(h.campo) && !sePuedeUsar(h) && !ajeno(h.entidad));
  const datos = new Map([...ctx.faltan, ...dudas.map((h) => [`${h.entidad}\n${h.campo}`, h] as const)]);
  const vendra = porVenir(ctx, requisitos);

  return [...datos.values()].flatMap(({ entidad, campo }): Pendiente[] => {
    const def = campos[campo];
    const h = ctx.hecho(entidad, campo);
    if (!def || (!h && vendra(campo, entidad))) return [];
    // Primero, quién es; responder otro dato daría por buena su identidad.
    if (!IDENTIDAD.has(campo) && dudas.some((d) => d.entidad === entidad)) return [];
    const suyos = porDato.get(`${entidad}\n${campo}`) ?? [];
    const leidos = [
      ...new Map(suyos.flatMap((d) => d.leidos).map((v) => [clave(def.tipo, v), v])).values(),
    ].sort();
    const que = `${minuscula(def.nombre)}${entidad === "negocio" ? "" : ` (${nombrar(ctx, entidad)})`}`;
    const mensaje = h?.enConflicto
      ? `Los documentos no coinciden: ${que}.`
      : h && leidos.length
        ? `Confirma: ${que}.`
        : `Falta: ${que}.`;
    const opciones = h?.enConflicto
      ? h.valores
      : def.tipo === "booleano"
        ? ["true", "false"]
        : (def.opciones ?? leidos);
    // Un número se aclara en el documento donde no se distingue.
    const donde =
      suyos.find((d) => IDENTIDAD.has(campo) && d.valor === ILEGIBLE) ??
      suyos.find((d) => d.leidos.length) ??
      suyos[0];
    return [
      {
        id: `dato/${entidad}/${campo}/${juntar(leidos)}`,
        efecto: "bloquea",
        mensaje,
        entidad,
        campo,
        ...(donde && h ? { documento: donde.documento } : {}),
        ...(opciones.length ? { opciones } : {}),
      },
    ];
  });
}

/** Un área o un lindero de 12.500 metros: si son miles o decimales lo decide una persona. */
function deMedidas(ctx: Contexto): Pendiente[] {
  return [...ctx.leidos.values()].flatMap(({ entidad, campo }): Pendiente[] => {
    if (!/(area|linderos)$/.test(campo)) return [];
    const h = ctx.hecho(entidad, campo);
    const duda = h && sePuedeUsar(h) ? medidaDudosa(h.valores[0] ?? "") : undefined;
    if (!duda) return [];
    const de = entidad === "negocio" ? "" : ` (${nombrar(ctx, entidad)})`;
    return [
      {
        id: `dato/${entidad}/${campo}/${duda.medida}`,
        efecto: "bloquea",
        mensaje: `${ctx.catalogo.campos[campo]?.nombre}${de}: en «${duda.medida}» no se sabe si el punto separa miles o decimales. Elige cómo es.`,
        entidad,
        campo,
        opciones: duda.opciones,
      },
    ];
  });
}

// --- Papeles --------------------------------------------------------------------------------------

function dePapeles(ctx: Contexto, requisitos: Requisito[]): Pendiente[] {
  const salida: Pendiente[] = [];
  const vendra = porVenir(ctx, requisitos);
  for (const [acto, def] of ctx.actos) {
    const { automatica } = ctx.catalogo.fiabilidad.papeles;
    const papeles = Object.entries(def.papeles).filter(([, p]) => !p.si);
    const completo = papeles.every(([p]) => ctx.papel(acto, p).length);
    if (completo && !automatica.includes(acto) && papeles.some(([p]) => !ctx.fijado(acto, p)))
      salida.push({
        id: `papeles/${acto}`,
        efecto: "bloquea",
        mensaje: `Confirma quién es quién en ${minuscula(def.nombre)}.`,
        acto,
      });
    for (const [papel, p] of papeles) {
      const quienes = ctx.papel(acto, papel);
      const de = { acto, papel };
      if (!quienes.length) {
        const viene = p.origen.some((o) => {
          const [primero = "", campo] = o.split(".");
          const base = primero === "negocio" ? "negocio" : def.papeles[primero]?.tipo;
          return campo !== undefined && base !== undefined && vendra(`${base}.${campo}`);
        });
        if (viene) continue;
        const opciones = ctx.hechos.filter((h) => claseDeEntidad(h.entidad) === p.tipo).map((h) => h.entidad);
        salida.push({
          id: `papel/${acto}/${papel}`,
          efecto: "bloquea",
          mensaje: `Falta decir quién o qué es: ${minuscula(p.etiqueta)} (${minuscula(def.nombre)}).`,
          ...de,
          ...(opciones.length ? { opciones: [...new Set(opciones)] } : {}),
        });
        continue;
      }
      const fijado = ctx.fijado(acto, papel);
      // Lo que cambió una persona se compara con su origen; lo asignado, con lo que debe coincidir.
      const contra = [...(fijado ? p.origen.filter(contradice(ctx, p.tipo)) : []), ...p.coincide];
      for (const o of contra) {
        const otros = ctx.origen(acto, o, false, p.tipo);
        // Lo que puso una persona se avisa también si su origen dice que no hay ninguno.
        if (!otros || (!otros.length && !fijado) || juntar(otros) === juntar(quienes)) continue;
        // Otro origen que no aplicaba no contradice: solo cuenta el primero.
        if (fijado && p.origen.includes(o) && o !== primeroQueAplica(ctx, acto, p)) continue;
        const nombres = (es: string[]) => es.map((e) => nombrar(ctx, e)).join(", ");
        salida.push({
          id: `coincide/${acto}/${papel}/${juntar(quienes)}/${juntar(otros)}`,
          efecto: fijado ? "advierte" : "bloquea",
          mensaje:
            `${p.etiqueta}: ${nombres(quienes)}. Pero los documentos dicen ${nombres(otros) || "que no hay"}.`.replaceAll(
              "..",
              ".",
            ),
          ...de,
          opciones: [...new Set([...quienes, ...otros])],
        });
      }
    }
  }
  return salida;
}

const primeroQueAplica = (
  ctx: Contexto,
  acto: string,
  { origen, tipo }: { origen: string[]; tipo: string },
) => origen.find((o) => ctx.origen(acto, o, false, tipo) !== null);
/** Que se haya cargado una cédula no contradice que otorgue otra persona. */
const contradice = (ctx: Contexto, tipo: string) => (origen: string) =>
  tipo === "inmueble" || !ctx.catalogo.documentos[origen];

// --- Requisitos y actos sugeridos -----------------------------------------------------------------

function deRequisitos(ctx: Contexto, requisitos: Requisito[]): Pendiente[] {
  return requisitos.flatMap((r): Pendiente[] => {
    if (r.efecto === "apoya" || r.aportado.length) return [];
    const de = r.entidad ? ` (${nombrar(ctx, r.entidad)})` : "";
    return [
      {
        id: `requisito/${r.id}`,
        efecto: r.efecto,
        mensaje: `${r.mensaje ?? `Falta: ${minuscula(r.nombre)}`}${de}.`,
        fuente: r.fuente,
        ...(r.entidad ? { entidad: r.entidad } : {}),
        ...(r.acto ? { acto: r.acto } : {}),
      },
    ];
  });
}

/** Los actos que sugieren los marcados, salvo si ya incluyen a la entidad por la que se sugieren. */
function sugeridos(ctx: Contexto) {
  return ctx.actos.flatMap(([acto, def]) =>
    def.sugiere.flatMap((s) =>
      (s.cada ? ctx.cada(s.cada, acto) : [undefined]).flatMap((entidad) => {
        const marcado = ctx.actos.some(([id]) => id === s.acto);
        if (marcado && (!entidad || ctx.actosDe(entidad).includes(s.acto))) return [];
        return [{ ...s, entidad, marcado, alcance: { acto, ...(entidad ? { entidad } : {}) } }];
      }),
    ),
  );
}

function deSugerencias(ctx: Contexto): Pendiente[] {
  return sugeridos(ctx).flatMap((s): Pendiente[] => {
    if (!ctx.cumple(s.si, s.alcance)) return [];
    const { nombre, disponible } = resumen(s.acto, ctx.catalogo);
    const que = !disponible
      ? `Otorga antes ${minuscula(nombre)} en otra escritura y carga el certificado nuevo`
      : s.marcado
        ? `Inclúyelo en ${minuscula(nombre)}`
        : `Marca ${minuscula(nombre)}`;
    return [
      {
        id: `sugiere/${s.acto}/${s.entidad ?? ""}`,
        efecto: s.efecto,
        mensaje: `${s.mensaje}${s.entidad ? ` (${nombrar(ctx, s.entidad)})` : ""}. ${que}.`,
        fuente: s.fuente,
        acto: s.acto,
        ...(s.entidad ? { entidad: s.entidad } : {}),
      },
    ];
  });
}

// --- Modo asistido --------------------------------------------------------------------------------

/** Los documentos cuyos datos se usan y cuyo tipo aún no está demostrado: se confirman con un clic. */
function deConfirmar(ctx: Contexto, caso: Caso): Pendiente[] {
  const { fiabilidad, documentos, campos } = ctx.catalogo;
  const confirmado = (id: string) => {
    const c = caso.correcciones[id];
    const dato = (e: { clase: string; ref: string }, campo: string) =>
      c?.entidades.some(
        (x) => x.clase === e.clase && x.ref === e.ref && x.datos.some((d) => d.campo === campo),
      );
    return (
      Boolean(c?.tipo) &&
      (caso.documentos[id]?.entidades ?? []).every((e) =>
        e.datos.every((d) => dato(e, d.campo) || d.valor === ILEGIBLE),
      )
    );
  };
  const aceptado = (h: Hecho): boolean => {
    if (!h.respaldo || h.respaldo === "persona" || h.documentos.some(confirmado)) return true;
    const demostrados = h.documentos.filter((d) =>
      fiabilidad[h.respaldo as "cruce"].automatica.includes(ctx.tipos.get(d) ?? ""),
    );
    return demostrados.length >= (h.respaldo === "cruce" ? 2 : 1);
  };
  const usados = [...ctx.leidos.values()].flatMap((d) => ctx.hecho(d.entidad, d.campo) ?? []);
  const porConfirmar = new Set<string>();
  for (const h of usados) {
    if (!sePuedeUsar(h) || aceptado(h) || h.documentos.some((d) => porConfirmar.has(d))) continue;
    const manda = campos[h.campo]?.manda ?? [];
    const lugar = (d: string) => {
      const i = manda.indexOf(ctx.tipos.get(d) ?? "");
      return i < 0 ? manda.length : i;
    };
    const [elegido] = h.documentos.filter((d) => caso.documentos[d]).sort((a, b) => lugar(a) - lugar(b));
    if (elegido) porConfirmar.add(elegido);
  }
  return [...porConfirmar].sort().map((id) => ({
    id: `confirmar/${id}`,
    efecto: "bloquea",
    mensaje: `Confirma los datos: ${minuscula(documentos[ctx.tipos.get(id) ?? ""]?.nombre ?? "este documento")}.`,
    documento: id,
  }));
}

// --- Advertencias ---------------------------------------------------------------------------------

const YA_PASARON = new Set([
  "titulo.fecha",
  "inmueble.predial_fecha",
  "inmueble.municipal_fecha",
  "persona.redam_consulta",
]);

function advertencias(ctx: Contexto, dicho: Dicho[], caso: Caso): Pendiente[] {
  const salida: Pendiente[] = [];
  const advierte = (id: string, mensaje: string, resto: Partial<Pendiente> = {}) =>
    salida.push({ id, efecto: "advierte", mensaje, ...resto });
  const de = (clase: string) =>
    [...new Set(ctx.hechos.map((h) => h.entidad))].filter((e) => claseDeEntidad(e) === clase);
  const v = (e: string, campo: string) => ctx.hecho(e, campo)?.valores[0];

  const usados = new Set([...ctx.leidos.values()].map((d) => d.entidad));

  // Uno sin páginas suyas es un resto de otro documento: no quedó nada sin usar.
  for (const [id, tipo] of ctx.tipos)
    if (tipo === "otro" && caso.documentos[id]?.paginas.length)
      advierte(`otro/${id}`, "No se reconoció este documento y no se usó.", { documento: id });

  const personas = de("persona");
  for (const [i, a] of personas.entries())
    for (const b of personas.slice(i + 1)) {
      const [x, y] = [v(a, "persona.nombre"), v(b, "persona.nombre")];
      if (x && y && (usados.has(a) || usados.has(b)) && mismoValor("nombre", x, y))
        advierte(
          `dos-numeros/${a}/${b}`,
          `${x} aparece con dos documentos de identidad. ¿Son dos personas?`,
          {
            entidad: a,
            opciones: [a, b],
          },
        );
    }
  const DE_TITULO = ["titulo.numero", "titulo.fecha", "titulo.despacho"];
  const titulos = de("titulo");
  for (const [i, a] of titulos.entries())
    for (const b of titulos.slice(i + 1)) {
      const difieren = DE_TITULO.filter(
        (c) => v(a, c) !== v(b, c) && !mismoValor("texto", v(a, c) ?? "", v(b, c) ?? ""),
      );
      if ((usados.has(a) || usados.has(b)) && difieren.length === 1)
        advierte(
          `titulos/${a}/${b}`,
          `${nombrar(ctx, a)} y ${nombrar(ctx, b)} difieren en un solo dato. ¿Son el mismo?`,
          { entidad: a, opciones: [a, b] },
        );
    }

  // Nombre distinto en otro documento: vale el que manda, y se avisa.
  for (const e of personas) {
    const vale = v(e, "persona.nombre");
    if (!vale || !usados.has(e)) continue;
    const otros = dicho.filter(
      (d) =>
        d.entidad === e &&
        d.campo === "persona.nombre" &&
        d.valor &&
        d.valor !== ILEGIBLE &&
        !mismoValor("nombre", d.valor, vale),
    );
    for (const o of otros)
      advierte(
        `nombre/${e}/${clave("nombre", o.valor ?? "")}`,
        `Otro documento escribe ${o.valor} en lugar de ${vale}.`,
        {
          entidad: e,
          campo: "persona.nombre",
          documento: o.documento,
        },
      );
  }

  // Lo que un documento dice y otro niega, aunque la minuta solo tome uno.
  const seguro = (e: string, campo: string) => {
    const h = ctx.hecho(e, campo);
    return h && sePuedeUsar(h) ? h.valores : [];
  };
  for (const e of de("inmueble")) {
    if (!usados.has(e)) continue;
    const duenos = seguro(e, "inmueble.propietarios");
    for (const [papel, nombre] of [
      ["predial", "El predial"],
      ["municipal", "El paz y salvo municipal"],
    ]) {
      const [titular] = seguro(e, `inmueble.${papel}_titular`);
      const [numero] = seguro(e, `inmueble.${papel}_identificacion`);
      const esDueno = duenos.some(
        (d) =>
          (!numero || d === `persona:${numero}`) &&
          (!titular || mismoValor("nombre", titular, v(d, "persona.nombre") ?? "")),
      );
      if (duenos.length && (titular || numero) && !esDueno)
        advierte(
          `titular/${e}/${papel}`,
          `${nombre} está a nombre de ${[titular, numero?.toUpperCase()].filter(Boolean).join(", ")}, y el certificado de tradición dice que el dueño es otro.`,
          { entidad: e, campo: `inmueble.${papel}_titular` },
        );
    }
    // Un código antiguo y uno vigente del mismo predio son distintos sin contradecirse.
    const completo = (x: string | null) =>
      x && clave("catastral", x).length === 30 ? clave("catastral", x) : null;
    const vale = completo(v(e, "inmueble.codigo_catastral") ?? null);
    // En una foto, una o dos cifras de treinta se leen mal igual varias veces.
    const deFoto = (id: string, otro: string) =>
      caso.documentos[id]?.paginas.some((p) => !p.texto) &&
      [...otro].filter((x, i) => x !== vale?.[i]).length < 3;
    for (const d of dicho) {
      const otro = completo(d.valor);
      if (
        d.firme &&
        d.entidad === e &&
        d.campo === "inmueble.codigo_catastral" &&
        vale &&
        otro &&
        otro !== vale &&
        !deFoto(d.documento, otro)
      )
        advierte(`catastral/${e}/${otro}`, `Otro documento trae el código catastral ${d.valor}.`, {
          entidad: e,
          campo: d.campo,
          documento: d.documento,
        });
    }
  }
  for (const { entidad, campo } of ctx.leidos.values())
    if (YA_PASARON.has(campo) && (seguro(entidad, campo)[0] ?? "") > ctx.hoy)
      advierte(
        `futura/${entidad}/${campo}`,
        `${ctx.catalogo.campos[campo]?.nombre} (${nombrar(ctx, entidad)}): ${v(entidad, campo)} aún no ha llegado.`,
        { entidad, campo },
      );

  const intervienen = new Set(ctx.actos.length ? ctx.cada("persona") : personas);
  // A un apoderado la minuta lo nombra aunque no comparezca.
  for (const e of personas)
    if (!intervienen.has(e) && !usados.has(e) && ctx.tiposDe(e).has("identidad"))
      advierte(
        `sin-papel/${e}`,
        `${nombrar(ctx, e)} tiene documento de identidad y no interviene en la minuta.`,
        {
          entidad: e,
        },
      );
  // Con la matrícula mal leída, un comprobante parece de otro inmueble y no saldría en la minuta.
  const inmuebles = new Set(ctx.cada("inmueble"));
  if (inmuebles.size)
    for (const e of de("inmueble")) {
      const tipo = DE_INMUEBLE.find((t) => ctx.tiposDe(e).has(t));
      if (tipo && !inmuebles.has(e) && !usados.has(e))
        advierte(
          `sin-papel/${e}`,
          `${ctx.catalogo.documentos[tipo]?.nombre}: es de ${nombrar(ctx, e)}, que no interviene en la minuta. Compara la matrícula.`,
          { entidad: e },
        );
    }
  return salida;
}
