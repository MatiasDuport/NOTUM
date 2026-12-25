// Lo que ven las condiciones y las cláusulas (Liquid). Anota cada dato que se lee: así se sabe cuáles usa la
// minuta y cuáles faltan, y un dato desconocido nunca se toma por un "no".
import { Drop, Liquid } from "liquidjs";
import type { Caso, Hecho } from "#shared/caso.ts";
import type { Entorno } from "#shared/minuta.ts";
import type { Acto, Catalogo } from "./catalogo.ts";
import { enLetrasYCifras, registrarFiltros } from "./filtros.ts";
import { unirHechos } from "./unirHechos.ts";
import type { TipoCampo } from "./valores.ts";

const liquid = new Liquid({ strictVariables: true, strictFilters: true, cache: 1000 });

/** Donde falta un dato. Todo lo que se le pida también falta. */
export class Hueco extends Drop {
  readonly texto: string;
  readonly #campos: Catalogo["campos"];
  constructor(nombre: string, campos: Catalogo["campos"]) {
    super();
    this.texto = `[PENDIENTE: ${nombre}]`;
    this.#campos = campos;
  }
  /** Lo que sería una lista también lo es aquí: recorrerla muestra el hueco una vez. */
  override liquidMethodMissing(clave: string | number) {
    const lista = Object.entries(this.#campos).some(([id, c]) => c.multiple && id.endsWith(`.${clave}`));
    return lista ? [this] : this;
  }
  override valueOf() {
    return this.texto;
  }
}
registrarFiltros(liquid, (v) => v instanceof Hueco);

const llave = (entidad: string, campo: string) => `${entidad}\n${campo}`;
export const claseDeEntidad = (entidad: string): string => entidad.split(":", 1)[0] as string;
export const sePuedeUsar = (h: Hecho): boolean => h.respaldo !== null && !h.enConflicto;
const APUNTAN: TipoCampo[] = ["persona", "inmueble", "titulo"];
// Se imprimen tal cual, también con sus números: un nombre propio y lo que redacta una persona o un banco.
const TAL_CUAL: TipoCampo[] = ["nombre", "literal"];
const NOMBRES = [
  "persona.telefono",
  "persona.correo",
  "negocio.ph_nombre",
  "negocio.sociedad_nombre",
  "negocio.urbanizacion_nombre",
];

export type Dato = { entidad: string; campo: string };

class EntidadLiquid extends Drop {
  readonly id: string;
  readonly #ctx: Contexto;
  readonly #soloConocido: boolean;
  constructor(id: string, ctx: Contexto, soloConocido = false) {
    super();
    this.id = id;
    this.#ctx = ctx;
    this.#soloConocido = soloConocido;
  }
  override liquidMethodMissing(clave: string | number): unknown {
    const k = String(clave);
    // `conocido`: nada si ningún documento habla de ese dato; si uno lo trae con dudas, sí se pregunta.
    if (k === "conocido") return new EntidadLiquid(this.id, this.#ctx, true);
    // Los actos de la escritura en que interviene.
    if (k === "actos") return this.#ctx.actosDe(this.id);
    if (k === "firma") return this.#ctx.firma(this.id);
    if (k === "calidades") return this.#ctx.calidades(this.id);
    if (k === "representa") return this.#ctx.representa(this.id);
    if (k === "por_padres") return this.#ctx.porPadres(this.id);
    if (k === "documentos") return [...this.#ctx.tiposDe(this.id)];
    const campo = `${claseDeEntidad(this.id)}.${k}`;
    return this.#soloConocido ? this.#ctx.conocido(this.id, campo) : this.#ctx.leer(this.id, campo);
  }
  override valueOf() {
    return this.id;
  }
}

class PapelesLiquid extends Drop {
  readonly #ctx: Contexto;
  readonly #acto: string;
  constructor(ctx: Contexto, acto: string) {
    super();
    this.#ctx = ctx;
    this.#acto = acto;
  }
  override liquidMethodMissing(clave: string | number): unknown {
    const papel = String(clave);
    const def = this.#ctx.catalogo.actos[this.#acto]?.papeles[papel];
    if (!def) throw new Error(`${this.#acto} no tiene el papel ${papel}`);
    const quienes = this.#ctx.papel(this.#acto, papel).map((e) => this.#ctx.entidad(e));
    return quienes.length || def.si ? quienes : [new Hueco(def.etiqueta, this.#ctx.catalogo.campos)];
  }
}

/** Se resuelve al pedirlo: una condición que no lo usa no debe quedar en duda por el valor de un acto. */
class EscrituraLiquid extends Drop {
  readonly #partes: Record<string, () => unknown>;
  constructor(partes: Record<string, () => unknown>) {
    super();
    this.#partes = partes;
  }
  override liquidMethodMissing(clave: string | number): unknown {
    return this.#partes[clave]?.();
  }
}

export type Alcance = { acto?: string; entidad?: string; aportado?: boolean };

export class Contexto {
  readonly catalogo: Catalogo;
  readonly notaria: Entorno;
  readonly hoy: string;
  readonly hechos: Hecho[];
  /** Los actos de la solicitud que existen, en el orden en que van en la escritura. */
  readonly actos: [id: string, acto: Acto][];
  /** Datos leídos por las condiciones y cláusulas, y los que además faltan o están en duda. */
  readonly leidos = new Map<string, Dato>();
  readonly faltan = new Map<string, Dato>();
  /** El tipo de cada documento, ya con sus correcciones. */
  readonly tipos: Map<string, string>;
  readonly #porLlave: Map<string, Hecho>;
  readonly #entidades = new Map<string, EntidadLiquid>();
  readonly #documentos = new Map<string, Set<string>>();
  readonly #caso: Caso;
  readonly #papeles = new Map<string, string[]>();
  readonly #intactos = new Set<string>();
  #huecos = 0;

  constructor(caso: Caso, catalogo: Catalogo, notaria: Entorno) {
    this.#caso = caso;
    this.catalogo = catalogo;
    this.notaria = notaria;
    // en-CA escribe la fecha como AAAA-MM-DD.
    this.hoy = notaria.hoy ?? new Date().toLocaleDateString("en-CA", { timeZone: "America/Bogota" });
    this.hechos = unirHechos(caso, catalogo);
    this.#porLlave = new Map(this.hechos.map((h) => [llave(h.entidad, h.campo), h]));
    this.tipos = new Map(
      this.hechos
        .filter((h) => h.campo === "documento.tipo")
        .map((h) => [h.documentos[0] ?? "", h.valores[0] ?? ""]),
    );
    for (const h of this.hechos) {
      const suyos = this.#documentos.get(h.entidad) ?? new Set();
      for (const d of h.documentos) suyos.add(d);
      this.#documentos.set(h.entidad, suyos);
    }
    const ids = [...new Set(caso.actos.map((a) => a.id))];
    this.actos = ids
      .flatMap((id): [string, Acto][] => {
        const acto = catalogo.actos[id];
        return acto ? [[id, acto]] : [];
      })
      .sort((a, b) => a[1].orden - b[1].orden);
    // Antes que nada: lo que falte para saber quién es quién no debe dejar en duda otra condición.
    for (const [id, a] of this.actos) for (const p of Object.keys(a.papeles)) this.papel(id, p);
  }

  hecho(entidad: string, campo: string): Hecho | undefined {
    return this.#porLlave.get(llave(entidad, campo));
  }

  entidad(id: string): EntidadLiquid {
    const e = this.#entidades.get(id) ?? new EntidadLiquid(id, this);
    this.#entidades.set(id, e);
    return e;
  }

  documentosDe(entidad: string): Set<string> {
    return this.#documentos.get(entidad) ?? new Set();
  }

  /** Tipos de los documentos que hablan de esa entidad. */
  tiposDe(entidad: string): Set<string> {
    return new Set([...this.documentosDe(entidad)].flatMap((d) => this.tipos.get(d) ?? []));
  }

  deTipo(tipos: string[]): string[] {
    return [...this.tipos].filter(([, t]) => tipos.includes(t)).map(([id]) => id);
  }

  // --- Datos --------------------------------------------------------------------------------------

  #valor(campo: string, valores: string[]): unknown {
    const def = this.catalogo.campos[campo];
    if (!def) throw new Error(`No existe el campo ${campo}`);
    if (TAL_CUAL.includes(def.tipo) || NOMBRES.includes(campo))
      for (const linea of valores.flatMap((v) => v.replace(/\*{2,}/g, "*").split("\n"))) {
        const limpia = linea.replace(/\s+/g, " ").trim();
        if (/\d/.test(limpia)) this.#intactos.add(limpia).add(limpia.toLocaleUpperCase("es"));
      }
    const uno = (v: string) =>
      APUNTAN.includes(def.tipo)
        ? this.entidad(v)
        : def.tipo === "booleano"
          ? v === "true"
          : v.replace(/\*{2,}/g, "*");
    return def.multiple ? valores.map(uno) : valores[0] === undefined ? null : uno(valores[0]);
  }

  #falta(entidad: string, campo: string): unknown {
    const def = this.catalogo.campos[campo];
    this.#huecos++;
    this.faltan.set(llave(entidad, campo), { entidad, campo });
    const hueco = new Hueco(def?.nombre ?? campo, this.catalogo.campos);
    return def?.multiple ? [hueco] : hueco;
  }

  /** El dato que necesita una condición o una cláusula; si no se sabe, queda anotado que falta. */
  leer(entidad: string, campo: string): unknown {
    const def = this.catalogo.campos[campo];
    if (!def) throw new Error(`No existe el campo ${campo}`);
    // Lo que sale del número se pregunta por el número.
    if (campo === "persona.tipo" && !this.hecho(entidad, campo)) return this.leer(entidad, "persona.numero");
    this.leidos.set(llave(entidad, campo), { entidad, campo });
    const h = this.hecho(entidad, campo);
    if (h && !sePuedeUsar(h)) return def.sin_preguntar ? null : this.#falta(entidad, campo);
    if (h && (h.valores.length || def.multiple)) return this.#valor(campo, h.valores);
    if (def.si_falta === undefined || (!h && this.#calculable(entidad, campo)))
      return this.#falta(entidad, campo);
    return this.#valor(campo, def.si_falta === null ? [] : [def.si_falta]);
  }

  /** Como `leer`, pero aquí "no consta" tampoco sirve. */
  exigir(entidad: string, campo: string): unknown {
    return this.leer(entidad, campo) ?? this.#falta(entidad, campo);
  }

  /** Un certificado que no permitió calcularlo deja la duda: ni vale como "no hay" ni lo suple otra fuente. */
  #calculable(entidad: string, campo: string): boolean {
    return [...this.tiposDe(entidad)].some((t) => this.catalogo.documentos[t]?.calcula.includes(campo));
  }

  conocido(entidad: string, campo: string): unknown {
    if (!this.catalogo.campos[campo]) throw new Error(`No existe el campo ${campo}`);
    const h = this.hecho(entidad, campo);
    if (h) this.leidos.set(llave(entidad, campo), { entidad, campo });
    if (!h) return null;
    return sePuedeUsar(h) ? this.#valor(campo, h.valores) : this.#falta(entidad, campo);
  }

  // --- Papeles ------------------------------------------------------------------------------------

  /** Quiénes ocupan un papel: los que puso una persona o, si no, los del primer origen que aplique. */
  papel(acto: string, papel: string): string[] {
    const k = llave(acto, papel);
    const ya = this.#papeles.get(k);
    if (ya) return ya;
    this.#papeles.set(k, []); // corta un origen que se refiera a sí mismo
    const def = this.catalogo.actos[acto]?.papeles[papel];
    const fijado = def?.si ? undefined : this.fijado(acto, papel);
    let quienes = fijado ?? [];
    if (def?.si) quienes = this.#condicionado(acto, def);
    else if (!fijado)
      for (const o of def?.origen ?? []) {
        const r = this.origen(acto, o, true, def?.tipo);
        if (!r) continue;
        quienes = r;
        break;
      }
    this.#papeles.set(k, quienes);
    return quienes;
  }

  /** Se pregunta a quién señala cada persona que cumple la condición; quien ya ocupa el papel base no se repite. */
  #condicionado(acto: string, def: Acto["papeles"][string]): string[] {
    const [base = "", campo = ""] = (def.origen[0] ?? "").split(".");
    const suyos = this.papel(acto, base);
    const señalados = suyos.flatMap((entidad) => {
      if (!this.cumple(def.si, { acto, entidad })) return [];
      const e = this.leer(entidad, `${claseDeEntidad(entidad)}.${campo}`);
      return e instanceof EntidadLiquid && !suyos.includes(e.id) ? [e.id] : [];
    });
    return [...new Set(señalados)];
  }

  fijado(acto: string, papel: string): string[] | undefined {
    return this.#caso.actos.find((a) => a.id === acto)?.papeles?.[papel];
  }

  /** null = ese origen no aplica. `usar`: lo que falte para resolverlo se pregunta. `tipo`: el del papel. */
  origen(acto: string, ruta: string, usar: boolean, tipo = "inmueble"): string[] | null {
    const [primero = "", ...resto] = ruta.split(".");
    if (primero === "negocio") return this.#seguir(["negocio"], resto, usar);
    if (this.catalogo.documentos[primero]) {
      const ids = new Set(this.deTipo([primero]));
      const suyas = [...this.#documentos].flatMap(([e, docs]) =>
        claseDeEntidad(e) === tipo && !docs.isDisjointFrom(ids) ? [e] : [],
      );
      // Entre varias cédulas, el documento no dice quién es quién: se pregunta.
      return suyas.length === 1 || (suyas.length && tipo === "inmueble") ? suyas.sort() : null;
    }
    if (primero in (this.catalogo.actos[acto]?.papeles ?? {})) {
      const base = this.papel(acto, primero);
      return base.length ? this.#seguir(base, resto, usar) : null;
    }
    const [papel, ...campos] = resto;
    if (!papel || !this.actos.some(([id]) => id === primero)) return null;
    return this.#seguir(this.papel(primero, papel), campos, usar) ?? [];
  }

  #seguir(entidades: string[], campos: string[], usar: boolean): string[] | null {
    let actuales = entidades;
    for (const c of campos) {
      const siguientes: string[] = [];
      let aplica = false;
      for (const e of actuales) {
        const campo = `${claseDeEntidad(e)}.${c}`;
        const h = this.hecho(e, campo);
        if (!h && !this.#calculable(e, campo)) continue;
        aplica = true;
        if (usar) this.leer(e, campo);
        if (h && sePuedeUsar(h)) siguientes.push(...h.valores);
      }
      if (!aplica) return null;
      actuales = [...new Set(siguientes)];
    }
    return actuales;
  }

  /** Personas que otorgan algún acto. */
  comparecientes(): string[] {
    return this.#enPapeles("persona");
  }

  #enPapeles(tipo: string): string[] {
    const todos = this.actos.flatMap(([id, a]) =>
      Object.entries(a.papeles)
        .filter(([, p]) => p.tipo === tipo)
        .flatMap(([papel]) => this.papel(id, papel)),
    );
    return [...new Set(todos)];
  }

  actosDe(entidad: string): string[] {
    return this.actos
      .filter(([id, a]) => Object.keys(a.papeles).some((p) => this.papel(id, p).includes(entidad)))
      .map(([id]) => id);
  }

  calidades(persona: string): string[] {
    const suyas = this.actos.flatMap(([id, a]) =>
      Object.entries(a.papeles)
        .filter(([papel, p]) => p.tipo === "persona" && this.papel(id, papel).includes(persona))
        .map(([, p]) => p.etiqueta),
    );
    return [...new Set(suyas)];
  }

  /** Menor de edad a quien representan sus padres, si todos sus papeles lo permiten. */
  porPadres(persona: string): boolean {
    const suyos = this.actos.flatMap(([id, a]) =>
      Object.keys(a.papeles)
        .filter((papel) => this.papel(id, papel).includes(persona))
        .map((papel) => a.menores.includes(papel)),
    );
    return (
      suyos.length > 0 &&
      suyos.every(Boolean) &&
      this.leer(persona, "persona.tipo") === "natural" &&
      this.leer(persona, "persona.mayor_edad") === false
    );
  }

  /** Quienes firman por esa persona: sus padres, su representante o su apoderado; nadie si firma ella misma. */
  firma(persona: string): EntidadLiquid[] {
    const tipo = this.leer(persona, "persona.tipo");
    if (tipo instanceof Hueco) return [];
    const campo = tipo === "juridica" ? "representante" : this.porPadres(persona) ? "padres" : "apoderado";
    return [this.leer(persona, `persona.${campo}`)].flat().filter((f) => f instanceof EntidadLiquid);
  }

  /** Las partes por las que firma. */
  representa(persona: string): EntidadLiquid[] {
    return this.comparecientes()
      .map((p) => this.entidad(p))
      .filter((p) => this.firma(p.id).some((f) => f.id === persona));
  }

  /** Para quiénes se repite un requisito o una cláusula. */
  cada(cual: string, acto?: string): string[] {
    if (acto && this.catalogo.actos[acto]?.papeles[cual]) return this.papel(acto, cual);
    if (cual === "compareciente") return this.comparecientes();
    if (cual === "firmante" || cual === "persona") {
      const firmantes = this.comparecientes().flatMap((p) => {
        const f = this.firma(p);
        return f.length ? f.map((e) => e.id) : [p];
      });
      return [...new Set(cual === "persona" ? [...this.comparecientes(), ...firmantes] : firmantes)];
    }
    return this.#enPapeles(cual);
  }

  // --- Condiciones y cláusulas --------------------------------------------------------------------

  #variables({ acto, entidad, aportado }: Alcance): Record<string, unknown> {
    const deActo = ([id, a]: [string, Acto]) => ({
      id,
      nombre: a.nombre,
      codigo: a.codigo ?? null,
      // Hay actos sobre un inmueble que se inscriben y no tienen código propio en la tabla.
      registra: Boolean(a.codigo) || Object.values(a.papeles).some((p) => p.tipo === "inmueble"),
      valor: a.valor ? this.valorDelActo(id, a.valor, a.sin_cuantia) : null,
      papeles: Object.entries(a.papeles)
        .filter(([, p]) => p.tipo === "persona")
        .map(([papel, p]) => ({
          etiqueta: p.etiqueta,
          personas: this.papel(id, papel).map((e) => this.entidad(e)),
        })),
    });
    return {
      actos: this.actos.map(([id]) => id),
      documentos: [...new Set(this.tipos.values())],
      negocio: this.entidad("negocio"),
      notaria: this.notaria,
      hoy: this.hoy,
      anio: this.hoy.slice(0, 4),
      aportado: aportado ?? false,
      ...(acto
        ? { papeles: new PapelesLiquid(this, acto) }
        : {
            escritura: new EscrituraLiquid({
              actos: () => this.actos.map(deActo),
              firmantes: () => this.cada("firmante").map((p) => this.entidad(p)),
            }),
          }),
      ...(entidad ? { [claseDeEntidad(entidad)]: this.entidad(entidad) } : {}),
    };
  }

