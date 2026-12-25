import { useState } from "react";
import type { DatoVista, EntidadVista, Lugar } from "#shared/api.ts";
import { mostrarValores, nombreDe, rastro } from "../formato.ts";
import type { Contexto } from "../solicitud.ts";
import { EditorDato, NuevaEntidad } from "./Dato.tsx";
import { Hoja } from "./Pagina.tsx";
import { Papeles, tituloDe } from "./Preguntas.tsx";
import { CAJA, cn, Fila } from "./ui.tsx";

const RESPALDO: Record<NonNullable<DatoVista["respaldo"]>, string> = {
  calculo: "Lo calculó NOTUM",
  cruce: "Coincide en varios documentos",
  relectura: "Confirmado al releer",
  persona: "Lo decidió una persona",
};

/** Todo lo que se sabe, de dónde salió y cómo corregirlo. */
export function TodosLosDatos({
  alMirar,
  ...ctx
}: Contexto & {
  /** Lo que hay que resaltar en la minuta al abrir un dato. */
  alMirar: (textos: string[]) => void;
}) {
  const { vista, catalogo } = ctx;
  const [hoja, setHoja] = useState<Lugar>();
  const de = (clase: string) => vista.entidades.filter((e) => e.id.startsWith(`${clase}:`));
  const negocio = vista.entidades.find((e) => e.id === "negocio") ?? { id: "negocio", nombre: "", datos: [] };
  const actos = vista.actos.filter((a) => catalogo.papeles[a.id]);
  const nombreActo = (id: string) =>
    catalogo.tipos.flatMap((t) => [t, ...t.admite]).find((a) => a.id === id)?.nombre ?? id;
  const bloque = (titulo: string, entidades: EntidadVista[], clase?: string) => (
    <section className="space-y-4">
      <h3 className="text-lg font-extrabold">{titulo}</h3>
      {entidades.map((e) => (
        <Entidad key={e.id} ctx={ctx} entidad={e} verHoja={setHoja} alMirar={alMirar} />
      ))}
      {clase && <NuevaEntidad ctx={ctx} clase={clase} />}
    </section>
  );
  return (
    <div className="space-y-8">
      {actos.length > 0 && (
        <section className="space-y-4">
          <h3 className="text-lg font-extrabold">Quién es quién</h3>
          {actos.map((a) => (
            <div key={a.id}>
              <h4 className="font-bold text-suave">{nombreActo(a.id)}</h4>
              <Papeles ctx={ctx} acto={a.id} />
            </div>
          ))}
        </section>
      )}
      {bloque("El negocio", [negocio])}
      {bloque("Personas", de("persona"), "persona")}
      {bloque("Inmuebles", de("inmueble"), "inmueble")}
      {bloque("Títulos", de("titulo"), "titulo")}
      {hoja && (
        <Hoja
          solicitud={vista.id}
          lugar={hoja}
          titulo={tituloDe(ctx, hoja)}
          alCerrar={() => setHoja(undefined)}
        />
      )}
    </div>
  );
}

function Entidad({
  ctx,
  entidad,
  verHoja,
  alMirar,
}: {
  ctx: Contexto;
  entidad: EntidadVista;
  verHoja: (l: Lugar) => void;
  alMirar: (textos: string[]) => void;
}) {
  const { vista, catalogo } = ctx;
  const [abierto, setAbierto] = useState<string>();
  const [nuevo, setNuevo] = useState("");
  const clase = entidad.id.split(":", 1)[0];
  const faltan = Object.entries(catalogo.campos).filter(
    ([id]) => id.startsWith(`${clase}.`) && !entidad.datos.some((d) => d.campo === id),
  );
  const cerrar = () => {
    setAbierto(undefined);
    setNuevo("");
    alMirar([]);
  };
  return (
    <div>
      {entidad.id !== "negocio" && (
        <h4 className="mb-1 font-bold text-foco">{nombreDe(entidad.id, vista)}</h4>
      )}
      <ul>
        {entidad.datos.map((d) => (
          <Fila
            key={d.campo}
            nombre={catalogo.campos[d.campo]?.nombre ?? d.campo}
            valor={
              <>
                {d.enConflicto
                  ? "Los documentos no coinciden"
                  : mostrarValores(d.campo, d.valores, catalogo, vista)}
                <span className="block text-sm font-normal text-suave">
                  {d.respaldo ? RESPALDO[d.respaldo] : "Sin comprobar"}
                  {d.lugar && (
                    <>
                      {". "}
                      <button
                        type="button"
                        className="text-left text-accion underline decoration-1 underline-offset-4 hover:text-texto"
                        onClick={() => d.lugar && verHoja(d.lugar)}
                      >
                        {tituloDe(ctx, d.lugar)}, página {d.lugar.pagina}
                      </button>
                    </>
                  )}
                </span>
              </>
            }
            boton="Corregir"
            abierta={abierto === d.campo}
            alPulsar={() => {
              const abre = abierto !== d.campo;
              setAbierto(abre ? d.campo : undefined);
              alMirar(abre ? d.valores.flatMap((v) => rastro(v) ?? []) : []);
            }}
          >
            <EditorDato
              ctx={ctx}
              entidad={entidad.id}
              campo={d.campo}
              opciones={d.enConflicto ? d.valores : []}
              actuales={d.enConflicto ? [] : d.valores}
              enfocar
              alGuardar={cerrar}
            />
          </Fila>
        ))}
      </ul>
      {faltan.length > 0 && (
        <div className="space-y-3 pt-2">
          <select
            aria-label={`Agregar un dato${entidad.id === "negocio" ? "" : ` de ${nombreDe(entidad.id, vista)}`}`}
            value={nuevo}
            onChange={(e) => setNuevo(e.target.value)}
            className={cn(CAJA, "max-w-sm")}
          >
            <option value="">Agregar un dato…</option>
            {faltan.map(([id, c]) => (
              <option key={id} value={id}>
                {c.nombre}
              </option>
            ))}
          </select>
          {nuevo && (
            <EditorDato key={nuevo} ctx={ctx} entidad={entidad.id} campo={nuevo} enfocar alGuardar={cerrar} />
          )}
        </div>
      )}
    </div>
  );
}
