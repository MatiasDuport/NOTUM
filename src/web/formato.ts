import { digitoNit } from "#sdk/valores.ts";
import type { CatalogoVista, SolicitudVista } from "#shared/api.ts";

const CLASES: Record<string, string> = {
  cc: "C.C.",
  ce: "C.E.",
  ti: "T.I.",
  rc: "Registro civil",
  pa: "Pasaporte",
  nit: "NIT",
};
const miles = (n: string) => n.replace(/\B(?=(\d{3})+$)/g, ".");
const FECHA = new Intl.DateTimeFormat("es-CO", { dateStyle: "long", timeZone: "UTC" });

function numero(v: string): string {
  const [clase = "", ...resto] = v.split("-");
  const n = resto.join("-");
  if (clase === "pa") return `Pasaporte ${n}`;
  if (clase === "nit") return `NIT ${miles(n)}-${digitoNit(n)}`;
  return CLASES[clase] ? `${CLASES[clase]} ${miles(n)}` : v;
}

/** Cómo se ve un valor en pantalla. */
export function mostrar(tipo: string, valor: string, vista: Pick<SolicitudVista, "entidades">): string {
  if (/^(persona|inmueble|titulo):/.test(valor)) return nombreDe(valor, vista);
  switch (tipo) {
    case "documento":
      return numero(valor);
    case "dinero":
      return `$ ${miles(valor)}`;
    case "fecha":
      return /^\d{4}-\d{2}-\d{2}$/.test(valor) ? FECHA.format(new Date(valor)) : valor;
    case "booleano":
      return valor === "true" ? "Sí" : "No";
    default:
      return valor;
  }
}

/** Una persona, un inmueble o un título, con su número para distinguirlo de otro. */
export function nombreDe(id: string, vista: Pick<SolicitudVista, "entidades">): string {
  const corte = id.indexOf(":");
  const [clase, n] = [id.slice(0, corte), id.slice(corte + 1)];
  const nombre = vista.entidades.find((e) => e.id === id)?.nombre;
  if (clase === "titulo") return nombre?.replace(/^el título/, "Título") ?? `Título ${n}`;
  if (clase === "inmueble") return nombre && nombre !== n ? `${nombre} (${n})` : `Matrícula ${n}`;
  if (n.startsWith("?")) return `${nombre ?? "Una persona"} (sin número)`;
  return nombre && nombre !== n.toUpperCase() ? `${nombre}, ${numero(n)}` : numero(n);
}

export const mostrarValores = (
  campo: string,
  valores: string[],
  catalogo: CatalogoVista,
  vista: SolicitudVista,
): string =>
  valores.map((v) => mostrar(catalogo.campos[campo]?.tipo ?? "texto", v, vista)).join("; ") || "No consta";

/** Cómo aparece un valor en la minuta, para resaltarlo. Lo que solo va en letras no se encuentra. */
export function rastro(valor: string): string | undefined {
  const v = valor.replace(/^(persona|inmueble|titulo):/, "");
  const cifra = /^(?:(?:cc|ce|ti|rc|nit)-)?(\d{4,})$/.exec(v)?.[1];
  const texto = cifra ? miles(cifra) : v.trim();
  return texto.length > 2 && !/^(true|false|\d{4}-\d{2}-\d{2})$/.test(texto) ? texto : undefined;
}

const RELATIVO = new Intl.RelativeTimeFormat("es-CO", { numeric: "auto" });
const CORTA = new Intl.DateTimeFormat("es-CO", { day: "numeric", month: "short", year: "numeric" });
const HORA = new Intl.DateTimeFormat("es-CO", { hour: "numeric", minute: "2-digit" });
/** "hace 5 minutos", "hoy, 3:40 p. m." o la fecha. */
export function cuando(iso: string, ahora = new Date()): string {
  const d = new Date(iso);
  const minutos = Math.round((d.getTime() - ahora.getTime()) / 60_000);
  if (minutos > -60) return RELATIVO.format(Math.min(0, minutos), "minute");
  if (d.toDateString() === ahora.toDateString()) return `hoy, ${HORA.format(d)}`;
  return CORTA.format(d);
}
