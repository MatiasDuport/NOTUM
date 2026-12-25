import { DropdownMenu, Tabs } from "radix-ui";
import { type ReactNode, useEffect, useRef, useState } from "react";
import type { CatalogoVista, SolicitudVista } from "#shared/api.ts";
import { descargar, pedir } from "../api.ts";
import { Actos } from "../componentes/Actos.tsx";
import { BARRA } from "../componentes/Cabecera.tsx";
import { Documentos } from "../componentes/Documentos.tsx";
import { Minuta } from "../componentes/Minuta.tsx";
import { Preguntas } from "../componentes/Preguntas.tsx";
import { Tarifa } from "../componentes/Tarifa.tsx";
import { TodosLosDatos } from "../componentes/TodosLosDatos.tsx";
import { Aviso, Boton, cn, H2, Pregunta, Renglon, useAccion, useCarga } from "../componentes/ui.tsx";
import { enlace, ir } from "../ruta.ts";
import { type Contexto, useSolicitud } from "../solicitud.ts";

const ANCHO = "mx-auto w-full px-5 sm:px-8 lg:px-12";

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
      <main className={cn(ANCHO, "max-w-5xl pt-8")}>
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
  };
  const hecho = { documentos: completo, preguntas: empezo && quieta && !n, minuta: false };
  const [datosAbiertos, setDatosAbiertos] = useState(() => matchMedia("(min-width: 64rem)").matches);

  return (
    <Tabs.Root value={paso} onValueChange={(v) => setElegido(v as Paso)}>
      <header className={cn(BARRA, "justify-between")}>
        <div className="lg:flex-1">
          <Volver />
        </div>
        <Tabs.List
          aria-label="Pasos"
          className="flex min-w-0 flex-[0_1_37rem] items-center gap-1.5 max-md:order-last max-md:basis-full sm:gap-2"
        >
          {PASOS.map(([id, nombre]) => (
            <Paso
              key={id}
              id={id}
              hecho={hecho[id] && paso !== id}
              disabled={id === "preguntas" && !n}
              tras={
                id !== "minuta" && (
                  <Renglon
                    avance={avance[id]}
                    className={cn("flex-1", hecho[id] ? "text-listo" : "text-texto")}
                  />
                )
              }
            >
              {nombre}
            </Paso>
          ))}
        </Tabs.List>
        <div className="flex justify-end lg:flex-1">
          <MasOpciones vista={vista} />
        </div>
      </header>
      <p role="status" className="sr-only">
        {progreso(vista)}
      </p>
      <main className="pt-[clamp(0.5rem,3vw,3rem)] pb-24">
        <Avisos ctx={ctx} />
        {/* Sigue montado: guarda las fotos sin enviar y lo que se está subiendo. */}
        <Tabs.Content
          value="documentos"
          forceMount
          tabIndex={-1}
          className={cn(ANCHO, "max-w-[59rem] space-y-10 outline-none data-[state=inactive]:hidden")}
        >
          <Actos {...ctx} />
          {empezo && (
            <Siguiente
              vista={vista}
              completo={completo}
              alSeguir={() => setElegido(n ? "preguntas" : "minuta")}
            />
          )}
          <Documentos {...ctx} completo={completo} alPendiente={setCargando} />
        </Tabs.Content>
        <Tabs.Content value="preguntas" tabIndex={-1} className={cn(ANCHO, "max-w-[82rem] outline-none")}>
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
        <Tabs.Content value="minuta" tabIndex={-1} className={cn(ANCHO, "max-w-[86rem] outline-none")}>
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

function Paso({
  id,
  hecho,
  disabled,
  tras,
  children,
}: {
  id: string;
  hecho: boolean;
  disabled: boolean;
  tras: ReactNode;
  children: string;
}) {
  return (
    <>
      <Tabs.Trigger
        value={id}
        disabled={disabled}
        className="group flex min-h-11 items-center gap-1.5 text-[0.875rem] font-semibold text-suave hover:text-texto disabled:hover:text-suave data-[state=active]:font-extrabold data-[state=active]:text-white sm:gap-2 sm:text-sm"
      >
        <span
          aria-hidden="true"
          className={cn(
            "grid size-[26px] shrink-0 place-items-center rounded-full border-3 border-raya border-dashed",
            "group-data-[state=active]:border-8 group-data-[state=active]:border-white group-data-[state=active]:border-solid group-data-[state=active]:bg-tinta",
            hecho && "border-0 bg-listo text-[#103323]",
          )}
        >
          {hecho && (
            <svg
              aria-hidden="true"
              viewBox="0 0 13 13"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.6"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="size-[13px]"
            >
              <path d="M2 7l3 3 6-7" />
            </svg>
          )}
        </span>
        {children}
        {hecho && <span className="sr-only">: listo</span>}
      </Tabs.Trigger>
      {tras}
    </>
  );
}

const Avisos = ({ ctx: { vista, solicitud } }: { ctx: Contexto }) => {
  const { ocupado, error, correr } = useAccion();
  const falla = error ?? solicitud.error;
  if (!vista.aviso && !falla) return null;
  return (
    <div className={cn(ANCHO, "mb-8 max-w-[59rem] space-y-3")}>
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
      <section className="panel space-y-4 p-7">
        <h2 className={H2}>{progreso(vista)}</h2>
        <Renglon avance={leidos / (vista.archivos.length || 1)} />
      </section>
    );
  }
  const quedan = n === 1 ? "Queda 1 pregunta." : `Quedan ${n} preguntas.`;
  return (
    <section className="panel flex flex-wrap items-center justify-between gap-x-8 gap-y-5 p-7">
      <div className="min-w-0 flex-1 basis-72">
        <h2 className={H2}>{n ? `${completo ? "Todo leído. " : ""}${quedan}` : "La minuta está lista"}</h2>
        <p className="mt-1 text-suave">
          {!n
            ? "Ya no queda nada por responder. Léela y descárgala."
            : completo
              ? "Son cosas que los documentos no dicen o en las que no coinciden."
              : "Los documentos que faltan pueden resolver algunas."}
        </p>
      </div>
      <Boton
        variante={completo ? "principal" : "normal"}
        className="min-h-14 px-8 font-bold"
        onClick={alSeguir}
      >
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
    "flex min-h-12 cursor-pointer items-center rounded-2xl px-4 outline-none data-[highlighted]:bg-alto";
  return (
    <div className="relative">
      <DropdownMenu.Root>
        <DropdownMenu.Trigger asChild>
          <Boton variante="suave" className="text-suave no-underline" ocupado={ocupado}>
            Más opciones
          </Boton>
        </DropdownMenu.Trigger>
        <DropdownMenu.Portal>
          <DropdownMenu.Content align="end" sideOffset={6} className="panel z-10 min-w-64 p-2">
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
  const pestana =
    "min-h-12 flex-1 rounded-2xl px-6 font-bold text-suave hover:text-texto data-[state=active]:bg-papel data-[state=active]:text-tinta data-[state=active]:shadow-[0_3px_0_#a3b6c2] sm:min-w-36";
  return (
    <Tabs.Root defaultValue="minuta" className="space-y-7">
      <Tabs.List
        aria-label="Qué ver"
        className="flex gap-1 rounded-[22px] bg-hondo p-1.5 shadow-[inset_0_2px_6px_rgb(4_10_14/0.6)] sm:w-fit"
      >
        <Tabs.Trigger value="minuta" className={pestana}>
          Minuta
        </Tabs.Trigger>
        <Tabs.Trigger value="tarifa" className={pestana}>
          Tarifa
        </Tabs.Trigger>
      </Tabs.List>
      <Tabs.Content
        value="minuta"
        tabIndex={-1}
        className="grid grid-cols-[minmax(0,1fr)] items-start gap-x-12 gap-y-8 outline-none lg:grid-cols-[minmax(0,1fr)_minmax(0,24rem)]"
      >
        <aside
          aria-label="Descarga y datos"
          className="space-y-6 lg:sticky lg:top-6 lg:order-last lg:max-h-[calc(100dvh-3rem)] lg:overflow-y-auto lg:rounded-3xl"
        >
          <section className="panel space-y-4 p-6">
            <div>
              <h1 className="text-[1.75rem] leading-tight font-black tracking-tight">{progreso(vista)}</h1>
              <p className="text-suave wrap-anywhere">{vista.titulo}</p>
            </div>
            {vista.estado === "lista" ? (
              <div className="grid gap-3.5">
                <Boton variante="principal" ocupado={ocupado} onClick={() => bajar("docx")}>
                  Descargar en Word
                </Boton>
                <Boton className="min-h-13" ocupado={ocupado} onClick={() => bajar("pdf")}>
                  Descargar en PDF
                </Boton>
              </div>
            ) : (
              vista.pendientes.length > 0 && (
                <Boton variante="principal" className="w-full" onClick={responder}>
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
            <summary className="flex items-center justify-between gap-4 rounded-3xl p-6">
              <span>
                <span className="block text-xl font-extrabold">Datos</span>
                <span className="block text-sm text-suave">De dónde salió cada uno y cómo corregirlo</span>
              </span>
              <svg
                viewBox="0 0 12 12"
                className="size-4 shrink-0 motion-safe:transition-transform group-open:rotate-180"
                aria-hidden="true"
              >
                <path d="M2 4l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.8" />
              </svg>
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
