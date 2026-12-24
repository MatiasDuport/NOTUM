export class Fallo extends Error {
  readonly codigo: string;
  readonly estado: number;
  constructor(estado: number, codigo: string, mensaje: string) {
    super(mensaje);
    this.name = "Fallo";
    this.estado = estado;
    this.codigo = codigo;
  }
}
const SIN_RED = "No hay conexión. Lo que escribiste sigue aquí: inténtalo de nuevo.";
/** Se lanza cuando la sesión terminó: la aplicación vuelve a la entrada. */
export const SESION_TERMINADA = "notum:sesion";

function fallo(estado: number, cuerpo: unknown): Fallo {
  const { codigo = "fallo", mensaje = "Algo falló. Inténtalo de nuevo." } = (cuerpo ?? {}) as Partial<
    Record<"codigo" | "mensaje", string>
  >;
  if (codigo === "sesion" || codigo === "suspendida")
    dispatchEvent(new CustomEvent(SESION_TERMINADA, { detail: mensaje }));
  return new Fallo(estado, codigo, mensaje);
}

async function enviar(metodo: string, ruta: string, cuerpo?: object): Promise<Response> {
  const r = await fetch(`/api${ruta}`, {
    method: metodo,
    ...(cuerpo ? { body: JSON.stringify(cuerpo), headers: { "content-type": "application/json" } } : {}),
  }).catch(() => {
    throw new Fallo(0, "red", SIN_RED);
  });
  if (!r.ok) throw fallo(r.status, await r.json().catch(() => null));
  return r;
}

export async function pedir<T = void>(
  metodo: "GET" | "POST" | "PUT" | "DELETE",
  ruta: string,
  cuerpo?: object,
): Promise<T> {
  const r = await enviar(metodo, ruta, cuerpo);
  return (r.status === 204 ? undefined : await r.json()) as T;
}

export async function descargar(ruta: string, nombre: string): Promise<void> {
  const url = URL.createObjectURL(await (await enviar("GET", ruta)).blob());
  const a = Object.assign(document.createElement("a"), { href: url, download: nombre });
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/** Sube archivos y dice cuánto va, de 0 a 1. Si se corta la señal, lo reintenta solo. */
export async function subir<T>(ruta: string, archivos: File[], avance?: (parte: number) => void): Promise<T> {
  const una = () =>
    new Promise<T>((bien, mal) => {
      const datos = new FormData();
      for (const a of archivos) datos.append("archivos", a, a.name);
      const x = new XMLHttpRequest();
      x.open("POST", `/api${ruta}`);
      x.responseType = "json";
      x.upload.onprogress = (e) => avance?.(e.loaded / e.total);
      x.onload = () => (x.status < 300 ? bien(x.response as T) : mal(fallo(x.status, x.response)));
      x.onerror = () => mal(new Fallo(0, "red", "Se cortó la conexión al subirlo."));
      x.send(datos);
    });
  for (const espera of [1000, 3000, 9000]) {
    try {
      return await una();
    } catch (e) {
      if (!(e instanceof Fallo) || e.estado !== 0) throw e;
      await new Promise((r) => setTimeout(r, espera));
    }
  }
  return una();
}

export const mensajeDe = (e: unknown): string =>
  e instanceof Fallo ? e.message : "Algo falló. Inténtalo de nuevo.";
