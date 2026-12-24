import { useCallback, useEffect, useRef, useState } from "react";
import type { Cambio, CatalogoVista, Redaccion, SolicitudVista } from "#shared/api.ts";
import { Fallo, mensajeDe, pedir } from "./api.ts";

export type Cambiar = (cambio: Cambio) => Promise<void>;

/** Una solicitud al día: consulta cada 2 s mientras lee y cada 10 s el resto. Los cambios van de uno en uno. */
export function useSolicitud(id: string) {
  const [vista, setVista] = useState<SolicitudVista>();
  const [error, setError] = useState<string>();
  const [perdida, setPerdida] = useState(false);
  const version = useRef(-1);
  const turno = useRef(0);
  const aplicado = useRef(0);
  const cambiando = useRef(0);
  const cola = useRef<Promise<unknown>>(Promise.resolve());

  const traer = useCallback(
    async (metodo: "GET" | "POST" | "DELETE", ruta = "", cuerpo?: object) => {
      const n = ++turno.current;
      const v = await pedir<SolicitudVista>(metodo, `/solicitudes/${id}${ruta}`, cuerpo);
      // Una respuesta que salió antes no pisa a una más nueva.
      if (v.version < version.current || (v.version === version.current && n < aplicado.current)) return;
      version.current = v.version;
      aplicado.current = n;
      setVista(v);
      setError(undefined);
    },
    [id],
  );
  const recargar = useCallback(
    () =>
      traer("GET").catch((e) => {
        if (e instanceof Fallo && e.estado === 404) setPerdida(true);
        setError(mensajeDe(e));
      }),
    [traer],
  );

  /** Pone un cambio en la cola y espera a que se guarde. */
  const enCola = useCallback(
    (hacer: () => Promise<void>): Promise<void> => {
      cambiando.current++;
      const suyo = cola.current.then(hacer).catch(async (e) => {
        if (e instanceof Fallo && e.codigo === "version") await recargar();
        throw e;
      });
      cola.current = suyo.catch(() => {});
      return suyo.finally(() => {
        cambiando.current--;
      });
    },
    [recargar],
  );
  const cambiar: Cambiar = useCallback(
    (cambio) => enCola(() => traer("POST", "/cambios", { version: version.current, cambio })),
    [enCola, traer],
  );
  const reintentar = useCallback(() => enCola(() => traer("POST", "/reintentar")), [enCola, traer]);
  const quitarArchivo = useCallback(
    (archivo: string) => enCola(() => traer("DELETE", `/archivos/${archivo}`)),
    [enCola, traer],
  );

  /** No cambia la solicitud: el texto vuelve a la persona, que lo revisa y lo guarda. */
  const redactar = useCallback(
    async (campo: string, nota: string) =>
      (await pedir<Redaccion>("POST", `/solicitudes/${id}/redactar`, { campo, nota })).texto,
    [id],
  );

  const leyendo = vista?.estado === "leyendo";
  useEffect(() => {
    if (perdida) return;
    void recargar();
    const consultar = () => {
      if (!document.hidden && !cambiando.current) void recargar();
    };
    const reloj = setInterval(consultar, leyendo ? 2000 : 10_000);
    document.addEventListener("visibilitychange", consultar);
    return () => {
      clearInterval(reloj);
      document.removeEventListener("visibilitychange", consultar);
    };
  }, [recargar, leyendo, perdida]);

  return { vista, error, perdida, recargar, cambiar, reintentar, quitarArchivo, redactar };
}
export type Solicitud = ReturnType<typeof useSolicitud>;

/** Lo que casi todas las piezas de la pantalla necesitan. */
export type Contexto = {
  vista: SolicitudVista;
  catalogo: CatalogoVista;
  solicitud: Solicitud;
};
