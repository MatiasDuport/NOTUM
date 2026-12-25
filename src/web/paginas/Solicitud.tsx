import { DropdownMenu, Tabs } from "radix-ui";
import { useEffect, useRef, useState } from "react";
import type { CatalogoVista, SolicitudVista } from "#shared/api.ts";
import { descargar, pedir } from "../api.ts";
import { Actos } from "../componentes/Actos.tsx";
import { BARRA } from "../componentes/Cabecera.tsx";
import { Documentos } from "../componentes/Documentos.tsx";
import { Minuta } from "../componentes/Minuta.tsx";
import { Preguntas } from "../componentes/Preguntas.tsx";
import { Tarifa } from "../componentes/Tarifa.tsx";
import { TodosLosDatos } from "../componentes/TodosLosDatos.tsx";
import {
  Aviso,
  Boton,
  cn,
  Flecha,
  H1,
  H2,
  MARGEN,
  Pregunta,
  Renglon,
  useAccion,
  useCarga,
} from "../componentes/ui.tsx";
import { enlace, ir } from "../ruta.ts";
import { type Contexto, useSolicitud } from "../solicitud.ts";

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

const Volver = () => (
  <a {...enlace("/")} className="flex min-h-11 items-center gap-3 text-suave hover:text-texto">
    <svg
      viewBox="0 0 10 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      className="w-2.5"
      aria-hidden="true"
    >
      <path d="M8 1L2 8l6 7" />
    </svg>
    Solicitudes
  </a>
);

export function Solicitud({ id }: { id: string }) {
  const { datos: catalogo, error: sinCatalogo } = useCarga(() => pedir<CatalogoVista>("GET", "/catalogo"));
  const solicitud = useSolicitud(id);
  const { vista, error, perdida } = solicitud;
  if (vista && catalogo && !perdida) return <Pasos ctx={{ vista, catalogo, solicitud }} />;
  const falla = perdida ? "Esta solicitud ya no existe." : (error ?? sinCatalogo);
  return (
    <>
      <header className={BARRA}>
        <Volver />
      </header>
      <main className={cn(MARGEN, "pt-8")}>
        {falla ? <Aviso>{falla}</Aviso> : <p className="text-suave">Abriendo la solicitud…</p>}
      </main>
    </>
  );
}

const PASOS = [
  ["documentos", "Documentos"],
  ["preguntas", "Preguntas"],
  ["minuta", "Minuta"],
] as const;
type Paso = (typeof PASOS)[number][0];

