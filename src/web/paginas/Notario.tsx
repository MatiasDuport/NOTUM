import { type FormEvent, useState } from "react";
import type { Enlace, PanelNotario, PersonaVista } from "#shared/api.ts";
import { pedir } from "../api.ts";
import { EnlaceDeAcceso } from "../componentes/Enlace.tsx";
import { Aviso, Boton, Campo, Dialogo, Pregunta, useAccion, useCarga } from "../componentes/ui.tsx";
import { cuando } from "../formato.ts";

const ESTADOS: [keyof PanelNotario["estados"], string][] = [
  ["borrador", "Sin documentos"],
  ["leyendo", "Leyendo"],
  ["con preguntas", "Con preguntas"],
  ["lista", "Listas"],
];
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
  if (!panel) return error ? <Aviso>{error}</Aviso> : <p className="text-suave">Cargando…</p>;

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
    <div className="mx-auto max-w-5xl space-y-10">
      <section aria-labelledby="tramites" className="space-y-3">
        <h1 id="tramites" className="text-2xl font-semibold">
          Trámites
        </h1>
        <dl className="grid gap-x-10 gap-y-2 text-sm sm:grid-cols-2">
          {ESTADOS.map(([estado, nombre]) => (
            <div key={estado} className="flex justify-between border-b border-linea py-2">
              <dt className="text-suave">{nombre}</dt>
              <dd className="font-semibold tabular-nums">{panel.estados[estado]}</dd>
            </div>
          ))}
          <div className="flex justify-between border-b border-linea py-2">
            <dt className="text-suave">Creadas este mes</dt>
            <dd className="font-semibold tabular-nums">{panel.mes.creadas}</dd>
          </div>
          <div className="flex justify-between border-b border-linea py-2">
            <dt className="text-suave">Descargadas este mes</dt>
            <dd className="font-semibold tabular-nums">{panel.mes.descargadas}</dd>
          </div>
        </dl>
      </section>

      <section aria-labelledby="trabajadores" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 id="trabajadores" className="text-lg font-semibold">
              Trabajadores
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
          <p className="text-sm text-suave">Aún nadie tiene acceso. Dalo a quienes preparan las minutas.</p>
        )}
        <ul className="divide-y divide-linea border-y border-linea empty:hidden">
          {panel.trabajadores.map((t) => (
            <li key={t.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-2 text-sm">
              <div className="min-w-0 flex-1 basis-56">
                <p className={t.activo ? "font-semibold" : "text-suave"}>{t.nombre}</p>
                <p className="break-all text-suave">{t.correo}</p>
              </div>
              <p className="basis-40 text-suave">
                {t.activo ? (t.entro ? "Con acceso" : "Aún no ha entrado") : "Acceso revocado"}
              </p>
              <div>
                <Boton variante="suave" ocupado={accion.ocupado} onClick={() => darEnlace(t)}>
                  {t.activo ? "Enlace nuevo" : "Devolver el acceso"}
                  <span className="sr-only"> a {t.nombre}</span>
                </Boton>
                {t.activo && (
                  <Boton variante="suave" className="text-mal" onClick={() => setRevocar(t)}>
                    Revocar
                    <span className="sr-only"> a {t.nombre}</span>
                  </Boton>
                )}
              </div>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="actividad" className="space-y-3">
        <h2 id="actividad" className="text-lg font-semibold">
          Actividad reciente
        </h2>
        {panel.actividad.length === 0 && <p className="text-sm text-suave">Todavía no hay actividad.</p>}
        <ul className="space-y-2 text-sm">
          {panel.actividad.map((a) => (
            <li key={`${a.cuando}${a.que}`} className="flex justify-between gap-4">
              <span>
                {a.quien ?? "Alguien que ya no tiene acceso"} {QUE[a.que] ?? a.que}
              </span>
              <span className="shrink-0 text-suave">{cuando(a.cuando)}</span>
            </li>
          ))}
        </ul>
      </section>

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
          titulo={`Revocar el acceso de ${revocar.nombre}`}
          boton="Revocar acceso"
          alCerrar={() => setRevocar(undefined)}
          alConfirmar={async () => {
            await pedir("POST", `/notaria/trabajadores/${revocar.id}/revocar`);
            await cargar();
          }}
        >
          <p>Sale de NOTUM de inmediato. Sus solicitudes siguen disponibles para el resto de la notaría.</p>
        </Pregunta>
      )}
    </div>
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
