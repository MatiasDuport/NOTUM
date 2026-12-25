import { type FormEvent, type ReactNode, useEffect, useRef, useState } from "react";
import type { Lugar, PendienteVista } from "#shared/api.ts";
import { mostrarValores, nombreDe } from "../formato.ts";
import type { Contexto } from "../solicitud.ts";
import { EditorDato, ElegirPapel, esEntidad } from "./Dato.tsx";
import { Recorte } from "./Pagina.tsx";
import { Aviso, Boton, CAJA, Campo, cn, Fila, Pastilla, useAccion } from "./ui.tsx";

const clase = (p: PendienteVista) => p.id.slice(0, p.id.indexOf("/")) || p.id;

export const tituloDe = ({ vista }: Contexto, { archivo, pagina }: Lugar): string => {
  const a = vista.archivos.find((x) => x.id === archivo);
  return a?.documentos.find((d) => d.paginas.includes(pagina))?.nombre ?? a?.nombre ?? "Documento";
};

/** Las preguntas, de una en una, con su imagen. Al responder se pasa a la siguiente. */
export function Preguntas({ ctx, verDatos }: { ctx: Contexto; verDatos: () => void }) {
  const { pendientes } = ctx.vista;
  const [elegida, setElegida] = useState<string>();
  const posicion = useRef(0);
  const respondio = useRef(false);
  const encontrada = pendientes.findIndex((p) => p.id === elegida);
  // Si la que estaba abierta ya se resolvió, sigue la que quedó en su lugar.
  const i = encontrada >= 0 ? encontrada : Math.min(posicion.current, pendientes.length - 1);
  const p = pendientes[i];
  posicion.current = Math.max(0, i);
  useEffect(() => {
    if (p?.id !== elegida) setElegida(p?.id);
  }, [p?.id, elegida]);
  if (!p) return null;

  return (
    <div className="space-y-12">
      <article aria-labelledby="pregunta">
        <Una
          key={p.id}
          ctx={ctx}
          p={p}
          enfocar={respondio.current}
          alResponder={() => {
            respondio.current = true;
          }}
          verDatos={verDatos}
        />
      </article>
      {pendientes.length > 1 && (
        <details>
          <summary className="min-h-11 content-center text-suave underline decoration-1 underline-offset-4 hover:text-texto">
            Ver todas las preguntas
          </summary>
          <nav aria-label="Todas las preguntas" className="panel mt-3 max-w-3xl p-3">
            <ol>
              {pendientes.map((x) => (
                <li key={x.id}>
                  <button
                    type="button"
                    aria-current={x.id === p.id ? "step" : undefined}
                    onClick={() => {
                      respondio.current = true;
                      setElegida(x.id);
                    }}
                    className={cn(
                      "min-h-12 w-full rounded-2xl px-4 py-2.5 text-left hover:bg-alto",
                      x.id === p.id && "bg-alto/60 font-bold",
                    )}
                  >
                    {x.mensaje}
                    {x.efecto !== "bloquea" && (
                      <span className="block text-sm font-normal text-suave">
                        Aviso: no impide seguir si lo revisas
                      </span>
                    )}
                  </button>
                </li>
              ))}
            </ol>
          </nav>
        </details>
      )}
    </div>
  );
}

function Una({
  ctx,
  p,
  enfocar,
  alResponder,
  verDatos,
}: {
  ctx: Contexto;
  p: PendienteVista;
  enfocar: boolean;
  alResponder: () => void;
  verDatos: () => void;
}) {
  const titulo = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    // El campo o la única opción ya tomaron el foco; si no, queda en la pregunta para quien usa lector de pantalla.
    if (enfocar && !titulo.current?.closest("article")?.contains(document.activeElement))
      titulo.current?.focus();
  }, [enfocar]);
  const lugar = p.lugar;
  return (
    <div
      className={cn(
        "grid grid-cols-[minmax(0,1fr)] gap-x-16 gap-y-8",
        lugar ? "lg:grid-cols-2" : "max-w-3xl",
      )}
    >
      <div className="space-y-7">
        <div className="space-y-4">
          <p>
            <Pastilla tono="ambar">
              {ctx.vista.pendientes.length === 1
                ? "Última pregunta"
                : `Quedan ${ctx.vista.pendientes.length} preguntas`}
            </Pastilla>
          </p>
          <h1
            id="pregunta"
            ref={titulo}
            tabIndex={-1}
            className="text-[clamp(1.6rem,2.6vw,2.3rem)] leading-[1.14] font-black tracking-tight outline-none wrap-anywhere"
          >
            {p.mensaje}
          </h1>
        </div>
        <Respuesta ctx={ctx} p={p} enfocar={enfocar} alResponder={alResponder} verDatos={verDatos} />
        {p.fuente && <p className="text-sm text-suave">Fuente: {p.fuente}</p>}
      </div>
      {lugar && (
        <div className="max-lg:order-first lg:sticky lg:top-6 lg:self-start">
          <Recorte
            key={`${lugar.archivo}/${lugar.pagina}`}
            solicitud={ctx.vista.id}
            lugar={lugar}
            titulo={tituloDe(ctx, lugar)}
          />
        </div>
      )}
    </div>
  );
}

