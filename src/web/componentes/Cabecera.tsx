import type { ReactNode } from "react";
import { enlace } from "../ruta.ts";
import { cn, MARGEN } from "./ui.tsx";

export const BARRA = `${MARGEN} flex flex-wrap items-center gap-x-8 gap-y-3 py-5`;

export const Marca = ({ className }: { className?: string }) => (
  <span className={cn("flex items-center gap-3 text-lg font-extrabold tracking-[0.04em]", className)}>
    <svg
      viewBox="0 0 26 22"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.4"
      className="w-[26px]"
      aria-hidden="true"
    >
      <path d="M1 3h24M1 11h15" />
      <path d="M1 19h6M19 11h6M10 19h15" strokeDasharray="2.4 2.4" />
    </svg>
    NOTUM
  </span>
);

/** La marca, dónde se está y la salida. `children`: la navegación, si la página tiene. */
export function Cabecera({
  de,
  alSalir,
  children,
}: {
  de: string;
  alSalir: () => void;
  children?: ReactNode;
}) {
  return (
    <header className={BARRA}>
      <a {...enlace("/")} className="flex min-h-11 items-center">
        <Marca />
      </a>
      {children}
      <div className="flex min-w-0 items-center gap-5 text-sm text-suave sm:ml-auto">
        <span className="min-w-0 truncate">{de}</span>
        <button type="button" onClick={alSalir} className="min-h-11 shrink-0 hover:text-texto">
          Salir
        </button>
      </div>
    </header>
  );
}