/** Cargar, responder y descargar: un paso a la vez, y siempre se puede volver. */
function Pasos({ ctx }: { ctx: Contexto }) {
  const { vista } = ctx;
  const n = vista.pendientes.length;
  const empezo = vista.archivos.length > 0 || vista.entidades.length > 0;
  const quieta = vista.estado !== "leyendo";
  const requisitos = vista.requisitos.filter((r) => r.efecto !== "apoya");
  const aportados = requisitos.filter((r) => r.aportado).length;
  const completo = empezo && quieta && aportados === requisitos.length;

  const toca: Paso = !empezo ? "documentos" : n ? "preguntas" : "minuta";
  const [elegido, setElegido] = useState<Paso>(quieta ? toca : "documentos");
  const [cargando, setCargando] = useState(false);
  const previo = useRef(toca);
  useEffect(() => {
    // Con fotos sin enviar no se cambia de paso: se perderían de vista.
    if (!quieta || cargando || previo.current === toca) return;
    previo.current = toca;
    // Al resolverse todo se abre la minuta. A las preguntas se pasa con un botón: puede faltar algo por cargar.
    if (toca === "minuta") setElegido("minuta");
  }, [toca, quieta, cargando]);
  const paso = elegido === "preguntas" && !n ? (quieta ? "minuta" : "documentos") : elegido;
  // biome-ignore lint/correctness/useExhaustiveDependencies: cada paso empieza arriba.
  useEffect(() => void scrollTo(0, 0), [paso]);

  const mayor = useRef(0);
  mayor.current = Math.max(mayor.current, n);
  const avance = {
    documentos: completo ? 1 : aportados / (requisitos.length || 1),
    preguntas: !empezo || !quieta ? 0 : n ? 1 - n / mayor.current : 1,
    minuta: vista.estado === "lista" ? 1 : 0,
  };
  const hecho = { documentos: completo, preguntas: empezo && quieta && !n, minuta: vista.estado === "lista" };
  const [datosAbiertos, setDatosAbiertos] = useState(() => matchMedia("(min-width: 64rem)").matches);

  return (
    <Tabs.Root value={paso} onValueChange={(v) => setElegido(v as Paso)}>
      <header className={cn(BARRA, "justify-between")}>
        <Volver />
        <MasOpciones vista={vista} />
        <Tabs.List
          aria-label="Pasos"
          className="hundido grid basis-full grid-cols-[6fr_6fr_4fr] gap-1 sm:grid-cols-3 rounded-2xl p-1.5 sm:gap-2 sm:p-2"
        >
          {PASOS.map(([id, nombre]) => (
            <Tabs.Trigger
              key={id}
              value={id}
              disabled={id === "preguntas" && !n}
              className={cn(
                "group min-w-0 space-y-2.5 rounded-xl px-2.5 py-3 text-left text-suave sm:px-5",
                paso === id
                  ? "relieve text-texto"
                  : "border border-transparent hover:not-disabled:text-texto",
              )}
            >
              <span className="flex items-baseline justify-between gap-1 font-bold max-sm:text-[0.9rem]">
                {nombre}
                {id === "preguntas" && n > 0 && <span className="tabular-nums">{n}</span>}
                {hecho[id] && (
                  <>
                    <svg
                      aria-hidden="true"
                      viewBox="0 0 13 13"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      className="size-4 shrink-0 text-listo max-sm:hidden"
                    >
                      <path d="M2 7l3 3 6-7" />
                    </svg>
                    <span className="sr-only">: listo</span>
                  </>
                )}
              </span>
              <Renglon avance={avance[id]} className={cn(hecho[id] && "text-listo")} />
            </Tabs.Trigger>
          ))}
        </Tabs.List>
      </header>
      <p role="status" className="sr-only">
        {progreso(vista)}
      </p>
      <main className="pt-[clamp(1.25rem,4vh,2.75rem)] pb-24">
        <Avisos ctx={ctx} />
        {/* Sigue montado: guarda las fotos sin enviar y lo que se está subiendo. */}
        <Tabs.Content
          value="documentos"
          forceMount
          tabIndex={-1}
          className={cn(
            MARGEN,
            "grid grid-cols-[minmax(0,1fr)] items-start gap-x-14 gap-y-10 outline-none data-[state=inactive]:hidden lg:grid-cols-[minmax(0,5fr)_minmax(0,8fr)]",
          )}
        >
          <div className="space-y-8 lg:sticky lg:top-8">
            <Actos {...ctx} />
            {empezo && (
              <Siguiente
                vista={vista}
                completo={completo}
                alSeguir={() => setElegido(n ? "preguntas" : "minuta")}
              />
            )}
          </div>
          <Documentos {...ctx} completo={completo} alPendiente={setCargando} />
        </Tabs.Content>
        <Tabs.Content value="preguntas" tabIndex={-1} className={cn(MARGEN, "outline-none")}>
          {!quieta && (
            <p className="mb-6 text-suave">
              NOTUM sigue leyendo: algunas de estas preguntas pueden resolverse solas.
            </p>
          )}
          <Preguntas
            ctx={ctx}
            verDatos={() => {
              setDatosAbiertos(true);
              setElegido("minuta");
            }}
          />
        </Tabs.Content>
        <Tabs.Content value="minuta" tabIndex={-1} className={cn(MARGEN, "outline-none")}>
          <Resultado
            ctx={ctx}
            datosAbiertos={datosAbiertos}
            alAbrirDatos={setDatosAbiertos}
            responder={() => setElegido("preguntas")}
          />
        </Tabs.Content>
      </main>
    </Tabs.Root>
  );
}

const Avisos = ({ ctx: { vista, solicitud } }: { ctx: Contexto }) => {
  const { ocupado, error, correr } = useAccion();
  const falla = error ?? solicitud.error;
  if (!vista.aviso && !falla) return null;
  return (
    <div className={cn(MARGEN, "mb-10 space-y-3")}>
      {vista.aviso && (
        <Aviso tono="pregunta">
          {vista.aviso}{" "}
          <Boton variante="suave" ocupado={ocupado} onClick={() => correr(solicitud.reintentar)}>
            Reintentar
          </Boton>
        </Aviso>
      )}
      {falla && <Aviso>{falla}</Aviso>}
    </div>
  );
};

/** Qué viene después de cargar. */
function Siguiente({
  vista,
  completo,
  alSeguir,
}: {
  vista: SolicitudVista;
  completo: boolean;
  alSeguir: () => void;
}) {
  const n = vista.pendientes.length;
  if (vista.estado === "leyendo") {
    const leidos = vista.archivos.filter((a) => a.estado === "leido" || a.estado === "fallo").length;
    return (
      <section className="panel space-y-5 p-6">
        <h2 className={H2}>{progreso(vista)}</h2>
        <Renglon avance={leidos / (vista.archivos.length || 1)} />
      </section>
    );
  }
  const quedan = n === 1 ? "Queda 1 pregunta." : `Quedan ${n} preguntas.`;
  return (
    <section className="panel space-y-6 p-6">
      <div>
        <h2 className={H2}>{n ? `${completo ? "Todo leído. " : ""}${quedan}` : "La minuta está lista"}</h2>
        <p className="mt-2 text-suave">
          {!n
            ? "Ya no queda nada por responder. Léela y descárgala."
            : completo
              ? "Son cosas que los documentos no dicen o en las que no coinciden."
              : "Los documentos que faltan pueden resolver algunas."}
        </p>
      </div>
      <Boton variante={completo ? "principal" : "normal"} onClick={alSeguir}>
        {n ? "Responder" : "Ver la minuta"}
      </Boton>
    </section>
  );
}

