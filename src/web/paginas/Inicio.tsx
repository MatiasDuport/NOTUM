import { type FormEvent, useEffect, useState } from "react";
import type { CatalogoVista, ResumenSolicitud } from "#shared/api.ts";
import { buscarTipos, porQueNo, tipoDe } from "../actos.ts";
import { mensajeDe, pedir } from "../api.ts";
import {
  Aviso,
  Boton,
  cn,
  H1,
  H2,
  MARGEN,
  Renglon,
  TITULO,
  useAccion,
  useCarga,
} from "../componentes/ui.tsx";
import { cuando } from "../formato.ts";
import { enlace, ir } from "../ruta.ts";

/** El estado, qué tan lleno va su renglón y su color. */
const ESTADO: Record<ResumenSolicitud["estado"], [string, number, string]> = {
  borrador: ["Sin documentos", 0, "text-suave"],
  leyendo: ["Leyendo", 0.35, "text-texto"],
  "con preguntas": ["Con preguntas", 0.7, "text-pregunta"],
  lista: ["Lista", 1, "text-listo"],
};
const POCAS = 6;
const FILA = "fila flex min-h-15 w-full items-center justify-between gap-x-6 px-6 py-3.5 text-left";
const NOMBRE = "text-lg leading-snug font-bold";

/** Empezar una minuta o seguir una solicitud: un solo buscador para las dos cosas. */
export function Inicio() {
  const [texto, setTexto] = useState("");
  const { datos: catalogo, error: sinCatalogo } = useCarga(() => pedir<CatalogoVista>("GET", "/catalogo"));
  const { ocupado, error, correr } = useAccion();
  const empezar = (actos: string[]) =>
    void correr(async () => {
      const { id } = await pedir<{ id: string }>("POST", "/solicitudes", { actos });
      ir(`/solicitudes/${id}`);
    });
  const encontrados = catalogo && texto.trim() ? buscarTipos(catalogo, texto) : [];
  const primero = encontrados.find((t) => t.disponible);
  const enviar = (e: FormEvent) => {
    e.preventDefault();
    if (primero && !ocupado) empezar([primero.id]);
  };
  const falla = error ?? sinCatalogo;
  return (
    <main className={cn(MARGEN, "pt-[clamp(1.5rem,5vh,3.5rem)] pb-24")}>
      <form onSubmit={enviar}>
        <h1 className={H1}>¿Qué minuta vas a hacer?</h1>
        <div className="relative mt-6">
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
            aria-hidden="true"
            className="-translate-y-1/2 pointer-events-none absolute top-1/2 left-6 size-6 text-suave"
          >
            <circle cx="11" cy="11" r="7" />
            <path d="M16.5 16.5L21 21" />
          </svg>
          <input
            type="search"
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            aria-label="Tipo de minuta, o persona o matrícula de una solicitud"
            placeholder="Escribe el tipo o el cliente"
            className="campo h-18 w-full rounded-2xl pr-6 pl-16 text-xl font-semibold"
          />
        </div>
      </form>
      {falla && (
        <div className="mt-8">
          <Aviso>{falla}</Aviso>
        </div>
      )}
      <div className="mt-8 grid grid-cols-[minmax(0,1fr)] items-start gap-8 lg:grid-cols-2">
        <div>
          {catalogo &&
            (texto.trim() ? (
              encontrados.length > 0 ? (
                <Tipos
                  key={texto}
                  titulo="Empezar una minuta"
                  tipos={encontrados}
                  pocas
                  primero={primero?.id}
                  ocupado={ocupado}
                  alElegir={empezar}
                />
              ) : (
                <p className="text-suave">Ninguna minuta se llama así. Prueba con otra palabra.</p>
              )
            ) : (
              <Catalogo catalogo={catalogo} ocupado={ocupado} alElegir={empezar} />
            ))}
        </div>
        <Solicitudes texto={texto} />
      </div>
    </main>
  );
}

type Tipo = CatalogoVista["tipos"][number];
type Elegir = { ocupado: boolean; alElegir: (actos: string[]) => void };