function Respuesta({
  ctx,
  p,
  enfocar,
  alResponder,
  verDatos,
}: {
  ctx: Contexto;
  p: PendienteVista;
  enfocar: boolean;
  alResponder: () => void;
  verDatos: () => void;
}) {
  const { vista, catalogo, solicitud } = ctx;
  const { ocupado, error, correr } = useAccion();
  const hacer = (fn: () => Promise<unknown>) => {
    alResponder();
    void correr(fn);
  };
  const revisado = (texto = "Ya lo revisé") => (
    <Boton
      ocupado={ocupado}
      onClick={() => hacer(() => solicitud.cambiar({ tipo: "cerrar", pendiente: p.id }))}
    >
      {texto}
    </Boton>
  );
  const conError = (hijos: ReactNode) => (
    <div className="space-y-3">
      {hijos}
      {error && <Aviso>{error}</Aviso>}
    </div>
  );
  const marcados = vista.actos.map((a) => a.id);

  switch (clase(p)) {
    case "dato":
      return (
        // El foco va en alGuardar y no aquí: la respuesta puede fallar.
        <div onClickCapture={alResponder} onKeyDownCapture={alResponder}>
          <EditorDato
            ctx={ctx}
            entidad={p.entidad ?? ""}
            campo={p.campo ?? ""}
            opciones={p.opciones ?? []}
            enfocar={enfocar}
          />
        </div>
      );
    case "confirmar":
      return <ConfirmarDocumento ctx={ctx} p={p} enfocar={enfocar} alResponder={alResponder} />;
    case "papeles": {
      const suyo = vista.actos.find((a) => a.id === p.acto);
      return conError(
        <>
          <Papeles ctx={ctx} acto={p.acto ?? ""} />
          <Boton
            variante="principal"
            ocupado={ocupado}
            disabled={!suyo}
            onClick={() => hacer(() => solicitud.cambiar({ tipo: "confirmar-papeles", acto: p.acto ?? "" }))}
          >
            Está bien
          </Boton>
        </>,
      );
    }
    case "papel":
    case "coincide":
      return conError(
        <>
          <ElegirPapel ctx={ctx} acto={p.acto ?? ""} papel={p.papel ?? ""} opciones={p.opciones} />
          {p.efecto !== "bloquea" && revisado()}
        </>,
      );
    case "sugiere": {
      const marcado = marcados.includes(p.acto ?? "");
      const disponible = p.acto !== undefined && p.acto in catalogo.papeles;
      return conError(
        <div className="flex flex-wrap gap-2">
          {marcado ? (
            <Boton variante="principal" onClick={verDatos}>
              Ver quién es quién
            </Boton>
          ) : (
            disponible && (
              <Boton
                variante="principal"
                ocupado={ocupado}
                onClick={() =>
                  hacer(() => solicitud.cambiar({ tipo: "actos", actos: [...marcados, p.acto ?? ""] }))
                }
              >
                Marcar el acto
              </Boton>
            )
          )}
          {p.efecto !== "bloquea" && revisado("No hace falta")}
        </div>,
      );
    }
    case "acto":
      return p.acto && p.acto !== marcados[0]
        ? conError(
            <Boton
              variante="principal"
              ocupado={ocupado}
              onClick={() =>
                hacer(() =>
                  solicitud.cambiar({ tipo: "actos", actos: marcados.filter((id) => id !== p.acto) }),
                )
              }
            >
              Quitar el acto
            </Boton>,
          )
        : null;
    case "requisito":
      return conError(
        <div className="space-y-3 text-sm">
          {p.efecto !== "advierte" && (
            <p className="text-suave">Cárgalo en Documentos y NOTUM lo toma solo.</p>
          )}
          {p.efecto === "constancia" && revisado("No lo tengo: dejar constancia")}
          {p.efecto === "advierte" && revisado()}
        </div>,
      );
    case "archivo": {
      const archivo = vista.archivos.find((a) => p.id === `archivo/${a.id}`);
      return archivo ? <LlenarArchivo ctx={ctx} archivo={archivo.id} /> : null;
    }
    case "sin-revision":
      return conError(
        <div className="flex flex-wrap gap-2">
          <Boton variante="principal" ocupado={ocupado} onClick={() => hacer(solicitud.reintentar)}>
            Reintentar
          </Boton>
          {revisado("Seguir sin ella")}
        </div>,
      );
    case "otro":
      return conError(
        <>
          <p className="text-sm text-suave">Si sabes qué es, elígelo en la lista de Documentos.</p>
          {revisado("No hace falta")}
        </>,
      );
    default:
      return conError(
        <div className="flex flex-wrap gap-2">
          {revisado()}
          <Boton variante="suave" onClick={verDatos}>
            Corregir un dato
          </Boton>
        </div>,
      );
  }
}

