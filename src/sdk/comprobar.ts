import { type Dato, type Documento, type Entidad, ILEGIBLE } from "#shared/caso.ts";
import { type Catalogo, type Efecto, efectoDe } from "./catalogo.ts";
import { clave, juntar, normalizar, partir, type TipoCampo } from "./valores.ts";

/** Una lista se compara elemento por elemento; un valor simple, según su tipo. */
export const claveDe = (def: { tipo: TipoCampo; multiple: boolean }, valor: string): string =>
  def.multiple ? juntar(partir(valor).map((v) => clave(def.tipo, v))) : clave(def.tipo, valor);

/** Lecturas agrupadas por valor, de la más a la menos repetida. No cuenta las ilegibles. */
export function recuento(
  def: { tipo: TipoCampo; multiple: boolean },
  lecturas: (string | null)[],
): { valor: string | null; veces: number }[] {
  const grupos = new Map<string | null, { valor: string | null; veces: number }>();
  for (const valor of lecturas) {
    if (valor === ILEGIBLE) continue;
    const k = valor === null ? null : claveDe(def, valor);
    const g = grupos.get(k);
    if (g) g.veces++;
    else grupos.set(k, { valor, veces: 1 });
  }
  return [...grupos.values()].sort((a, b) => b.veces - a.veces);
}

/** Descarta las lecturas que no cuadran, elige la más repetida y agrega lo que calcula el código. */
export function comprobar(documento: Documento, catalogo: Catalogo): Documento {
  const entidades = documento.entidades.map((e) => ({
    ...e,
    datos: e.datos.filter((d) => !d.calculo).map((d) => comprobarDato(d, catalogo)),
  }));
  if (catalogo.documentos[documento.tipo]?.calcula.length) agregarEstado(entidades, catalogo);
  return { ...documento, entidades };
}

function comprobarDato(dato: Dato, catalogo: Catalogo): Dato {
  const def = catalogo.campos[dato.campo];
  if (!def) return dato;
  const limpiar = (v: string | null) => {
    // "VALOR ACTO: $0" es un acto sin cuantía; en las listas, no decirlo es lo mismo que ninguno.
    if (dato.campo === "anotacion.valor" && v !== null && /^\$?\s*0+([.,]0+)?$/.test(v.trim())) return null;
    // El código catastral no es una matrícula mal leída: el documento no la trae donde se buscó.
    if (def.tipo === "matricula" && /^\d{15,}$/.test((v ?? "").replace(/[\s.-]/g, ""))) return null;
    if (def.multiple && v === null && dato.campo.startsWith("anotacion.")) return "";
    return normalizar(def.tipo, def.multiple, v);
  };
  if (!dato.lecturas) return { ...dato, valor: limpiar(dato.valor) };
  const lecturas = dato.lecturas.map(limpiar);
  const primera = recuento(def, lecturas)[0];
  return { ...dato, lecturas, valor: primera ? primera.valor : ILEGIBLE };
}

type Anotacion = {
  numero: number;
  efecto: Efecto;
  nombre: string;
  titulo: string | null;
  valor: string | null;
  de: string[];
  a: string[];
  cancela: number[];
};

/** Las anotaciones completas y en orden, o null si algo no permite confiar en ellas. */
function leerAnotaciones(entidades: Entidad[], total: string | null, catalogo: Catalogo): Anotacion[] | null {
  const lista: Anotacion[] = [];
  for (const e of entidades) {
    if (e.clase !== "anotacion") continue;
    const v = (campo: string) => e.datos.find((d) => d.campo === `anotacion.${campo}`)?.valor ?? null;
    // El valor solo importa para la cuantía de una hipoteca, que queda en duda por sí sola.
    if (e.datos.some((d) => d.valor === ILEGIBLE && d.campo !== "anotacion.valor")) return null;
    if (new Set(e.datos.map((d) => d.campo)).size < e.datos.length) return null;
    const nombre = v("nombre");
    const efecto = efectoDe(catalogo, v("codigo") ?? "", nombre ?? "");
    if (!efecto || !nombre) return null;
    lista.push({
      numero: Number(v("numero")),
      efecto,
      nombre,
      titulo: v("titulo"),
      valor: v("valor"),
      de: partir(v("de") ?? ""),
      a: partir(v("a") ?? ""),
      cancela: partir(v("cancela") ?? "").map(Number),
    });
  }
  lista.sort((x, y) => x.numero - y.numero);
  const completas =
    lista.length > 0 && String(lista.length) === total && lista.every((a, i) => a.numero === i + 1);
  return completas ? lista : null;
}

