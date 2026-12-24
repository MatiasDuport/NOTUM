import { useEffect, useState } from "react";
import type { ResumenSolicitud } from "#shared/api.ts";
import { mensajeDe, pedir } from "../api.ts";
import { Aviso, Boton, CAJA } from "../componentes/ui.tsx";
import { cuando } from "../formato.ts";
import { enlace, ir } from "../ruta.ts";

const ESTADO: Record<ResumenSolicitud["estado"], [string, string]> = {
  borrador: ["Sin documentos", "text-suave"],
  leyendo: ["Leyendo", "text-accion"],
  "con preguntas": ["Con preguntas", "text-pregunta"],
  lista: ["Lista", "text-listo"],
};

export function Inicio() {
  const [texto, setTexto] = useState("");
  const [lista, setLista] = useState<ResumenSolicitud[]>();
  const [error, setError] = useState<string>();

  useEffect(() => {
    let vale = true;
    const buscar = () =>
      pedir<ResumenSolicitud[]>("POST", "/solicitudes/buscar", { texto }).then(
        (l) => {
          if (!vale) return;
          setLista(l);
          setError(undefined);
        },
        (e) => vale && setError(mensajeDe(e)),
      );
    const espera = setTimeout(buscar, texto ? 250 : 0);
    const reloj = setInterval(() => !document.hidden && void buscar(), 10_000);
    return () => {
      vale = false;
      clearTimeout(espera);
      clearInterval(reloj);
    };
  }, [texto]);

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">Solicitudes</h1>
        <Boton variante="principal" onClick={() => ir("/nueva")}>
          Nueva solicitud
        </Boton>
      </div>
      <input
        type="search"
        value={texto}
        onChange={(e) => setTexto(e.target.value)}
        aria-label="Buscar solicitudes"
        placeholder="Busca por persona, matrícula o tipo de minuta"
        className={CAJA}
      />
      {error && <Aviso>{error}</Aviso>}
      {lista?.length === 0 && (
        <p className="py-10 text-suave">
          {texto
            ? "Ninguna solicitud coincide con esa búsqueda."
            : "Todavía no hay solicitudes. Crea la primera y carga las fotos o los PDF del trámite."}
        </p>
      )}
      {lista && lista.length > 0 && (
        <ul className="divide-y divide-linea border-y border-linea">
          {lista.map((s) => {
            const [estado, color] = ESTADO[s.estado];
            return (
              <li key={s.id}>
                <a
                  {...enlace(`/solicitudes/${s.id}`)}
                  className="grid gap-x-6 gap-y-0.5 px-2 py-3 hover:bg-panel sm:grid-cols-[minmax(0,1fr)_9rem_9rem]"
                >
                  <span className="min-w-0">
                    <span className="block truncate font-semibold">{s.titulo || "Sin datos todavía"}</span>
                    <span className="block text-sm text-suave">{s.minuta}</span>
                    {s.seBorraEn !== undefined && (
                      <span className="block text-sm text-pregunta">
                        {s.seBorraEn === 0
                          ? "Se borra hoy. Descarga la minuta si la necesitas."
                          : `Se borra en ${s.seBorraEn === 1 ? "1 día" : `${s.seBorraEn} días`}. Descarga la minuta si la necesitas.`}
                      </span>
                    )}
                  </span>
                  <span className={`text-sm ${color}`}>{estado}</span>
                  <span className="text-sm text-suave sm:text-right">{cuando(s.actualizada)}</span>
                </a>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