type Dato = NonNullable<PendienteVista["datos"]>[number];
/** Todo lo leído de un documento, para darlo por bueno de una vez. */
function ConfirmarDocumento({
  ctx,
  p,
  enfocar,
  alResponder,
}: {
  ctx: Contexto;
  p: PendienteVista;
  enfocar: boolean;
  alResponder: () => void;
}) {
  const { vista, catalogo, solicitud } = ctx;
  const { ocupado, error, correr } = useAccion();
  const [corrige, setCorrige] = useState<string>();
  const alternar = (k: string) => setCorrige(corrige === k ? undefined : k);
  const grupos = [...Map.groupBy(p.datos ?? [], (d) => d.entidad)];
  // Anotaciones, títulos y personas de quienes solo consta quiénes son: un renglón cada uno.
  const enUnRenglon = ([entidad, datos]: (typeof grupos)[number]) =>
    /^(anotacion|titulo):/.test(entidad) ||
    (entidad.startsWith("persona:") &&
      grupos.length > 1 &&
      datos.every((d) => /\.(nombre|numero)$/.test(d.campo)));
  const editor = (entidad: string, d: Dato) => (
    <EditorDato
      ctx={ctx}
      entidad={entidad}
      campo={d.campo}
      actuales={d.valores}
      enfocar
      alGuardar={() => setCorrige(undefined)}
    />
  );
  const valorDe = (d: Dato) => mostrarValores(d.campo, d.valores, catalogo, vista);
  const nombreCampo = (d: Dato) => catalogo.campos[d.campo]?.nombre ?? d.campo;
  return (
    <div className="space-y-4">
      {grupos
        .filter((g) => !enUnRenglon(g))
        .map(([entidad, datos]) => (
          <div key={entidad}>
            {entidad !== "negocio" && (
              <h3 className="mb-1 text-lg font-extrabold">{nombreDe(entidad, vista)}</h3>
            )}
            <ul>
              {datos.map((d) => {
                const k = `${entidad} ${d.campo}`;
                return (
                  <Fila
                    key={k}
                    nombre={nombreCampo(d)}
                    valor={valorDe(d)}
                    boton="Corregir"
                    abierta={corrige === k}
                    alPulsar={() => alternar(k)}
                  >
                    {editor(entidad, d)}
                  </Fila>
                );
              })}
            </ul>
          </div>
        ))}
      <ul className="empty:hidden">
        {grupos.filter(enUnRenglon).map(([entidad, datos]) => {
          const suyo = (campo: string) => datos.find((d) => d.campo === campo && d.valores.length);
          const anotacion = suyo("anotacion.numero");
          const resto = datos.filter(
            (d) => d.valores.length && !/\.(numero|nombre|fecha|codigo)$/.test(d.campo),
          );
          const especie = ["anotacion.codigo", "anotacion.nombre"].flatMap((c) => suyo(c)?.valores ?? []);
          return (
            <Fila
              key={entidad}
              nombre={
                anotacion
                  ? `Anotación ${anotacion.valores[0]}`
                  : entidad.startsWith("titulo:")
                    ? "Título"
                    : "Persona"
              }
              valor={(anotacion
                ? [
                    especie.join(" "),
                    ...resto.map((d) => {
                      const valor = valorDe(d);
                      const que = nombreCampo(d).replace(/ de la anotación$/, "");
                      return valor.startsWith(que) ? valor : `${que}: ${valor}`;
                    }),
                  ]
                : [nombreDe(entidad, vista).replace(/^Título /, ""), ...resto.map(valorDe)]
              )
                .filter(Boolean)
                .join("\n")}
              boton="Corregir"
              abierta={(corrige ?? "").startsWith(`${entidad} `)}
              alPulsar={() => setCorrige(corrige?.startsWith(`${entidad} `) ? undefined : `${entidad} `)}
            >
              <ul className="border-linea border-l-2 pl-5">
                {datos.map((d) => {
                  const k = `${entidad} ${d.campo}`;
                  return (
                    <Fila
                      key={k}
                      nombre={nombreCampo(d)}
                      valor={valorDe(d)}
                      boton="Corregir"
                      abierta={corrige === k}
                      alPulsar={() => setCorrige(corrige === k ? `${entidad} ` : k)}
                    >
                      {editor(entidad, d)}
                    </Fila>
                  );
                })}
              </ul>
            </Fila>
          );
        })}
      </ul>
      <Boton
        variante="principal"
        ocupado={ocupado}
        autoFocus={enfocar}
        onClick={() => {
          alResponder();
          void correr(() => solicitud.cambiar({ tipo: "confirmar", documento: p.documento ?? "" }));
        }}
      >
        Todo está bien
      </Boton>
      {error && <Aviso>{error}</Aviso>}
    </div>
  );
}