const useBajar = (id: string) => {
  const { correr, ...resto } = useAccion();
  const bajar = (formato: "docx" | "pdf", borrador = false) =>
    void correr(() =>
      descargar(
        `/solicitudes/${id}/minuta.${formato}${borrador ? "?borrador=1" : ""}`,
        `${borrador ? "Borrador" : "Minuta"}.${formato}`,
      ),
    );
  return { bajar, ...resto };
};

function MasOpciones({ vista }: { vista: SolicitudVista }) {
  const { bajar, ocupado, error } = useBajar(vista.id);
  const [borrar, setBorrar] = useState(false);
  const opcion =
    "flex min-h-13 cursor-pointer items-center rounded-xl px-4 font-semibold outline-none data-[highlighted]:bg-alto";
  return (
    <div className="relative">
      <DropdownMenu.Root>
        <DropdownMenu.Trigger asChild>
          <Boton
            variante="suave"
            className="px-0 font-medium text-suave no-underline hover:text-texto"
            ocupado={ocupado}
          >
            Más opciones
          </Boton>
        </DropdownMenu.Trigger>
        <DropdownMenu.Portal>
          <DropdownMenu.Content align="end" sideOffset={6} className="ventana z-10 min-w-72 p-2.5">
            {vista.estado !== "lista" && vista.minuta.length > 0 && (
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
      {error && (
        <div className="absolute top-full right-0 z-10 w-72">
          <Aviso>{error}</Aviso>
        </div>
      )}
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

/** La minuta con sus datos al lado y, en la otra pestaña, lo que se cobra. */
function Resultado({
  ctx,
  datosAbiertos,
  alAbrirDatos,
  responder,
}: {
  ctx: Contexto;
  datosAbiertos: boolean;
  alAbrirDatos: (abiertos: boolean) => void;
  responder: () => void;
}) {
  const { vista } = ctx;
  const { bajar, ocupado, error } = useBajar(vista.id);
  const [resaltar, setResaltar] = useState<string[]>([]);
  const pestana = "min-h-11 flex-1 rounded-[10px] px-6 font-bold sm:min-w-36";
  const [ver, setVer] = useState("minuta");
  const suya = (v: string) =>
    cn(pestana, ver === v ? "relieve" : "border border-transparent text-suave hover:text-texto");
  return (
    <Tabs.Root value={ver} onValueChange={setVer} className="space-y-7">
      <Tabs.List aria-label="Qué ver" className="hundido flex gap-1.5 rounded-2xl p-1.5 sm:w-fit">
        <Tabs.Trigger value="minuta" className={suya("minuta")}>
          Minuta
        </Tabs.Trigger>
        <Tabs.Trigger value="tarifa" className={suya("tarifa")}>
          Tarifa
        </Tabs.Trigger>
      </Tabs.List>
      <Tabs.Content
        value="minuta"
        tabIndex={-1}
        className="grid grid-cols-[minmax(0,1fr)] items-start gap-x-12 gap-y-8 outline-none lg:grid-cols-[minmax(0,1fr)_minmax(0,25rem)]"
      >
        <aside
          aria-label="Descarga y datos"
          className="space-y-6 lg:sticky lg:top-6 lg:order-last lg:max-h-[calc(100dvh-3rem)] lg:overflow-y-auto lg:rounded-[18px]"
        >
          <section className="panel space-y-6 p-6">
            <div>
              <h1 className={cn(H1, "text-[1.75rem]/[1.15]")}>{progreso(vista)}</h1>
              <p className="mt-2 text-suave wrap-anywhere">{vista.titulo}</p>
            </div>
            {vista.estado === "lista" ? (
              <div className="grid gap-3">
                <Boton variante="principal" ocupado={ocupado} onClick={() => bajar("docx")}>
                  Descargar en Word
                </Boton>
                <Boton className="min-h-13" ocupado={ocupado} onClick={() => bajar("pdf")}>
                  Descargar en PDF
                </Boton>
              </div>
            ) : (
              vista.pendientes.length > 0 && (
                <Boton variante="principal" onClick={responder}>
                  Responder
                </Boton>
              )
            )}
            {error && <Aviso>{error}</Aviso>}
          </section>
          <details
            className="panel group"
            open={datosAbiertos}
            onToggle={(e) => alAbrirDatos(e.currentTarget.open)}
          >
            <summary className="flex items-center justify-between gap-4 rounded-2xl p-6">
              <span>
                <span className={cn("block", H2)}>Datos</span>
                <span className="block text-sm text-suave">De dónde salió cada uno y cómo corregirlo</span>
              </span>
              <Flecha />
            </summary>
            <div className="px-6 pb-6">
              <TodosLosDatos {...ctx} alMirar={setResaltar} />
            </div>
          </details>
        </aside>
        <Minuta {...ctx} resaltar={resaltar} />
      </Tabs.Content>
      <Tabs.Content value="tarifa" tabIndex={-1} className="outline-none">
        <Tarifa {...ctx} />
      </Tabs.Content>
    </Tabs.Root>
  );
}