/** Las que más usa la notaría y, si se piden, todas por categoría. */
function Catalogo({ catalogo, ocupado, alElegir }: { catalogo: CatalogoVista } & Elegir) {
  // Una notaría nueva aún no tiene frecuentes: se le muestran las categorías.
  const [todas, setTodas] = useState(!catalogo.frecuentes.length);
  const [familia, setFamilia] = useState<string>();
  const familias = [...Map.groupBy(catalogo.tipos, (t) => t.familia)];
  const disponibles = catalogo.tipos.filter((t) => t.disponible).length;
  return (
    <div className="space-y-8">
      {catalogo.frecuentes.length > 0 && (
        <section aria-labelledby="frecuentes" className="panel overflow-hidden">
          <h2 id="frecuentes" className={cn(H2, TITULO)}>
            Las que más usas
          </h2>
          <ul>
            {catalogo.frecuentes.map(([tipo = "", ...otros]) => {
              const t = tipoDe(catalogo, tipo);
              const nombres = otros.map((id) => t?.admite.find((a) => a.id === id)?.nombre ?? id);
              return (
                <li key={[tipo, ...otros].join()}>
                  <button
                    type="button"
                    disabled={ocupado}
                    onClick={() => alElegir([tipo, ...otros])}
                    className={FILA}
                  >
                    <span>
                      <span className={cn("block", NOMBRE)}>{t?.nombre ?? tipo}</span>
                      {nombres.map((n) => (
                        <span key={n} className="mt-1 block text-sm text-suave">
                          más {n.toLowerCase()}
                        </span>
                      ))}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
          <div className="border-linea border-t px-6 py-5">
            <Boton aria-expanded={todas} onClick={() => setTodas(!todas)}>
              {todas ? "Cerrar la lista" : `Ver las ${disponibles} minutas`}
            </Boton>
          </div>
        </section>
      )}
      {todas &&
        (familia ? (
          <Tipos
            titulo={familia}
            tipos={catalogo.tipos.filter((t) => t.familia === familia)}
            ocupado={ocupado}
            alElegir={alElegir}
            alVolver={() => setFamilia(undefined)}
          />
        ) : (
          <section aria-labelledby="categorias" className="panel overflow-hidden">
            <h2 id="categorias" className={cn(H2, TITULO)}>
              Elige una categoría
            </h2>
            <ul>
              {familias.map(([nombre, suyos]) => (
                <li key={nombre}>
                  <button type="button" onClick={() => setFamilia(nombre)} className={FILA}>
                    <span className={NOMBRE}>{nombre}</span>
                    <span className="text-suave tabular-nums">
                      {suyos.filter((t) => t.disponible).length}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ))}
    </div>
  );
}

/** Minutas para empezar. Las que no se pueden hacer dicen por qué. */
function Tipos({
  titulo,
  tipos,
  pocas = false,
  primero,
  ocupado,
  alElegir,
  alVolver,
}: {
  titulo: string;
  tipos: Tipo[];
  /** Al buscar se ven unas pocas; dentro de una categoría, todas las que se pueden hacer. */
  pocas?: boolean;
  /** La que se elige con Enter. */
  primero?: string | undefined;
  alVolver?: () => void;
} & Elegir) {
  const [mas, setMas] = useState(false);
  const cortas = pocas ? tipos.slice(0, POCAS) : tipos.filter((t) => t.disponible);
  const visibles = mas ? tipos : cortas;
  const quedan = tipos.length - visibles.length;
  return (
    <section aria-label={titulo} className="panel overflow-hidden">
      <div className={TITULO}>
        <h2 className={H2}>{titulo}</h2>
        {alVolver && (
          <Boton variante="suave" onClick={alVolver}>
            Ver las categorías
          </Boton>
        )}
      </div>
      <ul>
        {visibles.map((t) => (
          <li key={t.id}>
            {t.disponible ? (
              <button
                type="button"
                disabled={ocupado}
                onClick={() => alElegir([t.id])}
                aria-current={t.id === primero ? "true" : undefined}
                className={FILA}
              >
                <span>
                  <span className={cn("block", NOMBRE)}>{t.nombre}</span>
                  {pocas && <span className="mt-1 block text-sm text-suave">{t.familia}</span>}
                </span>
                {t.id === primero && (
                  <span aria-hidden="true" className="text-sm font-semibold max-sm:hidden">
                    Enter
                  </span>
                )}
              </button>
            ) : (
              <div className={cn(FILA, "flex-wrap text-suave")}>
                <span className="min-w-0 flex-1 basis-72">
                  <span className={cn("block", NOMBRE)}>{t.nombre}</span>
                  <span className="mt-1 block text-sm">{porQueNo(t)}</span>
                </span>
                <span className="text-sm font-semibold">No disponible</span>
              </div>
            )}
          </li>
        ))}
      </ul>
      {quedan > 0 && (
        <Boton variante="suave" className="mx-6 my-3 px-0 text-left" onClick={() => setMas(true)}>
          {pocas ? `Ver ${quedan} más` : "Ver las que no se pueden hacer y por qué"}
        </Boton>
      )}
    </section>
  );
}

function Solicitudes({ texto }: { texto: string }) {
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
    <section aria-labelledby="solicitudes" className="panel overflow-hidden">
      <h2 id="solicitudes" className={cn(H2, TITULO)}>
        Solicitudes
      </h2>
      {error && <Aviso>{error}</Aviso>}
      {lista?.length === 0 && (
        <p className="border-linea border-t px-6 py-5 text-suave">
          {texto
            ? "Ninguna solicitud coincide. Prueba con otro nombre o con la matrícula."
            : "Todavía no hay solicitudes. Elige la minuta que vas a hacer."}
        </p>
      )}
      <ul>
        {lista?.map((s) => {
          const [estado, avance, color] = ESTADO[s.estado];
          return (
            <li key={s.id}>
              <a {...enlace(`/solicitudes/${s.id}`)} className="fila block px-6 py-5">
                <span className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
                  <span className={cn(NOMBRE, "min-w-0 flex-1 basis-72 wrap-anywhere")}>
                    {s.titulo || "Sin datos todavía"}
                  </span>
                  <span className={cn("font-bold", color)}>{estado}</span>
                </span>
                <span className="mt-1 flex flex-wrap justify-between gap-x-6 text-sm text-suave">
                  <span>{s.minuta}</span>
                  <span className="inline-block first-letter:uppercase">{cuando(s.actualizada)}</span>
                </span>
                {s.seBorraEn !== undefined && (
                  <span className="block text-sm text-pregunta">
                    {s.seBorraEn === 0
                      ? "Se borra hoy. Descarga la minuta si la necesitas."
                      : `Se borra en ${s.seBorraEn === 1 ? "1 día" : `${s.seBorraEn} días`}. Descarga la minuta si la necesitas.`}
                  </span>
                )}
                <Renglon avance={avance} className={cn("mt-3.5", color)} />
              </a>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
