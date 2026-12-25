import { useEffect, useRef, useState } from "react";
import type { ArchivoVista } from "#shared/api.ts";
import { mensajeDe, subir } from "../api.ts";
import type { Contexto } from "../solicitud.ts";
import { Aviso, Boton, boton, cn, H2, Hojita, Pastilla, Pregunta, type Tono, useAccion } from "./ui.tsx";

const TANDA = 12;
/** Con estos tipos, el iPhone entrega JPEG en vez de HEIC. */
const FOTOS = "image/jpeg,image/png";
type Foto = { id: string; archivo: File; url: string; borrosa?: boolean };
type Subida = { id: string; archivos: File[]; avance: number; error?: string };

const nombreDeTanda = (a: File[]) => (a.length === 1 ? (a[0]?.name ?? "") : `${a.length} fotos`);
const FOCO = "has-focus-visible:outline-3 has-focus-visible:outline-foco has-focus-visible:outline-offset-3";
const LECTURA: Record<ArchivoVista["estado"], [string, Tono]> = {
  "en cola": ["En espera", "azul"],
  leyendo: ["Leyendo", "azul"],
  leido: ["Leído", "verde"],
  fallo: ["No se pudo leer", "ambar"],
};
const TARJETA = "flex min-h-23 items-center gap-4 rounded-[20px] px-5 py-4";

/** Tres hojas sueltas. */
const Hojas = () => (
  <span aria-hidden="true" className="relative block h-28 w-48">
    {[
      "left-3 top-3 -rotate-14 bg-[#dbe5ea]",
      "left-25 top-3 rotate-13 bg-[#e6edf1]",
      "left-14 top-0.5 bg-papel",
    ].map((c) => (
      <span
        key={c}
        className={cn(
          "absolute flex h-25 w-20 flex-col gap-2 rounded-lg px-3 py-4 shadow-[0_14px_26px_rgb(4_10_14/0.42)]",
          c,
        )}
      >
        <span className="h-[5px] w-3/5 rounded-full bg-[#2b4557]" />
        <span className="h-1 rounded-full bg-[#b4c3cc]" />
        <span className="h-1 rounded-full bg-[#b4c3cc]" />
        <span className="h-1 w-2/3 rounded-full bg-[#b4c3cc]" />
      </span>
    ))}
  </span>
);

