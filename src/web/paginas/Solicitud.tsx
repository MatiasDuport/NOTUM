import { DropdownMenu, Tabs } from "radix-ui";
import { useEffect, useRef, useState } from "react";
import type { CatalogoVista, SolicitudVista } from "#shared/api.ts";
import { descargar, pedir } from "../api.ts";
import { Actos, TipoDeMinuta } from "../componentes/Actos.tsx";
import { Documentos } from "../componentes/Documentos.tsx";
import { Minuta } from "../componentes/Minuta.tsx";
import { Preguntas } from "../componentes/Preguntas.tsx";
import { Tarifa } from "../componentes/Tarifa.tsx";
import { TodosLosDatos } from "../componentes/TodosLosDatos.tsx";
import { Aviso, Boton, Pregunta, useAccion, useCarga } from "../componentes/ui.tsx";
import { enlace, ir } from "../ruta.ts";
import { type Solicitud as Hook, useSolicitud } from "../solicitud.ts";

const useCatalogo = () => useCarga(() => pedir<CatalogoVista>("GET", "/catalogo"));

export function Nueva() {
  const { datos: catalogo, error } = useCatalogo();
  const { error: noCreada, correr } = useAccion();
  return (
    <div className="mx-auto max-w-xl space-y-4 pt-[8vh]">
      <h1 className="text-2xl font-semibold">Nueva solicitud</h1>
      <p className="text-suave">
        Elige qué minuta vas a hacer. Después marcas los actos que lleva y cargas los documentos.
      </p>
      {catalogo && (
        <TipoDeMinuta
          catalogo={catalogo}
          alElegir={(actos) =>
            void correr(async () => {
              const { id } = await pedir<{ id: string }>("POST", "/solicitudes", { actos });
              ir(`/solicitudes/${id}`, true);
            })
          }
        />
      )}
      {(error ?? noCreada) && <Aviso>{error ?? noCreada}</Aviso>}
    </div>
  );
}

/** En qué va, en palabras. */
function progreso(v: SolicitudVista): string {
  const total = v.archivos.length;
  const leidos = v.archivos.filter((a) => a.estado === "leido" || a.estado === "fallo").length;
  if (v.estado === "leyendo")
    return leidos < total ? `Leyendo: ${leidos} de ${total} archivos` : "Comprobando lo leído";
  const n = v.pendientes.length;
  const revisar = v.minuta.filter((b) => b.revisar).length;
  if (!total && v.estado === "borrador") return "Carga los documentos para empezar";
  if (n) return n === 1 ? "Falta 1 respuesta" : `Faltan ${n} respuestas`;
  if (revisar) return revisar === 1 ? "Hay 1 cláusula por revisar" : `Hay ${revisar} cláusulas por revisar`;
  return "Lista para descargar";
}

export function Solicitud({ id }: { id: string }) {
  const { datos: catalogo, error: sinCatalogo } = useCatalogo();
  const solicitud = useSolicitud(id);
  const { vista, error, perdida } = solicitud;
  if (perdida)
    return (
      <div className="space-y-3">
        <Aviso>Esta solicitud ya no existe.</Aviso>
        <a {...enlace("/")} className="text-accion hover:underline">
          Ver las solicitudes
        </a>
      </div>
    );
  if (!vista || !catalogo) {
    const falla = error ?? sinCatalogo;
    return falla ? <Aviso>{falla}</Aviso> : <p className="text-suave">Abriendo la solicitud…</p>;
  }
  const ctx = { vista, catalogo, solicitud };
  return (
    <div className="mx-auto max-w-[96rem] space-y-6">
      <Encabezado vista={vista} solicitud={solicitud} />
      <div className="grid grid-cols-[minmax(0,1fr)] gap-8 lg:grid-cols-[20rem_minmax(0,1fr)]">
        <div className="space-y-8">
          <Actos {...ctx} />
          <Documentos {...ctx} />
        </div>
        <Trabajo ctx={ctx} />
      </div>
    </div>
  );
}

