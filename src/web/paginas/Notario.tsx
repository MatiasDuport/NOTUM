import { type FormEvent, useState } from "react";
import type { Enlace, PanelNotario, PersonaVista } from "#shared/api.ts";
import { pedir } from "../api.ts";
import { EnlaceDeAcceso } from "../componentes/Enlace.tsx";
import {
  Aviso,
  Boton,
  Campo,
  cn,
  Dialogo,
  H1,
  H2,
  Pregunta,
  Renglon,
  useAccion,
  useCarga,
} from "../componentes/ui.tsx";
import { cuando } from "../formato.ts";

/** El estado, su nombre, qué tan lleno va el renglón y su color. */
const ESTADOS: [keyof PanelNotario["estados"], string, number, string][] = [
  ["borrador", "Sin documentos", 0, "text-suave"],
  ["leyendo", "Leyendo", 0.4, "text-suave"],
  ["con preguntas", "Con preguntas", 0.75, "text-pregunta"],
  ["lista", "Listos", 1, "text-listo"],
];
const TONOS = ["bg-[#8fd6b4]", "bg-[#f2bc6e]", "bg-[#a5cdee]", "bg-[#e3b5c8]"];
const iniciales = (nombre: string) =>
  nombre
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p.charAt(0).toUpperCase())
    .join("");
const QUE: Record<string, string> = {
  creó: "creó una solicitud",
  descargó: "descargó una minuta",
  borró: "borró una solicitud",
  corrigió: "corrigió un dato",
};