  /** Lo que vale el acto; null = sin cuantía. */
  valorDelActo(acto: string, ruta: string, sinCuantia: string | undefined): unknown {
    const [primero = "", campo = ""] = ruta.split(".");
    if (primero === "negocio") {
      // El valor es uno solo: deja de contar si a todas las entidades del acto se les aplica la excepción.
      const suyas = Object.keys(this.catalogo.actos[acto]?.papeles ?? {})
        .flatMap((p) => this.papel(acto, p))
        .filter((e) => sinCuantia?.startsWith(`${claseDeEntidad(e)}.`));
      const exentas = suyas.filter((e) => sinCuantia && this.leer(e, sinCuantia) === true);
      return suyas.length && exentas.length === suyas.length ? null : this.leer("negocio", ruta);
    }
    const valores = this.papel(acto, primero).flatMap((e) => {
      const v = this.leer(e, `${claseDeEntidad(e)}.${campo}`);
      return v === null || (sinCuantia && this.leer(e, sinCuantia) === true) ? [] : [v];
    });
    const hueco = valores.find((v) => v instanceof Hueco);
    return hueco ?? (valores.length ? String(valores.reduce<number>((n, v) => n + Number(v), 0)) : null);
  }

  /** null = no se sabe, y lo que falta quedó anotado. */
  cumple(condiciones: string[] | undefined, alcance: Alcance): boolean | null {
    for (const c of condiciones ?? []) {
      const antes = this.#huecos;
      const r = liquid.evalValueSync(c, this.#variables(alcance));
      if (this.#huecos > antes) return null;
      if (!r) return false;
    }
    return true;
  }

  variante(id: string, alcance: Alcance): { entidad: string; cumple: boolean | null }[] {
    const v = this.catalogo.comunes.variantes[id];
    if (!v) throw new Error(`No existe la variante ${id}`);
    return this.cada(v.cada, alcance.acto).map((entidad) => ({
      entidad,
      cumple: this.cumple(v.si, { ...alcance, entidad }),
    }));
  }

  /** El texto de una cláusula, con un párrafo por bloque separado por una línea en blanco. */
  redactar(clausula: string, alcance: Alcance): string {
    const c = this.catalogo.clausulas[clausula];
    if (!c) throw new Error(`No existe la cláusula ${clausula}`);
    let crudo: string;
    try {
      crudo = liquid.parseAndRenderSync(c.texto, this.#variables(alcance));
    } catch (e) {
      throw new Error(`Cláusula ${clausula}: ${(e as Error).message}`);
    }
    const texto = crudo
      .split(/\n\s*\n/)
      .map((p) =>
        p
          .replace(/\s+/g, " ")
          .replace(/ ([,.;:)])/g, "$1")
          .replace(/([^.])\.\.(?!\.)/g, "$1.")
          .trim(),
      )
      .filter(Boolean)
      .join("\n\n");
    const escrito = enLetrasYCifras(texto, [...this.#intactos]);
    if (!texto || !c.titulo) return escrito;
    return `**${c.titulo}:** ${escrito}${/[.:]$/.test(texto) ? "" : "."}`;
  }
}