/** Fotos y PDF, sin clasificarlos. Las fotos de la cámara se juntan y se leen como una tanda. */
export function Documentos({
  vista,
  catalogo,
  solicitud,
  completo,
  alPendiente,
}: Contexto & {
  /** Ya está todo lo que hace falta: la zona de carga se encoge. */
  completo: boolean;
  /** Hay fotos sin enviar o subidas a medias. */
  alPendiente: (pendiente: boolean) => void;
}) {
  const [fotos, setFotos] = useState<Foto[]>([]);
  const [subidas, setSubidas] = useState<Subida[]>([]);
  const [quitar, setQuitar] = useState<{ id: string; nombre: string }>();
  const { error, correr } = useAccion();
  const [encima, setEncima] = useState(false);
  const abiertas = useRef<Foto[]>([]);
  abiertas.current = fotos;
  useEffect(
    () => () => {
      for (const f of abiertas.current) URL.revokeObjectURL(f.url);
    },
    [],
  );
  const pendiente = fotos.length > 0 || subidas.length > 0;
  useEffect(() => alPendiente(pendiente), [alPendiente, pendiente]);
  useEffect(() => {
    if (!pendiente) return;
    const avisar = (e: BeforeUnloadEvent) => e.preventDefault();
    addEventListener("beforeunload", avisar);
    return () => removeEventListener("beforeunload", avisar);
  }, [pendiente]);

  const tomar = (nuevas: File[]) => {
    for (const archivo of nuevas) {
      const foto: Foto = { id: crypto.randomUUID(), archivo, url: URL.createObjectURL(archivo) };
      setFotos((f) => [...f, foto]);
      // Si no se puede medir, se lee igual.
      subir<{ borrosa: boolean }>("/nitidez", [archivo]).then(
        ({ borrosa }) => setFotos((f) => f.map((x) => (x.id === foto.id ? { ...x, borrosa } : x))),
        () => {},
      );
    }
  };
  const soltar = (ids: string[]) => {
    for (const f of fotos) if (ids.includes(f.id)) URL.revokeObjectURL(f.url);
    setFotos((f) => f.filter((x) => !ids.includes(x.id)));
  };

  const enviar = async ({ id, archivos }: Pick<Subida, "id" | "archivos">) => {
    const poner = (cambio: Partial<Subida>) =>
      setSubidas((s) => s.map((x) => (x.id === id ? { ...x, ...cambio } : x)));
    setSubidas((s) => [...s.filter((x) => x.id !== id), { id, archivos, avance: 0 }]);
    try {
      await subir(`/solicitudes/${vista.id}/archivos`, archivos, (avance) => poner({ avance }));
      await solicitud.recargar();
      setSubidas((s) => s.filter((x) => x.id !== id));
    } catch (e) {
      poner({ error: mensajeDe(e) });
    }
  };
  const agregar = (archivos: File[]) => void enviar({ id: crypto.randomUUID(), archivos });
  const elegir = (lista: File[]) => {
    const imagenes = lista.filter((f) => f.type.startsWith("image/"));
    for (const f of lista) if (!imagenes.includes(f)) agregar([f]);
    for (let i = 0; i < imagenes.length; i += TANDA) agregar(imagenes.slice(i, i + TANDA));
  };

  const faltan = vista.requisitos.filter((r) => r.efecto !== "apoya" && !r.aportado);
  const ayudan = vista.requisitos.filter((r) => r.efecto === "apoya" && !r.aportado);
  const tipos = Object.entries(catalogo.documentos).sort(([, a], [, b]) =>
    a.nombre.localeCompare(b.nombre, "es"),
  );

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: soltar archivos es un atajo; los botones hacen lo mismo.
    <div
      className="space-y-11"
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes("Files")) return;
        e.preventDefault();
        setEncima(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setEncima(false);
      }}
      onDrop={(e) => {
        if (!e.dataTransfer.files.length) return;
        e.preventDefault();
        setEncima(false);
        elegir([...e.dataTransfer.files]);
      }}
    >
      <section
        aria-labelledby="cargar"
        className={cn(
          "panel flex flex-wrap items-center gap-6 border-3 border-raya border-dashed p-6",
          completo ? "justify-between" : "flex-col text-center sm:py-12",
          encima && "border-foco bg-alto",
        )}
      >
        {!completo && <Hojas />}
        <div className="space-y-1.5">
          <h2 id="cargar" className={completo ? "font-bold" : H2}>
            {completo ? "¿Tienes algo más?" : "Suelta aquí las fotos y los PDF"}
          </h2>
          <p className="text-suave">
            {completo
              ? "Suéltalo aquí o elígelo."
              : "Todos juntos y en cualquier orden. NOTUM reconoce cada uno."}
          </p>
        </div>
        <div className="flex flex-wrap justify-center gap-3">
          <label className={cn(boton(completo ? "normal" : "principal"), "min-h-14", FOCO)}>
            Elegir archivos
            <input
              type="file"
              accept={`${FOTOS},application/pdf`}
              multiple
              className="sr-only"
              onChange={(e) => {
                elegir([...(e.target.files ?? [])]);
                e.target.value = "";
              }}
            />
          </label>
          <label className={cn(boton(), "min-h-14 px-7", FOCO)}>
            Tomar foto
            <input
              type="file"
              accept={FOTOS}
              capture="environment"
              className="sr-only"
              onChange={(e) => {
                tomar([...(e.target.files ?? [])]);
                e.target.value = "";
              }}
            />
          </label>
        </div>
      </section>

      {fotos.length > 0 && (
        <section aria-labelledby="fotos" className="space-y-5">
          <div>
            <h2 id="fotos" className={H2}>
              Una foto por cada hoja
            </h2>
            <p className="text-suave">En cualquier orden. NOTUM reconoce qué es cada una.</p>
          </div>
          <ul className="grid grid-cols-[repeat(auto-fill,minmax(6.5rem,1fr))] gap-4">
            {fotos.map((f, i) => (
              <li key={f.id}>
                <img
                  src={f.url}
                  alt={`Foto ${i + 1}`}
                  className={cn(
                    "aspect-[4/5] w-full rounded-lg bg-papel object-cover shadow-[4px_4px_0_#b4c2cb]",
                    f.borrosa && "ring-4 ring-pregunta",
                  )}
                />
                {f.borrosa && <p className="mt-2 text-sm text-pregunta">Se ve borrosa: repítela</p>}
                <Boton variante="suave" className="px-0" onClick={() => soltar([f.id])}>
                  Quitar
                  <span className="sr-only"> foto {i + 1}</span>
                </Boton>
              </li>
            ))}
          </ul>
          <Boton
            variante="principal"
            className="min-h-14 w-full sm:w-auto"
            onClick={() => {
              for (let i = 0; i < fotos.length; i += TANDA)
                agregar(fotos.slice(i, i + TANDA).map((f) => f.archivo));
              soltar(fotos.map((f) => f.id));
            }}
          >
            {fotos.length === 1 ? "Leer la foto" : `Leer ${fotos.length} fotos`}
          </Boton>
        </section>
      )}

      {faltan.length > 0 && (
        <section aria-labelledby="faltan" className="space-y-4">
          <h2 id="faltan" className={H2}>
            Hacen falta estos documentos
          </h2>
          <ul className="grid gap-3.5 md:grid-cols-2">
            {faltan.map((r) => (
              <li key={`${r.id} ${r.de}`} className={cn(TARJETA, "bg-hondo/60")}>
                <Hojita tono="gris" />
                <span className="min-w-0 flex-1 leading-snug font-bold">
                  {r.nombre}
                  {r.de && ` de ${r.de}`}
                </span>
                <Pastilla tono="gris">Falta</Pastilla>
              </li>
            ))}
          </ul>
        </section>
      )}
      {ayudan.length > 0 && (
        <p className="text-sm text-suave">
          Si los tienes, cárgalos también y ahorras preguntas:{" "}
          {ayudan.map((r) => r.nombre.toLowerCase()).join(", ")}.
        </p>
      )}

      {(subidas.length > 0 || vista.archivos.length > 0) && (
        <section aria-labelledby="cargados" className="space-y-4">
          <div className="flex flex-wrap items-baseline justify-between gap-x-6">
            <h2 id="cargados" className={H2}>
              Documentos cargados
            </h2>
            {vista.archivos.length > 0 && (
              <p className="text-sm text-suave">
                {vista.archivos.length === 1 ? "1 archivo" : `${vista.archivos.length} archivos`}
              </p>
            )}
          </div>
          <ul className="grid gap-3.5 md:grid-cols-2">
            {subidas.map((s) => (
              <li key={s.id} className={cn("panel", TARJETA)}>
                <Hojita tono="azul" />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-bold">{nombreDeTanda(s.archivos)}</p>
                  {s.error ? (
                    <>
                      <p role="alert" className="text-sm text-mal">
                        {s.error}
                      </p>
                      <Boton variante="suave" className="pl-0" onClick={() => enviar(s)}>
                        Reintentar
                      </Boton>
                      <Boton
                        variante="suave"
                        onClick={() => setSubidas((x) => x.filter((y) => y.id !== s.id))}
                      >
                        Descartar
                      </Boton>
                    </>
                  ) : (
                    <progress
                      value={s.avance}
                      aria-label={`Subiendo ${nombreDeTanda(s.archivos)}`}
                      className="mt-2 h-1.5 w-full accent-foco"
                    />
                  )}
                </div>
              </li>
            ))}
            {vista.archivos.map((a) => {
              const [estado, tono] = LECTURA[a.estado];
              return (
                <li key={a.id} className={cn("panel", TARJETA)}>
                  <Hojita tono={tono} />
                  <div className="min-w-0 flex-1">
                    {a.estado === "leido" &&
                      a.documentos.map((d) => (
                        <label key={d.id} className="block">
                          <span className="sr-only">Qué documento es, página {d.paginas.join(", ")}</span>
                          <select
                            value={d.tipo}
                            onChange={(e) =>
                              void correr(() =>
                                solicitud.cambiar({
                                  tipo: "clasificar",
                                  documento: d.id,
                                  como: e.target.value,
                                }),
                              )
                            }
                            className="-ml-1 min-h-11 w-full truncate rounded-lg bg-panel font-bold"
                          >
                            {tipos.map(([id, t]) => (
                              <option key={id} value={id}>
                                {t.nombre}
                              </option>
                            ))}
                            <option value="otro">Sin reconocer: no se usa</option>
                          </select>
                        </label>
                      ))}
                    <p
                      className={cn(
                        "text-sm wrap-anywhere",
                        a.estado === "leido" ? "text-suave" : "font-bold",
                      )}
                    >
                      {a.nombre}
                    </p>
                  </div>
                  <div className="flex shrink-0 flex-col items-end">
                    <Pastilla tono={tono}>{estado}</Pastilla>
                    <Boton
                      variante="suave"
                      className="-mr-1.5 -mb-2 text-sm"
                      onClick={() => setQuitar({ id: a.id, nombre: a.nombre })}
                    >
                      Quitar
                      <span className="sr-only"> {a.nombre}</span>
                    </Boton>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      )}
      {error && <Aviso>{error}</Aviso>}
      {quitar && (
        <Pregunta
          titulo="Quitar el archivo"
          boton="Quitar archivo"
          alCerrar={() => setQuitar(undefined)}
          alConfirmar={() => solicitud.quitarArchivo(quitar.id)}
        >
          <p>
            Se borra {quitar.nombre} con los datos que salieron de él. Lo que falte después se vuelve a
            preguntar.
          </p>
        </Pregunta>
      )}
    </div>
  );
}