/** Cifras, actividad y accesos. Nunca el contenido de un expediente. */
export function Notario() {
  const { datos: panel, error, cargar } = useCarga(() => pedir<PanelNotario>("GET", "/notaria"));
  const [agregando, setAgregando] = useState(false);
  const [enlace, setEnlace] = useState<{ enlace: Enlace; para: string }>();
  const [revocar, setRevocar] = useState<PersonaVista>();
  const accion = useAccion();
  const marco = "mx-auto max-w-[73rem] space-y-8 px-5 pt-[clamp(1rem,4vw,3.5rem)] pb-24 sm:px-8";
  if (!panel)
    return (
      <main className={marco}>
        {error ? <Aviso>{error}</Aviso> : <p className="text-suave">Cargando…</p>}
      </main>
    );

  const enCurso = Object.values(panel.estados).reduce((a, b) => a + b, 0);
  const activos = panel.trabajadores.filter((t) => t.activo).length;
  const darEnlace = (t: PersonaVista) =>
    accion.correr(async () => {
      setEnlace({
        enlace: await pedir<Enlace>("POST", `/notaria/trabajadores/${t.id}/enlace`),
        para: t.nombre,
      });
      await cargar();
    });

  return (
    <main className={marco}>
      <section aria-labelledby="tramites" className="space-y-7">
        <div className="flex flex-wrap items-baseline justify-between gap-x-8 gap-y-2">
          <h1 id="tramites" className={H1}>
            {enCurso === 1 ? "1 trámite en curso" : `${enCurso} trámites en curso`}
          </h1>
          <p className="text-suave">
            Este mes: {panel.mes.creadas} creados y {panel.mes.descargadas} descargados
          </p>
        </div>
        <dl className="grid grid-cols-2 gap-4 lg:grid-cols-4 lg:gap-5">
          {ESTADOS.map(([estado, nombre, avance, color]) => (
            <div key={estado} className="panel flex flex-col-reverse justify-end p-5 sm:p-6">
              <dt className={color}>{nombre}</dt>
              <dd>
                <Renglon avance={avance} className={cn("mb-4", color)} />
                <span className="text-[2.8rem] leading-tight font-black tabular-nums">
                  {panel.estados[estado]}
                </span>
              </dd>
            </div>
          ))}
        </dl>
      </section>

      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)]">
        <section aria-labelledby="trabajadores" className="panel p-6 sm:p-8">
          <div className="mb-5 flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 id="trabajadores" className={H2}>
                Quién puede entrar
              </h2>
              <p className="text-sm text-suave">
                {activos} de {panel.cupo} accesos en uso
              </p>
            </div>
            <Boton variante="principal" disabled={activos >= panel.cupo} onClick={() => setAgregando(true)}>
              Dar acceso
            </Boton>
          </div>
          {accion.error && <Aviso>{accion.error}</Aviso>}
          {panel.trabajadores.length === 0 && (
            <p className="text-suave">Aún nadie tiene acceso. Dalo a quienes preparan las minutas.</p>
          )}
          <ul className="divide-y divide-linea border-linea border-t empty:hidden">
            {panel.trabajadores.map((t, i) => (
              <li key={t.id} className="flex min-h-20 flex-wrap items-center gap-x-4 gap-y-1 py-3">
                <span
                  aria-hidden="true"
                  className={cn(
                    "grid size-11 shrink-0 place-items-center rounded-full font-extrabold text-tinta",
                    t.activo ? TONOS[i % TONOS.length] : "bg-[#7c8d99]",
                  )}
                >
                  {iniciales(t.nombre)}
                </span>
                <div className="min-w-0 flex-1 basis-48">
                  <p className={t.activo ? "font-bold" : "text-suave"}>{t.nombre}</p>
                  <p className="text-sm break-all text-suave">{t.correo}</p>
                  {!(t.activo && t.entro) && (
                    <p className="text-sm text-pregunta">
                      {t.activo ? "Aún no ha entrado" : "Acceso revocado"}
                    </p>
                  )}
                </div>
                <div className="flex gap-3">
                  <Boton variante="suave" ocupado={accion.ocupado} onClick={() => darEnlace(t)}>
                    {t.activo ? "Enlace nuevo" : "Devolver el acceso"}
                    <span className="sr-only"> a {t.nombre}</span>
                  </Boton>
                  {t.activo && (
                    <Boton variante="suave" onClick={() => setRevocar(t)}>
                      Quitar acceso
                      <span className="sr-only"> a {t.nombre}</span>
                    </Boton>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </section>

        <section aria-labelledby="actividad" className="panel p-6 sm:p-8">
          <h2 id="actividad" className={cn(H2, "mb-5")}>
            Actividad
          </h2>
          {panel.actividad.length === 0 && <p className="text-suave">Todavía no hay actividad.</p>}
          <ul className="space-y-4">
            {panel.actividad.map((a) => (
              <li key={`${a.cuando}${a.que}`}>
                {a.quien ?? "Alguien que ya no tiene acceso"} {QUE[a.que] ?? a.que}
                <span className="block text-sm text-suave first-letter:uppercase">{cuando(a.cuando)}</span>
              </li>
            ))}
          </ul>
        </section>
      </div>

      {agregando && (
        <NuevoTrabajador
          alCerrar={() => setAgregando(false)}
          alCrear={(e, para) => {
            setAgregando(false);
            setEnlace({ enlace: e, para });
            void cargar();
          }}
        />
      )}
      {enlace && <EnlaceDeAcceso {...enlace} alCerrar={() => setEnlace(undefined)} />}
      {revocar && (
        <Pregunta
          titulo={`Quitar el acceso a ${revocar.nombre}`}
          boton="Quitar acceso"
          alCerrar={() => setRevocar(undefined)}
          alConfirmar={async () => {
            await pedir("POST", `/notaria/trabajadores/${revocar.id}/revocar`);
            await cargar();
          }}
        >
          <p>Sale de NOTUM de inmediato. Sus solicitudes siguen disponibles para el resto de la notaría.</p>
        </Pregunta>
      )}
    </main>
  );
}

function NuevoTrabajador({
  alCerrar,
  alCrear,
}: {
  alCerrar: () => void;
  alCrear: (e: Enlace, para: string) => void;
}) {
  const { ocupado, error, correr } = useAccion();
  const enviar = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const { nombre, correo } = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
    void correr(async () =>
      alCrear(await pedir<Enlace>("POST", "/notaria/trabajadores", { nombre, correo }), nombre ?? ""),
    );
  };
  return (
    <Dialogo titulo="Dar acceso a un trabajador" alCerrar={alCerrar}>
      <form onSubmit={enviar} className="grid gap-4">
        <Campo etiqueta="Nombre" name="nombre" required autoFocus />
        <Campo etiqueta="Correo" name="correo" type="email" ayuda="Con él va a entrar." required />
        {error && <Aviso>{error}</Aviso>}
        <Boton type="submit" variante="principal" ocupado={ocupado}>
          Dar acceso
        </Boton>
      </form>
    </Dialogo>
  );
}
