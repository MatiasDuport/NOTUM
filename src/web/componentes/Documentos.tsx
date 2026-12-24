import { useEffect, useRef, useState } from "react";
import { mensajeDe, subir } from "../api.ts";
import type { Contexto } from "../solicitud.ts";
import { Aviso, Boton, cn, Pregunta, useAccion } from "./ui.tsx";

const TANDA = 12;
/** Con estos tipos, el iPhone entrega JPEG en vez de HEIC. */
const FOTOS = "image/jpeg,image/png";
type Foto = { id: string; archivo: File; url: string; borrosa?: boolean };
type Subida = { id: string; archivos: File[]; avance: number; error?: string };

const nombreDeTanda = (a: File[]) => (a.length === 1 ? (a[0]?.name ?? "") : `${a.length} fotos`);
const icono =
  "border-linea bg-alto border hover:border-suave min-h-11 grid place-content-center rounded-md px-3 text-sm text-center has-focus-visible:outline-2 has-focus-visible:outline-accion has-focus-visible:outline-offset-2";

/** Fotos y PDF, sin clasificarlos. Las fotos de la cámara se juntan y se leen como una tanda. */
export function Documentos({ vista, catalogo, solicitud }: Contexto) {
  const [fotos, setFotos] = useState<Foto[]>([]);
  const [subidas, setSubidas] = useState<Subida[]>([]);
  const [quitar, setQuitar] = useState<{ id: string; nombre: string }>();
  const { error, correr } = useAccion();
  // En el teléfono, la lista entera dejaría las preguntas muy abajo.
  const [abiertos, setAbiertos] = useState(() => matchMedia("(min-width: 64rem)").matches);
  const abiertas = useRef<Foto[]>([]);
  abiertas.current = fotos;
  useEffect(
    () => () => {
      for (const f of abiertas.current) URL.revokeObjectURL(f.url);
    },
    [],
  );
  const pendiente = fotos.length > 0 || subidas.length > 0;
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

  const iniciales = vista.requisitos.filter((r) => r.efecto !== "apoya");
  const ayudan = vista.requisitos.filter((r) => r.efecto === "apoya" && !r.aportado);
  const tipos = Object.entries(catalogo.documentos).sort(([, a], [, b]) =>
    a.nombre.localeCompare(b.nombre, "es"),
  );

  return (
    <section aria-labelledby="documentos" className="space-y-4">
      <h2 id="documentos" className="font-semibold">
        Documentos
      </h2>
      {iniciales.length > 0 && (
        <ul className="space-y-1.5 text-sm">
          {iniciales.map((r) => (
            <li key={r.id} className="flex gap-2">
              <span aria-hidden="true" className={r.aportado ? "text-listo" : "text-suave"}>
                {r.aportado ? "✓" : "○"}
              </span>
              <span className={r.aportado ? "text-suave" : ""}>
                {r.nombre}
                {r.de && ` de ${r.de}`}
                <span className="sr-only">{r.aportado ? ": cargado" : ": falta"}</span>
              </span>
            </li>
          ))}
        </ul>
      )}
      {ayudan.length > 0 && (
        <p className="text-sm text-suave">
          Si los tienes, también ayudan: {ayudan.map((r) => r.nombre.toLowerCase()).join(", ")}.
        </p>
      )}

      <div className="grid grid-cols-2 gap-2">
        <label className={icono}>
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
        <label className={icono}>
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
      </div>

      {fotos.length > 0 && (
        <div className="space-y-3 rounded-md border border-linea p-3">
          <ul className="grid grid-cols-3 gap-2">
            {fotos.map((f, i) => (
              <li key={f.id} className="text-sm">
                <img
                  src={f.url}
                  alt={`Foto ${i + 1}`}
                  className={cn(
                    "aspect-square w-full rounded object-cover",
                    f.borrosa && "ring-2 ring-pregunta",
                  )}
                />
                {f.borrosa && <p className="mt-1 text-pregunta">Se ve borrosa: repítela</p>}
                <Boton variante="suave" className="px-0" onClick={() => soltar([f.id])}>
                  Quitar
                  <span className="sr-only"> foto {i + 1}</span>
                </Boton>
              </li>
            ))}
          </ul>
          <Boton
            variante="principal"
            className="w-full"
            onClick={() => {
              for (let i = 0; i < fotos.length; i += TANDA)
                agregar(fotos.slice(i, i + TANDA).map((f) => f.archivo));
              soltar(fotos.map((f) => f.id));
            }}
          >
            {fotos.length === 1 ? "Leer la foto" : `Leer ${fotos.length} fotos`}
          </Boton>
        </div>
      )}

      <ul className="space-y-2">
        {subidas.map((s) => (
          <li key={s.id} className="rounded-md border border-linea p-3 text-sm">
            <p className="truncate">{nombreDeTanda(s.archivos)}</p>
            {s.error ? (
              <>
                <p role="alert" className="mt-1 text-mal">
                  {s.error}
                </p>
                <Boton variante="suave" className="pl-0" onClick={() => enviar(s)}>
                  Reintentar
                </Boton>
                <Boton variante="suave" onClick={() => setSubidas((x) => x.filter((y) => y.id !== s.id))}>
                  Descartar
                </Boton>
              </>
            ) : (
              <progress
                value={s.avance}
                aria-label={`Subiendo ${nombreDeTanda(s.archivos)}`}
                className="mt-2 h-1.5 w-full accent-accion"
              />
            )}
          </li>
        ))}
      </ul>
      {vista.archivos.length > 0 && (
        <details open={abiertos} onToggle={(e) => setAbiertos(e.currentTarget.open)}>
          <summary className="mb-2 text-sm text-suave">
            {vista.archivos.length === 1 ? "1 archivo" : `${vista.archivos.length} archivos`}
          </summary>
          <ul className="space-y-2">
            {vista.archivos.map((a) => (
              <li key={a.id} className="rounded-md border border-linea p-3 text-sm">
                <div className="flex items-start justify-between gap-2">
                  <p className="min-w-0 break-words">{a.nombre}</p>
                  <Boton
                    variante="suave"
                    className="-my-1.5 shrink-0"
                    onClick={() => setQuitar({ id: a.id, nombre: a.nombre })}
                  >
                    Quitar
                    <span className="sr-only"> {a.nombre}</span>
                  </Boton>
                </div>
                {a.estado === "leido" ? (
                  a.documentos.map((d) => (
                    <label key={d.id} className="mt-1 flex items-center gap-2 text-suave">
                      <span className="sr-only">Qué documento es, página {d.paginas.join(", ")}</span>
                      <select
                        value={d.tipo}
                        onChange={(e) =>
                          void correr(() =>
                            solicitud.cambiar({ tipo: "clasificar", documento: d.id, como: e.target.value }),
                          )
                        }
                        className="min-h-8 min-w-0 flex-1 truncate rounded bg-panel"
                      >
                        {tipos.map(([id, t]) => (
                          <option key={id} value={id}>
                            {t.nombre}
                          </option>
                        ))}
                        <option value="otro">Sin reconocer: no se usa</option>
                      </select>
                    </label>
                  ))
                ) : (
                  <p className={a.estado === "fallo" ? "text-mal" : "text-suave"}>
                    {a.estado === "fallo"
                      ? "No se pudo leer"
                      : a.estado === "leyendo"
                        ? "Leyendo…"
                        : "En espera"}
                  </p>
                )}
              </li>
            ))}
          </ul>
        </details>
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
    </section>
  );
}