/** Un archivo que Claude no pudo leer: se reintenta o se escriben sus datos. */
function LlenarArchivo({ ctx, archivo }: { ctx: Contexto; archivo: string }) {
  const { catalogo, solicitud } = ctx;
  const [como, setComo] = useState("");
  const { ocupado, error, correr } = useAccion();
  const campos = (catalogo.documentos[como]?.campos ?? []).filter((c) => {
    const def = catalogo.campos[c];
    return def && !def.multiple && !esEntidad(def.tipo);
  });
  const enviar = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const datos = Object.fromEntries(
      [...new FormData(e.currentTarget)].flatMap(([k, v]) =>
        k !== "como" && String(v).trim() ? [[k, String(v).trim()]] : [],
      ),
    );
    void correr(() => solicitud.cambiar({ tipo: "llenar", archivo, como, datos }));
  };
  return (
    <form onSubmit={enviar} className="space-y-3">
      <Boton ocupado={ocupado} onClick={() => correr(solicitud.reintentar)}>
        Reintentar la lectura
      </Boton>
      <label className="block text-suave">
        O escribe sus datos. ¿Qué documento es?
        <select
          name="como"
          value={como}
          onChange={(e) => setComo(e.target.value)}
          className={cn(CAJA, "mt-1.5")}
        >
          <option value="">Elige uno</option>
          {Object.entries(catalogo.documentos).map(([id, d]) => (
            <option key={id} value={id}>
              {d.nombre}
            </option>
          ))}
        </select>
      </label>
      {campos.map((c) => {
        const def = catalogo.campos[c];
        return (
          <Campo
            key={c}
            etiqueta={def?.nombre ?? c}
            name={c}
            type={def?.tipo === "fecha" ? "date" : "text"}
          />
        );
      })}
      {como && (
        <Boton type="submit" variante="principal" ocupado={ocupado}>
          Usar estos datos
        </Boton>
      )}
      {error && <Aviso>{error}</Aviso>}
    </form>
  );
}

/** Quién es quién en un acto. */
export function Papeles({ ctx, acto }: { ctx: Contexto; acto: string }) {
  const { vista, catalogo } = ctx;
  const [cambia, setCambia] = useState<string>();
  const suyo = vista.actos.find((a) => a.id === acto);
  return (
    <ul>
      {Object.entries(catalogo.papeles[acto] ?? {}).map(([papel, def]) => (
        <Fila
          key={papel}
          nombre={def.etiqueta}
          valor={
            <>
              {(suyo?.papeles[papel] ?? []).map((id) => nombreDe(id, vista)).join("; ") || "Sin decir"}
              {suyo?.aMano.includes(papel) && (
                <span className="block text-suave">Lo decidió una persona</span>
              )}
            </>
          }
          boton="Cambiar"
          abierta={cambia === papel}
          alPulsar={() => setCambia(cambia === papel ? undefined : papel)}
        >
          <ElegirPapel ctx={ctx} acto={acto} papel={papel} alGuardar={() => setCambia(undefined)} />
        </Fila>
      ))}
    </ul>
  );
}
