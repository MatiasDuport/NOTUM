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
      const base = cuantia(ctx, id, acto, o);
      if (!base)
        return {
          ...suya,
          valor: tarifas.fijos["sin-cuantia"],
          norma: o.norma_sin_cuantia ?? norma ?? "art. 2, lit. a",
        };
      return { ...suya, base, valor: Math.round((cobrar(tarifas.tramos[o.cobro], base) * o.al) / 100) };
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
  };
}

/** La base: el mayor entre lo que vale el acto y, si la regla lo dice, el avalúo catastral. 0 = sin cuantía. */
function cuantia(
  ctx: Contexto,
  id: string,
  acto: Acto,
  regla: Catalogo["tarifas"]["reglas"][string][number],
): number {
  const rutas = regla.base ?? (acto.valor ? [acto.valor] : []);
  const pactado = numeros(rutas.map((r) => ctx.valorDelActo(id, r, acto.sin_cuantia)));
  if (!pactado && regla.pide && !exceptuado(ctx, id, acto)) return numeros([ctx.leer("negocio", regla.pide)]);
  if (!pactado || !regla.avaluo) return pactado;
  // Lo que da cada parte se compara completo: en una permuta son dos.
  const avaluos = Object.entries(acto.papeles)
    .filter(([, p]) => p.tipo === "inmueble")
    .map(([papel]) =>
      ctx.papel(id, papel).reduce((n, i) => n + numeros([ctx.leer(i, "inmueble.predial_avaluo")]), 0),
    );
  return Math.max(pactado, ...avaluos);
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
