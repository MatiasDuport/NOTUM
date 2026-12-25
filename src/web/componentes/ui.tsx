import { type ClassValue, clsx } from "clsx";
import { type ComponentProps, type ReactNode, useEffect, useId, useRef, useState } from "react";
import { twMerge } from "tailwind-merge";
import { mensajeDe } from "../api.ts";

export const cn = (...c: ClassValue[]): string => twMerge(clsx(c));

const VARIANTES = {
  principal: "blanco min-h-13 px-7",
  normal: "chip min-h-12 px-5",
  suave: "px-1.5 text-accion underline decoration-1 underline-offset-4 hover:text-texto",
  peligro: "min-h-13 bg-mal px-7 font-bold text-[#2b0f0a] hover:brightness-110",
};
export type Variante = keyof typeof VARIANTES;
/** También para lo que se ve como un botón sin serlo: un enlace o el rótulo de un archivo. */
export const boton = (variante: Variante = "normal") =>
  cn(
    "inline-flex min-h-11 items-center justify-center gap-2 rounded-2xl text-base",
    "disabled:cursor-not-allowed disabled:opacity-50",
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

export const CAJA = "campo min-h-13 w-full rounded-[14px] px-4 py-2 text-base";

export function Campo({
  etiqueta,
  ayuda,
  className,
  ...p
}: ComponentProps<"input"> & { etiqueta: string; ayuda?: string }) {
  const id = useId();
  return (
    <div className={className}>
      <label htmlFor={id} className="mb-1.5 block text-sm text-suave">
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
      className={cn(
        "rounded-2xl border-2 border-current bg-panel px-4 py-3 text-sm font-semibold",
        TONOS[tono],
      )}
    >
      {children}
    </div>
  );
}

const PASTILLAS = {
  gris: "bg-gris text-sobre-gris",
  azul: "bg-azul text-sobre-azul",
  ambar: "bg-ambar text-sobre-ambar",
  verde: "bg-verde text-sobre-verde",
};
export type Tono = keyof typeof PASTILLAS;
/** En qué va algo, en una palabra. */
export const Pastilla = ({ tono, children }: { tono: Tono; children: ReactNode }) => (
  <span className={cn("shrink-0 rounded-full px-3.5 py-1 text-sm font-bold", PASTILLAS[tono])}>
    {children}
  </span>
);

const RENGLONES: Record<Tono, [string, string, string]> = {
  gris: ["", "", ""],
  azul: ["bg-[#7fb8d6]", "bg-[#d3dde3]", "bg-[#d3dde3]"],
  ambar: ["bg-[#2b4557]", "bg-[#2b4557]", "bg-[#e9a13b]"],
  verde: ["bg-[#2b4557]", "bg-[#2b4557]", "bg-[#2b4557]"],
};
/** Un documento en miniatura: vacío, leyéndose, con algo pendiente o completo. */
export const Hojita = ({ tono }: { tono: Tono }) => (
  <span
    aria-hidden="true"
    className={cn(
      "flex h-14 w-11 shrink-0 flex-col gap-[5px] rounded-[7px] px-2 py-2.5",
      tono === "gris"
        ? "border-2 border-raya border-dashed"
        : "bg-papel shadow-[3px_3px_0_#b4c2cb,0_10px_18px_rgb(4_10_14/0.35)]",
    )}
  >
    {tono !== "gris" && <span className="h-1 w-3/5 rounded-full bg-[#2b4557]" />}
    {RENGLONES[tono].map((color, i) => (
      // biome-ignore lint/suspicious/noArrayIndexKey: son tres renglones fijos.
      <span key={i} className={cn("h-1 rounded-full", i === 2 && "w-3/4", color)} />
    ))}
  </span>
);

/** El renglón que se va llenando. `avance`, de 0 a 1. */
export const Renglon = ({ avance, className }: { avance: number; className?: string }) => (
  <span aria-hidden="true" className={cn("flex min-w-0 items-center", className)}>
    <span
      className="h-[5px] rounded-full bg-current motion-safe:transition-[width] duration-500"
      style={{ width: `${Math.min(1, Math.max(0, avance)) * 100}%` }}
    />
    <span className="guiones flex-1 opacity-40" />
  </span>
);

export const H1 = "text-[clamp(2.1rem,4vw,3.4rem)] leading-[1.06] font-black tracking-tight";
export const H2 = "text-2xl leading-tight font-extrabold tracking-tight";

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
      className={cn("panel m-auto w-[calc(100%-2rem)] p-6 text-texto sm:p-8", ancho)}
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
    <li className={cn("-mx-3 rounded-2xl px-3 py-2.5", abierta && "bg-alto/50")}>
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <span className="block text-suave">{nombre}</span>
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
