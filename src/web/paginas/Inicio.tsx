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
  Hojita,
  Pastilla,
  type Tono,
  useAccion,
  useCarga,
} from "../componentes/ui.tsx";
import { cuando } from "../formato.ts";
import { enlace, ir } from "../ruta.ts";

const ESTADO: Record<ResumenSolicitud["estado"], [string, Tono]> = {
  borrador: ["Sin documentos", "gris"],
  leyendo: ["Leyendo", "azul"],
  "con preguntas": ["Con preguntas", "ambar"],
  lista: ["Lista", "verde"],
};
const POCAS = 6;
const FILA =
  "flex w-full flex-wrap items-center justify-between gap-x-6 gap-y-0.5 rounded-2xl px-4 text-left";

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
    <main className="mx-auto max-w-4xl space-y-14 px-5 pt-[clamp(1rem,4vw,3.5rem)] pb-24 sm:px-8">
      <section aria-labelledby="empezar" className="space-y-7">
        <h1 id="empezar" className={H1}>
          ¿Qué minuta vas a hacer?
        </h1>
        <form onSubmit={enviar} className="relative">
          <svg
            viewBox="0 0 26 26"
            fill="none"
            stroke="currentColor"
            strokeWidth="3"
            strokeLinecap="round"
            aria-hidden="true"
            className="absolute top-1/2 left-6 size-6 -translate-y-1/2 text-[#2b4557]"
          >
            <circle cx="11" cy="11" r="8" />
            <path d="M17 17l6 6" />
          </svg>
          <input
            type="search"
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            aria-label="Tipo de minuta, o persona o matrícula de una solicitud"
            placeholder="Tipo de minuta o cliente"
            className="campo h-[76px] w-full rounded-[22px] pr-5 pl-16 text-lg font-semibold shadow-[0_5px_0_#a3b6c2,0_26px_50px_rgb(4_10_14/0.45)]! sm:text-xl"
          />
        </form>
        {falla && <Aviso>{falla}</Aviso>}
        {catalogo &&
          (texto.trim() ? (
            encontrados.length > 0 && (
              <Tipos
                key={texto}
                titulo="Empezar una minuta"
                tipos={encontrados}
                pocas
                primero={primero?.id}
                ocupado={ocupado}
                alElegir={empezar}
              />
            )
          ) : (
            <Catalogo catalogo={catalogo} ocupado={ocupado} alElegir={empezar} />
          ))}
      </section>
      <Solicitudes texto={texto} />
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
    <>
      {catalogo.frecuentes.length > 0 && (
        <div className="space-y-3.5">
          <h2 className="text-suave">Las que más usas</h2>
          <ul className="grid grid-cols-[repeat(auto-fill,minmax(min(14rem,100%),1fr))] gap-5">
            {catalogo.frecuentes.map(([tipo = "", ...otros]) => {
              const t = tipoDe(catalogo, tipo);
              const nombres = otros.map((id) => t?.admite.find((a) => a.id === id)?.nombre ?? id);
              return (
                <li key={[tipo, ...otros].join()} className="grid">
                  <button
                    type="button"
                    disabled={ocupado}
                    onClick={() => alElegir([tipo, ...otros])}
                    className="flex min-h-28 flex-col justify-between gap-5 rounded-[10px] bg-papel px-5 pt-5 pb-6 text-left text-tinta shadow-[6px_6px_0_-1px_#c3d0d8,0_22px_36px_rgb(4_10_14/0.4)] motion-safe:transition-transform duration-200 hover:-translate-y-1.5 disabled:opacity-60 sm:min-h-36"
                  >
                    <span>
                      <span className="block text-lg leading-tight font-extrabold">{t?.nombre ?? tipo}</span>
                      {nombres.map((n) => (
                        <span key={n} className="mt-1 block text-sm leading-snug text-[#4f5d68]">
                          más {n.toLowerCase()}
                        </span>
                      ))}
                    </span>
                    <span aria-hidden="true" className="w-full space-y-2 text-[#b4c3cc]">
                      <span className="guiones block h-1!" />
                      <span className="guiones block h-1! w-3/5" />
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
          <Boton aria-expanded={todas} className="mt-3 font-bold" onClick={() => setTodas(!todas)}>
            {todas ? "Cerrar la lista" : `Ver las ${disponibles} minutas`}
          </Boton>
        </div>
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
          <div className="panel px-3 pt-5 pb-3">
            <h2 className="mx-4 mb-1.5 text-sm font-semibold text-suave">Elige una categoría</h2>
            <ul className="grid sm:grid-cols-2">
              {familias.map(([nombre, suyos]) => (
                <li key={nombre}>
                  <button
                    type="button"
                    onClick={() => setFamilia(nombre)}
                    className={cn(FILA, "min-h-14 flex-nowrap hover:bg-alto")}
                  >
                    <span className="font-bold">{nombre}</span>
                    <span className="text-sm text-suave">{suyos.filter((t) => t.disponible).length}</span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ))}
    </>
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
    <div className="panel px-3 pt-5 pb-3">
      <div className="mx-4 mb-1.5 flex flex-wrap items-center justify-between gap-x-5">
        <h2 className="text-sm font-semibold text-suave">{titulo}</h2>
        {alVolver && (
          <Boton variante="suave" className="-mr-1.5" onClick={alVolver}>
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
                className={cn(FILA, "min-h-14 py-1.5 hover:bg-alto", t.id === primero && "bg-alto/60")}
              >
                <span className="font-bold">{t.nombre}</span>
                {pocas && <span className="text-sm text-suave">{t.familia}</span>}
              </button>
            ) : (
              <div className={cn(FILA, "my-1.5 bg-hondo/50 py-3 text-suave")}>
                <span className="min-w-0 flex-1 basis-72">
                  <span className="block font-bold">{t.nombre}</span>
                  <span className="block text-sm">{porQueNo(t)}</span>
                </span>
                <Pastilla tono="gris">No disponible</Pastilla>
              </div>
            )}
          </li>
        ))}
      </ul>
      {quedan > 0 && (
        <Boton variante="suave" className="mx-2.5 min-h-12" onClick={() => setMas(true)}>
          {pocas ? `Ver ${quedan} más` : "Ver las que no se pueden hacer y por qué"}
        </Boton>
      )}
    </div>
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
    <section aria-labelledby="solicitudes" className="panel px-3 pt-6 pb-3">
      <h2 id="solicitudes" className={cn(H2, "mx-4 mb-2.5")}>
        Solicitudes
      </h2>
      {error && <Aviso>{error}</Aviso>}
      {lista?.length === 0 && (
        <p className="mx-4 mb-4 text-suave">
          {texto
            ? "Ninguna solicitud coincide. Prueba con otro nombre o con la matrícula."
            : "Todavía no hay solicitudes. Elige arriba la minuta que vas a hacer."}
        </p>
      )}
      <ul className="empty:hidden">
        {lista?.map((s) => {
          const [estado, tono] = ESTADO[s.estado];
          return (
            <li key={s.id}>
              <a
                {...enlace(`/solicitudes/${s.id}`)}
                className="flex items-center gap-5 rounded-[18px] px-4 py-3.5 hover:bg-alto/70"
              >
                <Hojita tono={tono} />
                <span className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-x-5 gap-y-2">
                  <span className="min-w-0 flex-1 basis-64">
                    <span className="block text-lg leading-snug font-bold wrap-anywhere">
                      {s.titulo || "Sin datos todavía"}
                    </span>
                    <span className="block text-sm text-suave">{s.minuta}</span>
                    {s.seBorraEn !== undefined && (
                      <span className="block text-sm text-pregunta">
                        {s.seBorraEn === 0
                          ? "Se borra hoy. Descarga la minuta si la necesitas."
                          : `Se borra en ${s.seBorraEn === 1 ? "1 día" : `${s.seBorraEn} días`}. Descarga la minuta si la necesitas.`}
                      </span>
                    )}
                  </span>
                  <span className="flex items-center gap-4 text-sm text-suave">
                    <span className="inline-block first-letter:uppercase">{cuando(s.actualizada)}</span>
                    <Pastilla tono={tono}>{estado}</Pastilla>
                  </span>
                </span>
              </a>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
