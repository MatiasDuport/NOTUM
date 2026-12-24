// Los derechos notariales de una escritura: catalogo/tarifas.yaml tiene los valores y las reglas.
import type { LineaTarifa, TarifaVista } from "#shared/api.ts";
import type { Caso } from "#shared/caso.ts";
import type { Entorno } from "#shared/minuta.ts";
import type { Acto, Catalogo, Tramo } from "./catalogo.ts";
import { Contexto, claseDeEntidad, Hueco } from "./contexto.ts";

export const cobrar = ({ hasta, base, por_mil }: Tramo, cuantia: number): number =>
  Math.round(base + (Math.max(0, cuantia - hasta) * por_mil) / 1000);

export function liquidar(caso: Caso, catalogo: Catalogo, notaria: Entorno): TarifaVista {
  const { tarifas } = catalogo;
  // Uno propio: lo que falta para cobrar no impide hacer la minuta.
  const ctx = new Contexto(caso, catalogo, notaria);
  const faltan = new Map<string, { entidad: string; campo: string }>();
  /** null = falta un dato, y queda anotado cuál. */
  const calcular = <T>(hacer: () => T): T | null => {
    ctx.faltan.clear();
    const r = hacer();
    for (const [k, d] of ctx.faltan) faltan.set(k, d);
    return ctx.faltan.size ? null : r;
  };

  const lineas = ctx.actos.map(([id, acto]): LineaTarifa => {
    const opciones = tarifas.reglas[acto.tarifa.regla] ?? [];
    const { norma, nota } = acto.tarifa;
    const comun = { acto: id, concepto: acto.nombre, ...(nota ? { nota } : {}) };
    const linea = calcular((): LineaTarifa | null => {
      const o = opciones.find((x) => ctx.cumple(x.si, { acto: id }) !== false);
      if (!o || ctx.faltan.size) return null;
      const suya = { ...comun, norma: norma ?? o.norma, ...(o.nota ? { nota: o.nota } : {}) };
      if (o.cobro === "exento" || o.cobro === "incluido") return { ...suya, valor: 0, cobro: o.cobro };
      if (o.cobro !== "cuantia" && o.cobro !== "herencia") return { ...suya, valor: tarifas.fijos[o.cobro] };
      const bases = cuantias(ctx, id, acto, o);
      if (!bases) return null;
      const base = bases.reduce((n, b) => n + b, 0);
      const { cobro, al } = o;
      const cada = (b: number) =>
        b ? Math.round((cobrar(tarifas.tramos[cobro], b) * al) / 100) : tarifas.fijos["sin-cuantia"];
      const dato = !base && !exceptuado(ctx, id, acto) && catalogo.campos[acto.valor ?? ""]?.nombre;
      const notas = [
        suya.nota,
        bases.length > 1 && `Son ${bases.length} y cada una se cobra completa (art. 38)`,
        dato && `Sin cuantía porque falta este dato: «${dato}». Si lo hay, agrégalo en Todos los datos`,
      ].filter(Boolean);
      return {
        ...suya,
        ...(notas.length ? { nota: notas.join(". ") } : {}),
        ...(base ? { base } : { norma: o.norma_sin_cuantia ?? norma ?? "art. 2, lit. a" }),
        valor: bases.reduce((n, b) => n + cada(b), 0),
      };
    });
    return linea ?? { ...comun, valor: null, norma: norma ?? opciones.at(-1)?.norma ?? "" };
  });
  for (const { si, ...a } of lineas.length ? tarifas.adicionales : []) {
    const aplica = calcular(() => ctx.cumple(si, {}));
    if (aplica !== false) lineas.push({ ...a, valor: aplica ? a.valor : null });
  }

  const completa = lineas.length > 0 && lineas.every((l) => l.valor !== null);
  const derechos = lineas.reduce((n, l) => n + (l.valor ?? 0), 0);
  const suma = lineas.reduce((n, l) => n + (l.base ?? 0), 0);
  const iva = Math.round((derechos * tarifas.iva.porcentaje) / 100);
  const recaudo = suma
    ? (tarifas.recaudo.tabla.find((t) => t.hasta === undefined || suma <= t.hasta)?.valor ?? 0)
    : tarifas.recaudo.sin_cuantia;
  return {
    resolucion: tarifas.resolucion,
    enlace: tarifas.enlace,
    anio: tarifas.anio,
    vencida: Number(ctx.hoy.slice(0, 4)) !== tarifas.anio,
    lineas,
    iva: completa ? iva : null,
    recaudo: completa ? recaudo : null,
    normas: { iva: tarifas.iva.norma, recaudo: tarifas.recaudo.norma },
    total: completa ? derechos + iva + recaudo : null,
    faltan: [...faltan.values()],
    aparte: tarifas.aparte,
    revisar: tarifas.revisar,
  };
}

/** Las bases que se cobran: una, salvo si se cancelan varias hipotecas. 0 = sin cuantía; null = no se sabe de qué es. */
function cuantias(
  ctx: Contexto,
  id: string,
  acto: Acto,
  { base, avaluo, pide }: Catalogo["tarifas"]["reglas"][string][number],
): number[] | null {
  const [papel = "", campo = ""] = (acto.valor ?? "").split(".");
  if (pide && claseDeEntidad(pide.replace(".", ":")) === "titulo" && acto.papeles[papel]) {
    const titulos = ctx.papel(id, papel);
    const de = (t: string): number => {
      if (acto.sin_cuantia && ctx.leer(t, acto.sin_cuantia) === true) return 0;
      return numeros([ctx.leer(t, `titulo.${campo}`)]) || numeros([ctx.exigir(t, pide)]);
    };
    return titulos.length ? titulos.map(de) : null;
  }
  const rutas = base ?? (acto.valor ? [acto.valor] : []);
  const pactado = numeros(rutas.map((r) => ctx.valorDelActo(id, r, acto.sin_cuantia)));
  if (!pactado && pide?.startsWith("negocio.") && !exceptuado(ctx, id, acto))
    return [numeros([ctx.exigir("negocio", pide)])];
  if (!pactado || !avaluo) return [pactado];
  // Vale el mayor entre lo pactado y el avalúo. Lo que da cada parte se compara completo: en una permuta son dos.
  const inmuebles = Object.entries(acto.papeles)
    .filter(([, p]) => p.tipo === "inmueble")
    .map(([p]) => ctx.papel(id, p));
  if (inmuebles.length && !inmuebles.flat().length) return null;
  const avaluos = inmuebles.map((suyos) =>
    suyos.reduce((n, i) => n + numeros([ctx.leer(i, "inmueble.predial_avaluo")]), 0),
  );
  return [Math.max(pactado, ...avaluos)];
}

/** El mayor; un dato que falta ya quedó anotado y no cuenta. */
const numeros = (valores: unknown[]): number =>
  Math.max(0, ...valores.map((v) => (v === null || v instanceof Hueco ? 0 : Number(v))));

/** El campo que deja el acto sin cuantía es cierto para todo lo que abarca. */
function exceptuado(ctx: Contexto, id: string, { sin_cuantia, papeles }: Acto): boolean {
  if (!sin_cuantia) return false;
  const suyas = Object.keys(papeles)
    .flatMap((p) => ctx.papel(id, p))
    .filter((e) => claseDeEntidad(e) === claseDeEntidad(sin_cuantia).split(".")[0]);
  return suyas.length > 0 && suyas.every((e) => ctx.leer(e, sin_cuantia) === true);
}
