import { useEffect, useRef, useState } from "react";
import type { ArchivoVista } from "#shared/api.ts";
import { mensajeDe, subir } from "../api.ts";
import type { Contexto } from "../solicitud.ts";
import { Aviso, Boton, boton, cn, Flecha, H2, Pregunta, useAccion } from "./ui.tsx";

const TANDA = 12;
/** Con estos tipos, el iPhone entrega JPEG en vez de HEIC. */
const FOTOS = "image/jpeg,image/png";
type Foto = { id: string; archivo: File; url: string; borrosa?: boolean };
type Subida = { id: string; archivos: File[]; avance: number; error?: string };

const nombreDeTanda = (a: File[]) => (a.length === 1 ? (a[0]?.name ?? "") : `${a.length} fotos`);
const FOCO = "has-focus-visible:outline-3 has-focus-visible:outline-foco has-focus-visible:outline-offset-3";
const LECTURA: Record<ArchivoVista["estado"], string> = {
  "en cola": "En espera",
  leyendo: "Leyendo",
  leido: "Leído",
  fallo: "No se pudo leer",
};
const FICHA = "flex min-h-64 min-w-0 flex-col gap-4 p-4 sm:p-5";

/** Los renglones de un documento. Mientras se lee, se escriben. */
const Renglones = ({ leyendo = false }: { leyendo?: boolean }) => (
  <span aria-hidden="true" className="block flex-1 space-y-2.5 pt-1">
    {[60, 100, 92, 74].map((ancho, i) => (
      <span
        key={ancho}
        className={cn("block h-0.5 bg-linea", leyendo && "escribe bg-raya")}
        style={{ width: `${ancho}%`, animationDelay: `${i * 0.18}s` }}
      />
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
      className="space-y-12"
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
          "hundido flex flex-wrap gap-x-10 gap-y-7 rounded-2xl border-2 border-raya border-dashed p-6 sm:p-8",
          completo ? "items-center justify-between" : "flex-col sm:min-h-64 sm:justify-between",
          // Al traer un archivo encima, la zona se vuelve papel.
          encima && "ficha border-foco",
        )}
      >
        <div className="space-y-3">
          <h2 id="cargar" className={cn(H2, !completo && "text-[clamp(1.6rem,2.4vw,2.1rem)]/[1.12]")}>
            {completo ? "¿Tienes algo más?" : "Suelta aquí las fotos y los PDF"}
          </h2>
          <p className="text-suave">
            {completo
              ? "Suéltalo aquí o elígelo."
              : "Todos juntos y en cualquier orden. NOTUM reconoce cada uno."}
          </p>
        </div>
        <div className="flex flex-wrap gap-3">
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
                    "ficha aspect-[4/5] w-full object-cover",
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

      <section aria-labelledby="cargados">
        <div className="mb-5 flex flex-wrap items-baseline justify-between gap-x-6">
          <h2 id="cargados" className={H2}>
            {faltan.length > 0 ? "Hacen falta estos documentos" : "Documentos cargados"}
          </h2>
          {vista.archivos.length > 0 && (
            <p className="text-suave">
              {vista.archivos.length === 1 ? "1 archivo" : `${vista.archivos.length} archivos`}
            </p>
          )}
        </div>
        {/* Cada espacio a guiones es un documento que falta; al cargarlo, pasa a ser papel. */}
        <ul className="grid grid-cols-[repeat(auto-fill,minmax(min(12.5rem,100%),1fr))] gap-6 max-sm:grid-cols-2 max-sm:gap-4">
          {faltan.map((r) => (
            <li
              key={`${r.id} ${r.de}`}
              className={cn(
                FICHA,
                "hundido min-h-48 justify-between rounded-lg border-2 border-raya border-dashed",
              )}
            >
              <span className="text-sm font-bold text-pregunta">Falta</span>
              <span className="text-lg leading-tight font-bold">
                {r.nombre}
                {r.de && ` de ${r.de}`}
              </span>
            </li>
          ))}
          {subidas.map((s) => (
            <li key={s.id} className={cn("ficha", FICHA)}>
              <span className="text-sm font-bold">{s.error ? "No se subió" : "Subiendo"}</span>
              <Renglones leyendo={!s.error} />
              <div className="min-w-0">
                <p className="truncate font-bold">{nombreDeTanda(s.archivos)}</p>
                {s.error ? (
                  <>
                    <p role="alert" className="text-sm text-mal">
                      {s.error}
                    </p>
                    <div className="flex flex-wrap gap-x-4">
                      <Boton variante="suave" className="px-0" onClick={() => enviar(s)}>
                        Reintentar
                      </Boton>
                      <Boton
                        variante="suave"
                        className="px-0"
                        onClick={() => setSubidas((x) => x.filter((y) => y.id !== s.id))}
                      >
                        Descartar
                      </Boton>
                    </div>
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
          {vista.archivos.map((a) => (
            <li key={a.id} className={cn("ficha", FICHA)}>
              <span
                className={cn(
                  "text-sm font-bold",
                  a.estado === "leido" ? "text-listo" : a.estado === "fallo" ? "text-pregunta" : "text-suave",
                )}
              >
                {LECTURA[a.estado]}
              </span>
              <Renglones leyendo={a.estado === "leyendo" || a.estado === "en cola"} />
              <div className="min-w-0">
                {a.estado === "leido" &&
                  a.documentos.map((d) => (
                    <label
                      key={d.id}
                      className="relative flex min-h-11 items-center justify-between gap-2 has-focus-visible:outline-3 has-focus-visible:outline-foco has-focus-visible:outline-offset-3"
                    >
                      <span className="sr-only">Qué documento es, página {d.paginas.join(", ")}</span>
                      {/* Un <select> no parte su texto en renglones: encima va invisible. */}
                      <span aria-hidden="true" className="min-w-0 font-bold leading-tight hyphens-auto">
                        {tipos.find(([id]) => id === d.tipo)?.[1].nombre ?? "Sin reconocer: no se usa"}
                      </span>
                      <Flecha />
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
                        className="absolute inset-0 size-full cursor-pointer opacity-0"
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
                    "mt-1 text-sm wrap-anywhere",
                    a.estado === "leido" ? "text-suave" : "font-bold",
                  )}
                >
                  {a.nombre}
                </p>
                <Boton
                  variante="suave"
                  className="-mb-2 px-0 text-sm"
                  onClick={() => setQuitar({ id: a.id, nombre: a.nombre })}
                >
                  Quitar
                  <span className="sr-only"> {a.nombre}</span>
                </Boton>
              </div>
            </li>
          ))}
        </ul>
        {ayudan.length > 0 && (
          <p className="mt-7 text-suave">
            Si los tienes, cárgalos también y ahorras preguntas:{" "}
            {ayudan.map((r) => r.nombre.toLowerCase()).join(", ")}.
          </p>
        )}
      </section>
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