const CARGAS = {
  embargo: "inmueble.embargo",
  "afectacion-vivienda": "inmueble.afectacion_vivienda",
  "patrimonio-familia": "inmueble.patrimonio_familia",
  usufructo: "inmueble.usufructo",
  "propiedad-horizontal": "inmueble.propiedad_horizontal",
} as const;
/** De estas cargas la minuta cita además la escritura. */
const ESCRITURAS = {
  "propiedad-horizontal": "inmueble.reglamento",
  "afectacion-vivienda": "inmueble.titulos_afectacion",
  "patrimonio-familia": "inmueble.titulos_patrimonio",
} as const;

function agregarEstado(entidades: Entidad[], catalogo: Catalogo): void {
  const [inmueble, ...otros] = entidades.filter((e) => e.clase === "inmueble");
  if (!inmueble || otros.length) return;
  const total = inmueble.datos.find((d) => d.campo === "inmueble.total_anotaciones")?.valor ?? null;
  const anotaciones = leerAnotaciones(entidades, total, catalogo);
  if (!anotaciones) return;

  const canceladas = new Set<number>();
  const enDuda = new Set<Efecto>();
  let todoEnDuda = false;
  for (const an of anotaciones) {
    const total = an.efecto === "cancela";
    if (!total && an.efecto !== "cancela-parcial") {
      if (an.cancela.length) return;
      continue;
    }
    if (total && !an.cancela.length) return;
    if (!an.cancela.length) todoEnDuda = true;
    for (const n of an.cancela) {
      const objeto = anotaciones[n - 1];
      if (!objeto || n >= an.numero || objeto.efecto.startsWith("cancela")) return;
      if (total) canceladas.add(n);
      else enDuda.add(objeto.efecto);
    }
  }

  const agregar = (e: Entidad, campo: string, valor: string | null) => {
    // Dos hipotecas de una escritura pueden diferir: se agregan ambas y quedan en conflicto.
    const ya = e.datos.some((d) => d.campo === campo && (!d.calculo || d.valor === valor));
    if (!ya) e.datos.push({ campo, valor, calculo: true });
  };
  const vigentes = (efecto: Efecto) =>
    anotaciones.filter((a) => a.efecto === efecto && !canceladas.has(a.numero));
  const seguro = (efecto: Efecto) => !todoEnDuda && !enDuda.has(efecto);
  const dominioClaro = !anotaciones.some((a) => a.efecto.startsWith("pregunta"));

  // Un usufructo que luego se vende o adjudica pudo volver al dueño.
  const usufructoMovido =
    vigentes("usufructo").length > 0 && anotaciones.filter((a) => a.efecto === "usufructo").length > 1;

  for (const [efecto, campo] of Object.entries(CARGAS) as [keyof typeof CARGAS, string][]) {
    if (!seguro(efecto) || (efecto === "usufructo" && (!dominioClaro || usufructoMovido))) continue;
    agregar(inmueble, campo, String(vigentes(efecto).length > 0));
  }
  if (seguro("limita") && seguro("pregunta-limita")) {
    const cargas = [...vigentes("limita"), ...vigentes("pregunta-limita")];
    agregar(inmueble, "inmueble.otras_cargas", juntar(cargas.map((a) => a.nombre)));
  }
  for (const [efecto, campo] of Object.entries(ESCRITURAS) as [keyof typeof ESCRITURAS, string][]) {
    const suyas = vigentes(efecto);
    if (seguro(efecto) && suyas.every((a) => a.titulo))
      agregar(inmueble, campo, juntar(suyas.map((a) => a.titulo ?? "")));
  }

  const hipotecas = vigentes("hipoteca");
  if (seguro("hipoteca") && hipotecas.every((h) => h.titulo)) {
    agregar(inmueble, "inmueble.hipotecas", juntar(hipotecas.map((h) => h.titulo ?? "")));
    for (const h of hipotecas) {
      const titulo = entidades.find((e) => e.clase === "titulo" && e.ref === h.titulo);
      if (!titulo) continue;
      if (h.a.length) agregar(titulo, "titulo.acreedor", juntar(h.a));
      if (h.de.length) agregar(titulo, "titulo.deudor", juntar(h.de));
      agregar(titulo, "titulo.cuantia", h.valor);
    }
  }

  const traspasos = anotaciones.filter((a) => a.efecto === "transfiere");
  const cadena = traspasos.every((t, i) => {
    const previo = traspasos[i - 1];
    return t.a.length > 0 && !canceladas.has(t.numero) && (!previo || juntar(previo.a) === juntar(t.de));
  });
  const ultimo = traspasos.at(-1);
  if (dominioClaro && seguro("transfiere") && cadena && ultimo?.titulo) {
    agregar(inmueble, "inmueble.propietarios", juntar(ultimo.a));
    agregar(inmueble, "inmueble.titulo_adquisicion", ultimo.titulo);
  }
}
