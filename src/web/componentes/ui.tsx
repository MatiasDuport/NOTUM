import { type ClassValue, clsx } from "clsx";
import { type ComponentProps, type ReactNode, useEffect, useId, useRef, useState } from "react";
import { twMerge } from "tailwind-merge";
import { mensajeDe } from "../api.ts";

export const cn = (...c: ClassValue[]): string => twMerge(clsx(c));

const VARIANTES = {
  principal: "bg-accion text-sobre-accion font-semibold hover:brightness-110",
  normal: "border border-linea bg-alto hover:border-suave",
  suave: "text-accion hover:underline px-1.5",
  peligro: "border border-mal/60 text-mal hover:bg-mal/10",
};
const boton = (variante: keyof typeof VARIANTES = "normal") =>
  cn(
    "inline-flex min-h-10 items-center justify-center gap-2 rounded-md px-3.5 text-sm motion-safe:transition-colors",
    "disabled:cursor-not-allowed disabled:opacity-50",
    VARIANTES[variante],
  );

export function Boton({
  variante,
  ocupado,
  className,
  children,
  ...p
}: ComponentProps<"button"> & { variante?: keyof typeof VARIANTES; ocupado?: boolean }) {
  return (
    <button
      type="button"
      {...p}
      disabled={p.disabled || ocupado}
      aria-busy={ocupado}
      className={cn(boton(variante), className)}
    >
      {children}
    </button>
  );
}

export const CAJA =
  "min-h-10 w-full rounded-md border border-linea bg-fondo px-3 py-2 text-base placeholder:text-suave/80 sm:text-sm";

export function Campo({
  etiqueta,
  ayuda,
  className,
  ...p
}: ComponentProps<"input"> & { etiqueta: string; ayuda?: string }) {
  const id = useId();
  return (
    <div className={className}>
      <label htmlFor={id} className="mb-1 block text-sm text-suave">
        {etiqueta}
      </label>
      <input id={id} aria-describedby={ayuda ? `${id}-a` : undefined} {...p} className={CAJA} />
      {ayuda && (
        <p id={`${id}-a`} className="mt-1 text-sm text-suave">
          {ayuda}
        </p>
      )}
    </div>
  );
}

const TONOS = {
  mal: "border-mal/50 text-mal",
  pregunta: "border-pregunta/50 text-pregunta",
  listo: "border-listo/50 text-listo",
};
export function Aviso({ tono = "mal", children }: { tono?: keyof typeof TONOS; children: ReactNode }) {
  return (
    <div
      role={tono === "listo" ? "status" : "alert"}
      className={cn("rounded-md border bg-panel px-3 py-2 text-sm", TONOS[tono])}
    >
      {children}
    </div>
  );
}

/** Una ventana sobre la página. La del navegador ya encierra el foco y se cierra con Escape. */
export function Dialogo({
  titulo,
  alCerrar,
  ancho = "max-w-lg",
  children,
}: {
  titulo: string;
  alCerrar: () => void;
  ancho?: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    const d = ref.current;
    d?.showModal();
    return () => d?.close();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-labelledby={id}
      onCancel={(e) => {
        e.preventDefault();
        alCerrar();
      }}
      className={cn(
        "m-auto w-[calc(100%-2rem)] rounded-lg border border-linea bg-panel p-5 text-texto",
        ancho,
      )}
    >
      <div className="mb-4 flex items-start justify-between gap-4">
        <h2 id={id} className="text-lg font-semibold">
          {titulo}
        </h2>
        <Boton variante="suave" onClick={alCerrar} className="-my-1.5">
          Cerrar
        </Boton>
      </div>
      {children}
    </dialog>
  );
}

/** Corre algo que puede fallar y recuerda si va en curso y qué salió mal. */
export function useAccion() {
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState<string>();
  const correr = async (fn: () => Promise<unknown>): Promise<boolean> => {
    setOcupado(true);
    setError(undefined);
    try {
      await fn();
      return true;
    } catch (e) {
      setError(mensajeDe(e));
      return false;
    } finally {
      setOcupado(false);
    }
  };
  return { ocupado, error, setError, correr };
}

/** Carga algo al abrir la página y permite volver a pedirlo. */
export function useCarga<T>(pedir: () => Promise<T>) {
  const [datos, setDatos] = useState<T>();
  const [error, setError] = useState<string>();
  const ultima = useRef(pedir);
  ultima.current = pedir;
  const [cargar] = useState(() => async () => {
    try {
      setDatos(await ultima.current());
      setError(undefined);
    } catch (e) {
      setError(mensajeDe(e));
    }
  });
  useEffect(() => void cargar(), [cargar]);
  return { datos, error, cargar };
}

export function Pregunta({
  titulo,
  boton: texto,
  alConfirmar,
  alCerrar,
  children,
}: {
  titulo: string;
  boton: string;
  alConfirmar: () => Promise<unknown>;
  alCerrar: () => void;
  children: ReactNode;
}) {
  const { ocupado, error, correr } = useAccion();
  return (
    <Dialogo titulo={titulo} alCerrar={alCerrar}>
      <div className="space-y-4 text-sm">
        {children}
        {error && <Aviso>{error}</Aviso>}
        <div className="flex justify-end gap-2">
          <Boton onClick={alCerrar}>Cancelar</Boton>
          <Boton
            variante="peligro"
            ocupado={ocupado}
            onClick={async () => {
              if (await correr(alConfirmar)) alCerrar();
            }}
          >
            {texto}
          </Boton>
        </div>
      </div>
    </Dialogo>
  );
}

/** Una fila de datos con un botón que abre, debajo, cómo cambiarla. */
export function Fila({
  nombre,
  valor,
  boton: texto,
  abierta,
  alPulsar,
  children,
}: {
  nombre: string;
  valor: ReactNode;
  boton: string;
  abierta: boolean;
  alPulsar: () => void;
  children: ReactNode;
}) {
  return (
    <li className="py-2">
      <div className="flex items-start gap-3">
        <span className="w-1/3 shrink-0 text-suave">{nombre}</span>
        <div className="min-w-0 flex-1 whitespace-pre-line wrap-anywhere">{valor}</div>
        <Boton variante="suave" className="-my-2" aria-expanded={abierta} onClick={alPulsar}>
          {texto}
          <span className="sr-only"> {nombre}</span>
        </Boton>
      </div>
      {abierta && <div className="py-2">{children}</div>}
    </li>
  );
}
