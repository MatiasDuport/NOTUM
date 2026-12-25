import { type ClassValue, clsx } from "clsx";
import { type ComponentProps, type ReactNode, useEffect, useId, useRef, useState } from "react";
import { twMerge } from "tailwind-merge";
import { mensajeDe } from "../api.ts";

export const cn = (...c: ClassValue[]): string => twMerge(clsx(c));

const VARIANTES = {
  principal: "realce min-h-13 rounded-xl px-7 font-bold",
  normal: "relieve min-h-12 rounded-xl px-5 font-bold",
  suave:
    "px-1 font-semibold underline decoration-raya underline-offset-[5px] hover:decoration-2 hover:decoration-current",
  peligro: "min-h-13 rounded-xl bg-mal px-7 font-bold text-fondo hover:not-disabled:brightness-110",
  opcion:
    "relieve w-full min-h-15 justify-start rounded-xl px-5 py-3 text-left text-lg font-bold wrap-anywhere",
};
export type Variante = keyof typeof VARIANTES;
/** También para lo que se ve como un botón sin serlo: un enlace o el rótulo de un archivo. */
export const boton = (variante: Variante = "normal") =>
  cn(
    "inline-flex min-h-11 items-center justify-center gap-2 text-base",
    "disabled:cursor-not-allowed disabled:opacity-45",
    VARIANTES[variante],
  );

export function Boton({
  variante,
  ocupado,
  className,
  children,
  ...p
}: ComponentProps<"button"> & { variante?: Variante; ocupado?: boolean }) {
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

export const CAJA = "campo min-h-13 w-full px-4 py-2 text-base font-semibold";

export function Campo({
  etiqueta,
  ayuda,
  className,
  ...p
}: ComponentProps<"input"> & { etiqueta: string; ayuda?: string }) {
  const id = useId();
  return (
    <div className={className}>
      <label htmlFor={id} className="mb-2 block text-sm font-medium text-suave">
        {etiqueta}
      </label>
      <input
        id={id}
        aria-describedby={ayuda ? `${id}-a` : undefined}
        placeholder=" "
        {...p}
        className={CAJA}
      />
      {ayuda && (
        <p id={`${id}-a`} className="mt-1 text-sm text-suave">
          {ayuda}
        </p>
      )}
    </div>
  );
}

const TONOS = {
  mal: "text-mal",
  pregunta: "text-pregunta",
  listo: "text-listo",
};
export function Aviso({ tono = "mal", children }: { tono?: keyof typeof TONOS; children: ReactNode }) {
  return (
    <div
      role={tono === "listo" ? "status" : "alert"}
      className={cn("rounded-xl border border-current bg-panel px-5 py-4 text-sm font-semibold", TONOS[tono])}
    >
      {children}
    </div>
  );
}

/** La barra de avance. `avance`, de 0 a 1. */
export const Renglon = ({ avance, className }: { avance: number; className?: string }) => (
  <span
    aria-hidden="true"
    className={cn("hundido block h-2 overflow-hidden rounded-full border-0", className)}
  >
    <span
      className="block h-full rounded-full bg-current motion-safe:transition-[width] duration-500"
      style={{ width: `${Math.min(1, Math.max(0, avance)) * 100}%` }}
    />
  </span>
);

/** Lo que se abre y se cierra. */
export const Flecha = () => (
  <svg
    viewBox="0 0 12 12"
    className="size-4 shrink-0 motion-safe:transition-transform group-open:rotate-180"
    aria-hidden="true"
  >
    <path d="M2 4l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.8" />
  </svg>
);

/** El margen de todas las páginas. */
export const MARGEN = "mx-auto w-full max-w-[84rem] px-5 sm:px-8 lg:px-12";
export const H1 = "text-[clamp(2rem,3.6vw,3rem)] leading-[1.1] font-extrabold tracking-[-0.025em]";
export const H2 = "text-xl leading-tight font-extrabold tracking-[-0.01em]";
/** El título de una lista, dentro de su panel. */
export const TITULO = "flex flex-wrap items-center justify-between gap-x-6 gap-y-2 px-6 py-5";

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
      className={cn("ventana m-auto w-[calc(100%-2rem)] p-7 sm:p-10", ancho)}
    >
      <div className="mb-4 flex items-start justify-between gap-4">
        <h2 id={id} className={H2}>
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
    <li className={cn("border-linea border-b py-3.5", abierta && "-mx-4 rounded-xl bg-alto px-4")}>
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <span className="block text-sm text-suave">{nombre}</span>
          <div className="font-semibold whitespace-pre-line wrap-anywhere">{valor}</div>
        </div>
        <Boton variante="suave" className="-my-1" aria-expanded={abierta} onClick={alPulsar}>
          {texto}
          <span className="sr-only"> {nombre}</span>
        </Boton>
      </div>
      {abierta && <div className="py-2">{children}</div>}
    </li>
  );
}
