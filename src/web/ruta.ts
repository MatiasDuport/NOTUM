import { type MouseEvent, useSyncExternalStore } from "react";

const CAMBIO = "notum:ruta";
const suscribir = (fn: () => void) => {
  addEventListener("popstate", fn);
  addEventListener(CAMBIO, fn);
  return () => {
    removeEventListener("popstate", fn);
    removeEventListener(CAMBIO, fn);
  };
};
export const useRuta = (): string => useSyncExternalStore(suscribir, () => location.pathname);

export function ir(ruta: string, reemplazar = false): void {
  history[reemplazar ? "replaceState" : "pushState"](null, "", ruta);
  scrollTo(0, 0);
  dispatchEvent(new Event(CAMBIO));
}

/** Para un enlace de verdad: se puede abrir en otra pestaña. */
export const enlace = (href: string) => ({
  href,
  onClick(e: MouseEvent) {
    if (e.ctrlKey || e.metaKey || e.shiftKey) return;
    e.preventDefault();
    ir(href);
  },
});