function Encabezado({ vista, solicitud }: { vista: SolicitudVista; solicitud: Hook }) {
  const { ocupado, error, correr } = useAccion();
  const [borrar, setBorrar] = useState(false);
  const lista = vista.estado === "lista";
  const bajar = (formato: "docx" | "pdf", borrador: boolean) =>
    correr(async () => {
      await descargar(
        `/solicitudes/${vista.id}/minuta.${formato}${borrador ? "?borrador=1" : ""}`,
        `${borrador ? "Borrador" : "Minuta"}.${formato}`,
      );
    });
  const opcion =
    "flex min-h-10 cursor-pointer items-center rounded px-3 text-sm outline-none data-[highlighted]:bg-linea";
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-start gap-x-6 gap-y-3">
        <div className="min-w-0 flex-1 basis-72">
          <h1 className="text-xl font-semibold break-words">{vista.titulo || "Nueva solicitud"}</h1>
          <p role="status" className={lista ? "text-listo" : "text-suave"}>
            <a href="#trabajo" className="lg:pointer-events-none">
              {progreso(vista)}
            </a>
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {lista && (
            <>
              <Boton variante="principal" ocupado={ocupado} onClick={() => bajar("docx", false)}>
                Descargar Word
              </Boton>
              <Boton ocupado={ocupado} onClick={() => bajar("pdf", false)}>
                Descargar PDF
              </Boton>
            </>
          )}
          <DropdownMenu.Root>
            <DropdownMenu.Trigger asChild>
              <Boton ocupado={ocupado}>Más opciones</Boton>
            </DropdownMenu.Trigger>
            <DropdownMenu.Portal>
              <DropdownMenu.Content
                align="end"
                sideOffset={4}
                className="z-10 min-w-56 rounded-lg border border-linea bg-alto p-1"
              >
                {!lista && vista.minuta.length > 0 && (
                  <>
                    <DropdownMenu.Item className={opcion} onSelect={() => bajar("docx", true)}>
                      Descargar borrador en Word
                    </DropdownMenu.Item>
                    <DropdownMenu.Item className={opcion} onSelect={() => bajar("pdf", true)}>
                      Descargar borrador en PDF
                    </DropdownMenu.Item>
                  </>
                )}
                <DropdownMenu.Item className={`${opcion} text-mal`} onSelect={() => setBorrar(true)}>
                  Borrar la solicitud
                </DropdownMenu.Item>
              </DropdownMenu.Content>
            </DropdownMenu.Portal>
          </DropdownMenu.Root>
        </div>
      </div>
      {vista.aviso && (
        <Aviso tono="pregunta">
          {vista.aviso}{" "}
          <Boton variante="suave" ocupado={ocupado} onClick={() => correr(solicitud.reintentar)}>
            Reintentar
          </Boton>
        </Aviso>
      )}
      {(error ?? solicitud.error) && <Aviso>{error ?? solicitud.error}</Aviso>}
      {borrar && (
        <Pregunta
          titulo="Borrar la solicitud"
          boton="Borrar la solicitud"
          alCerrar={() => setBorrar(false)}
          alConfirmar={async () => {
            await pedir("DELETE", `/solicitudes/${vista.id}`);
            ir("/", true);
          }}
        >
          <p>Se borran sus documentos, sus datos y su minuta. No se puede deshacer.</p>
        </Pregunta>
      )}
    </div>
  );
}

type Pestana = "preguntas" | "minuta" | "datos" | "tarifa";
function Trabajo({ ctx }: { ctx: Parameters<typeof Actos>[0] }) {
  const { vista } = ctx;
  const n = vista.pendientes.length;
  const empezo = vista.archivos.length > 0 || vista.entidades.length > 0;
  const quieta = vista.estado !== "leyendo";
  // Con preguntas se abren solas; sin ellas, la minuta.
  const toca: Pestana = n > 0 && empezo ? "preguntas" : "minuta";
  const [elegida, setElegida] = useState<Pestana>(toca);
  const previa = useRef(toca);
  useEffect(() => {
    if (!quieta || previa.current === toca) return;
    previa.current = toca;
    // A quien está mirando los datos o la tarifa no se le cambia la pantalla.
    setElegida((e) => (e === "datos" || e === "tarifa" ? e : toca));
  }, [toca, quieta]);
  const activa = elegida === "preguntas" && !n ? "minuta" : elegida;

  const pestana =
    "min-h-10 border-b-2 border-transparent px-1 text-sm text-suave data-[state=active]:border-accion data-[state=active]:text-texto disabled:opacity-60";
  return (
    <Tabs.Root
      id="trabajo"
      value={activa}
      onValueChange={(v) => setElegida(v as Pestana)}
      className="min-w-0 scroll-mt-4 space-y-5"
    >
      <Tabs.List aria-label="Qué ver" className="flex gap-3 border-b sm:gap-6 border-linea">
        <Tabs.Trigger value="preguntas" disabled={!n} className={pestana}>
          {n ? `Preguntas (${n})` : "Sin preguntas"}
        </Tabs.Trigger>
        <Tabs.Trigger value="minuta" className={pestana}>
          Minuta
        </Tabs.Trigger>
        <Tabs.Trigger value="datos" className={pestana}>
          Todos los datos
        </Tabs.Trigger>
        <Tabs.Trigger value="tarifa" className={pestana}>
          Tarifa
        </Tabs.Trigger>
      </Tabs.List>
      <Tabs.Content value="preguntas" tabIndex={-1}>
        {!quieta && (
          <p className="mb-4 text-sm text-suave">
            NOTUM sigue leyendo: algunas de estas preguntas pueden resolverse solas.
          </p>
        )}
        <Preguntas ctx={ctx} verDatos={() => setElegida("datos")} />
      </Tabs.Content>
      <Tabs.Content value="minuta" tabIndex={-1}>
        <Minuta {...ctx} />
      </Tabs.Content>
      <Tabs.Content value="datos" tabIndex={-1}>
        <TodosLosDatos {...ctx} />
      </Tabs.Content>
      <Tabs.Content value="tarifa" tabIndex={-1}>
        <Tarifa {...ctx} />
      </Tabs.Content>
    </Tabs.Root>
  );
}
