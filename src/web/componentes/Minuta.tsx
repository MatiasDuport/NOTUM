import { lazy, Suspense, useState } from "react";
import { type Bloque, ordinales, type Parrafo } from "#shared/minuta.ts";
import type { Contexto } from "../solicitud.ts";
import { Aviso, Boton, cn, useAccion } from "./ui.tsx";

// El editor pesa más que el resto de la web: se baja al editar.
const EditorClausula = lazy(() => import("./EditorClausula.tsx"));

const HUECO = /(\[PENDIENTE:[^\]]*\])/;
const Texto = ({ parrafo }: { parrafo: Parrafo }) =>
  parrafo.map((t, i) => {
    const trozos = t.texto
      .split(HUECO)
      // biome-ignore lint/suspicious/noArrayIndexKey: son trozos de un texto fijo.
      .map((x, j) => (HUECO.test(x) ? <mark key={j}>{x}</mark> : x));
    // biome-ignore lint/suspicious/noArrayIndexKey: igual.
    return t.negrita ? <strong key={i}>{trozos}</strong> : <span key={i}>{trozos}</span>;
  });

/** La minuta con la letra, el interlineado y el ancho de renglón con que se imprime. */
export function Minuta({ vista, solicitud }: Contexto) {
  const [editando, setEditando] = useState<string>();
  const orden = ordinales(vista.minuta);
  if (!vista.minuta.length) return <p className="text-suave">Elige el tipo de minuta para ver el texto.</p>;
  return (
    <div className="papel mx-auto w-full max-w-[21.6cm]">
      {vista.minuta.map((b, i) => (
        <Clausula
          key={b.id}
          bloque={b}
          ordinal={orden[i] ?? null}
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
  editando,
  alEditar,
  alCerrar,
  solicitud,
}: {
  bloque: Bloque;
  ordinal: string | null;
  editando: boolean;
  alEditar: () => void;
  alCerrar: () => void;
  solicitud: Contexto["solicitud"];
}) {
  const { ocupado, error, correr } = useAccion();
  const titulo = b.id.endsWith("/titulo");
  const firma = b.id.startsWith("cierre/firma");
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
          <Texto parrafo={p} />
        </p>
      ))}
      <button
        type="button"
        onClick={alEditar}
        className={cn(
          "absolute top-0 right-0 rounded bg-papel-alto px-2.5 py-1 font-sans text-sm text-papel-accion",
          "opacity-0 focus-visible:opacity-100 group-hover:opacity-100 pointer-coarse:static pointer-coarse:mt-1 pointer-coarse:mb-3 pointer-coarse:ml-auto pointer-coarse:block pointer-coarse:min-h-10 pointer-coarse:opacity-100",
        )}
      >
        Editar
        <span className="sr-only"> {nombre}</span>
      </button>
      {b.revisar && (
        <div className="mt-2 rounded bg-panel p-3 font-sans text-sm text-texto">
          <p className="mb-2 text-pregunta">
            Editaste esta cláusula y después cambió un dato o el texto oficial. El nuevo dice:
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
            <Boton
              ocupado={ocupado}
              onClick={() => correr(() => solicitud.cambiar({ tipo: "conservar", bloque: b.id }))}
            >
              Conservar mi texto
            </Boton>
          </div>
          {error && <Aviso>{error}</Aviso>}
        </div>
      )}
    </div>
  );
}
