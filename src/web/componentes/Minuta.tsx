import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { type Bloque, dejaHueco, esFirma, ordinales, type Parrafo } from "#shared/minuta.ts";
import type { Contexto } from "../solicitud.ts";
import { Aviso, Boton, cn, useAccion } from "./ui.tsx";

// El editor pesa más que el resto de la web: se baja al editar.
const EditorClausula = lazy(() => import("./EditorClausula.tsx"));

const HUECO = "\\[PENDIENTE:[^\\]]*\\]";
/** Marca lo que falta y el dato que se está mirando. */
const Texto = ({ parrafo, resaltar }: { parrafo: Parrafo; resaltar: string[] }) => {
  const corte = new RegExp(
    `(${[HUECO, ...resaltar.map((x) => x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))].join("|")})`,
    "i",
  );
  return parrafo.map((t, i) => {
    const trozos = t.texto
      .split(corte)
      // Al partir así, lo que coincide queda en los impares.
      // biome-ignore lint/suspicious/noArrayIndexKey: son trozos de un texto fijo.
      .map((x, j) => (j % 2 ? <mark key={j}>{x}</mark> : x));
    // biome-ignore lint/suspicious/noArrayIndexKey: igual.
    return t.negrita ? <strong key={i}>{trozos}</strong> : <span key={i}>{trozos}</span>;
  });
};

/** La minuta con la letra, el interlineado y el ancho de renglón con que se imprime. */
export function Minuta({ vista, solicitud, resaltar }: Contexto & { resaltar: string[] }) {
  const [editando, setEditando] = useState<string>();
  const hoja = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // En el teléfono los datos van arriba: moverse a la minuta los perdería de vista.
    if (!resaltar.length || !matchMedia("(min-width: 64rem)").matches) return;
    const marcas = [...(hoja.current?.querySelectorAll("mark") ?? [])];
    marcas.find((m) => !m.textContent.startsWith("[PENDIENTE"))?.scrollIntoView({ block: "center" });
  }, [resaltar]);
  const orden = ordinales(vista.minuta);
  if (!vista.minuta.length) return <p className="text-suave">Elige el tipo de minuta para ver el texto.</p>;
  return (
    <div ref={hoja} className="hoja papel max-w-[21.6cm]">
      {vista.minuta.map((b, i) => (
        <Clausula
          key={b.id}
          bloque={b}
          ordinal={orden[i] ?? null}
          resaltar={resaltar}
          editando={editando === b.id}
          alEditar={() => setEditando(b.id)}
          alCerrar={() => setEditando((x) => (x === b.id ? undefined : x))}
          solicitud={solicitud}
        />
      ))}
    </div>
  );
}

function Clausula({
  bloque: b,
  ordinal,
  resaltar,
  editando,
  alEditar,
  alCerrar,
  solicitud,
}: {
  bloque: Bloque;
  ordinal: string | null;
  resaltar: string[];
  editando: boolean;
  alEditar: () => void;
  alCerrar: () => void;
  solicitud: Contexto["solicitud"];
}) {
  const { ocupado, error, correr } = useAccion();
  const titulo = b.id.endsWith("/titulo");
  const firma = esFirma(b.id);
  const parrafos = b.parrafos.filter((p) => p.some((t) => t.texto.trim()));
  const primeras =
    parrafos[0]
      ?.map((t) => t.texto)
      .join("")
      .split(" ")
      .slice(0, 5)
      .join(" ") ?? "";
  const nombre = ordinal ? `Cláusula ${ordinal.toLowerCase()}` : primeras;
  if (!parrafos.length && !editando) return null;

  if (editando)
    return (
      <Suspense fallback={<p className="sin-guiones">Abriendo el editor…</p>}>
        <EditorClausula
          nombre={nombre}
          parrafos={b.parrafos}
          alGuardar={(p) => solicitud.cambiar({ tipo: "editar", bloque: b.id, parrafos: p })}
          alCerrar={alCerrar}
        />
      </Suspense>
    );
  return (
    <div className={cn("group relative", b.revisar && "my-2 outline-2 outline-offset-4 outline-papel-aviso")}>
      {parrafos.map((p, i) => (
        <p
          // biome-ignore lint/suspicious/noArrayIndexKey: el orden es su identidad.
          key={i}
          className={cn(titulo && "titulo sin-guiones", firma && "sin-guiones", firma && i === 0 && "mt-12")}
        >
          {i === 0 && ordinal && <strong>{ordinal}. </strong>}
          <Texto parrafo={p} resaltar={resaltar} />
        </p>
      ))}
      <button
        type="button"
        onClick={alEditar}
        className={cn(
          "absolute top-0 right-0 rounded-full bg-tinta px-4 py-1 font-sans text-sm font-bold text-papel",
          "opacity-0 focus-visible:opacity-100 group-hover:opacity-100 pointer-coarse:static pointer-coarse:mt-1 pointer-coarse:mb-3 pointer-coarse:ml-auto pointer-coarse:block pointer-coarse:min-h-11 pointer-coarse:opacity-100",
        )}
      >
        Editar
        <span className="sr-only"> {nombre}</span>
      </button>
      {b.revisar && (
        <div className="mt-2 bg-panel p-5 font-sans text-sm text-texto">
          <p className="sin-guiones mb-2 font-bold text-pregunta">
            {dejaHueco(b)
              ? "Tu texto todavía tiene un dato pendiente. Edítalo para completarlo o usa el nuevo, que dice:"
              : "Editaste esta cláusula y después cambió un dato o el texto oficial. El nuevo dice:"}
          </p>
          <p className="sin-guiones mb-3 max-h-48 overflow-y-auto whitespace-pre-line text-left! text-suave">
            {b.base.replaceAll("**", "")}
          </p>
          <div className="flex flex-wrap gap-2">
            <Boton
              ocupado={ocupado}
              onClick={() => correr(() => solicitud.cambiar({ tipo: "usar-nuevo", bloque: b.id }))}
            >
              Usar el nuevo
            </Boton>
            {!dejaHueco(b) && (
              <Boton
                ocupado={ocupado}
                onClick={() => correr(() => solicitud.cambiar({ tipo: "conservar", bloque: b.id }))}
              >
                Conservar mi texto
              </Boton>
            )}
          </div>
          {error && <Aviso>{error}</Aviso>}
        </div>
      )}
    </div>
  );
}
