import { Command } from "cmdk";
import { Popover } from "radix-ui";
import { useState } from "react";
import type { CatalogoVista } from "#shared/api.ts";
import { pierdeTrabajo, puntaje, sePuede, tipoDe, validos } from "../actos.ts";
import type { Contexto } from "../solicitud.ts";
import { Aviso, Boton, boton, cn, H1, Pregunta, useAccion } from "./ui.tsx";

/** Cambia el tipo de minuta, con buscador y categorías. */
function TipoDeMinuta({
  catalogo,
  actual,
  alElegir,
}: {
  catalogo: CatalogoVista;
  actual?: string | undefined;
  /** El tipo y, si se eligió una combinación, sus actos. */
  alElegir: (actos: string[]) => void;
}) {
  const [abierto, setAbierto] = useState(false);
  const elegir = (actos: string[]) => {
    setAbierto(false);
    alElegir(actos);
  };
  const nombre = (tipo: string, id: string) =>
    [...catalogo.tipos, ...(tipoDe(catalogo, tipo)?.admite ?? [])].find((a) => a.id === id)?.nombre ?? id;
  const familias = [...new Set(catalogo.tipos.map((t) => t.familia))];
  const grupo =
    "[&_[cmdk-group-heading]]:px-3 [&_[cmdk-group-heading]]:pt-3 [&_[cmdk-group-heading]]:pb-1 [&_[cmdk-group-heading]]:text-sm [&_[cmdk-group-heading]]:text-suave";
  const opcion =
    "flex min-h-10 cursor-pointer items-center justify-between gap-3 rounded-xl px-3 py-1.5 data-[selected=true]:bg-alto data-[disabled=true]:cursor-default data-[disabled=true]:text-suave";
  return (
    <Popover.Root open={abierto} onOpenChange={setAbierto}>
      <Popover.Trigger className={boton("suave")}>
        <span className="sr-only">Tipo de minuta: {actual && nombre(actual, actual)}. </span>
        Cambiar la minuta
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          align="start"
          sideOffset={4}
          className="panel z-10 w-[min(36rem,calc(100vw-2.5rem))] overflow-hidden"
        >
          <Command label="Tipo de minuta" filter={puntaje}>
            <Command.Input
              placeholder="Busca: venta, hipoteca, poder…"
              className="w-full border-b border-linea bg-transparent px-5 py-4 text-base outline-none placeholder:text-suave"
            />
            <Command.List className="max-h-[min(24rem,60dvh)] overflow-y-auto p-2">
              <Command.Empty className="px-3 py-6 text-sm text-suave">
                Ningún tipo de minuta coincide. Prueba con otra palabra.
              </Command.Empty>
              {catalogo.frecuentes.length > 0 && (
                <Command.Group heading="Las que más usas" className={grupo}>
                  {catalogo.frecuentes.map(([tipo = "", ...otros]) => {
                    const texto = [tipo, ...otros].map((id) => nombre(tipo, id)).join(" + ");
                    return (
                      <Command.Item
                        key={texto}
                        value={`frecuente ${texto}`}
                        keywords={["", texto]}
                        onSelect={() => elegir([tipo, ...otros])}
                        className={opcion}
                      >
                        {texto}
                      </Command.Item>
                    );
                  })}
                </Command.Group>
              )}
              {familias.map((f) => (
                <Command.Group key={f} heading={f} className={grupo}>
                  {catalogo.tipos
                    .filter((t) => t.familia === f)
                    .map((t) => (
                      <Command.Item
                        key={t.id}
                        value={t.id}
                        keywords={[t.familia, t.nombre, ...t.sinonimos]}
                        disabled={!t.disponible}
                        onSelect={() => elegir([t.id])}
                        className={opcion}
                      >
                        {t.nombre}
                        {!t.disponible && <span className="shrink-0 text-sm">No disponible</span>}
                      </Command.Item>
                    ))}
                </Command.Group>
              ))}
            </Command.List>
          </Command>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

/** El tipo y los actos de una solicitud. Cada cambio se guarda solo. */
export function Actos({ vista, catalogo, solicitud }: Contexto) {
  const { error, ocupado, correr } = useAccion();
  const [quitados, setQuitados] = useState<string>();
  const [porConfirmar, setPorConfirmar] = useState<string[]>();
  const [agregando, setAgregando] = useState(false);
  const marcados = vista.actos.map((a) => a.id);
  const tipo = tipoDe(catalogo, marcados[0]);
  const sugeridos = new Set(
    vista.pendientes.flatMap((p) => (p.id.startsWith("sugiere/") && p.acto ? [p.acto] : [])),
  );
  const nombre = (id: string) =>
    tipo?.admite.find((a) => a.id === id)?.nombre ?? tipoDe(catalogo, id)?.nombre ?? id;

  const admite = (tipo?.admite ?? []).filter((a) => a.disponible || marcados.includes(a.id));
  const visibles = admite.filter((a) => agregando || marcados.includes(a.id) || sugeridos.has(a.id));
  const agregables = admite.some((a) => !marcados.includes(a.id));

  const alternar = (id: string) =>
    tipo
      ? validos(tipo, marcados.includes(id) ? marcados.filter((x) => x !== id) : [...marcados, id])
      : marcados;
  const guardar = (actos: string[]) => correr(() => solicitud.cambiar({ tipo: "actos", actos }));
  const proponer = (actos: string[]) => {
    const fuera = marcados.filter((id) => !actos.includes(id));
    if (pierdeTrabajo(vista, fuera)) setPorConfirmar(actos);
    else void guardar(actos);
  };

  return (
    <section aria-labelledby="tipo" className="space-y-4">
      <h1 id="tipo" className={H1}>
        {tipo?.nombre ?? "Elige el tipo de minuta"}
      </h1>
      <fieldset disabled={ocupado} className="flex flex-wrap items-center gap-2.5">
        <legend className="sr-only">Actos de esta minuta</legend>
        {visibles.map((a) => {
          const marcado = marcados.includes(a.id);
          const puede = sePuede(a, marcados);
          const nota =
            !puede && a.solo_con
              ? `Se marca junto a ${a.solo_con.map(nombre).join(" o ")}`
              : !marcado && sugeridos.has(a.id)
                ? "Los documentos indican que hace falta"
                : undefined;
          return (
            <label
              key={a.id}
              className={cn(
                "chip relative flex min-h-12 max-w-full items-center gap-2.5 rounded-2xl border-2 border-transparent px-4 py-2",
                "has-focus-visible:outline-3 has-focus-visible:outline-foco has-focus-visible:outline-offset-3",
                marcado && "border-listo bg-verde",
                !marcado && !puede && "opacity-70",
              )}
            >
              <input
                type="checkbox"
                className="absolute inset-0 size-full cursor-pointer opacity-0"
                checked={marcado}
                // Uno marcado siempre se puede quitar.
                disabled={!marcado && !puede}
                onChange={() => proponer(alternar(a.id))}
              />
              <svg
                viewBox="0 0 16 16"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.6"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="size-4 shrink-0"
                aria-hidden="true"
              >
                <path d={marcado ? "M2 8.5l4 4 8-9" : "M8 2v12M2 8h12"} />
              </svg>
              <span>
                {a.nombre}
                {nota && (
                  <span className={cn("block text-sm", puede ? "text-pregunta" : "text-suave")}>{nota}</span>
                )}
              </span>
            </label>
          );
        })}
        {agregables && (
          <Boton
            variante={agregando ? "principal" : "normal"}
            className="min-h-12 px-5 font-bold"
            aria-expanded={agregando}
            onClick={() => setAgregando(!agregando)}
          >
            {agregando ? "Listo" : "Agregar otro acto"}
          </Boton>
        )}
        <TipoDeMinuta
          catalogo={catalogo}
          actual={marcados[0]}
          alElegir={([nuevo = "", ...combinados]) => {
            const t = tipoDe(catalogo, nuevo);
            if (!t) return;
            const [, ...previos] = marcados;
            const actos = validos(t, [...previos, ...combinados]);
            const fuera = previos.filter((id) => id !== nuevo && !actos.includes(id));
            setQuitados(
              fuera.length ? `${fuera.map(nombre).join(", ")}: la nueva minuta no lo admite.` : undefined,
            );
            proponer(actos);
          }}
        />
      </fieldset>
      {quitados && !porConfirmar && <Aviso tono="pregunta">Se desmarcó {quitados}</Aviso>}
      {error && <Aviso>{error}</Aviso>}
      {porConfirmar && (
        <Pregunta
          titulo="Hay cambios hechos a mano"
          boton="Cambiar los actos"
          alCerrar={() => setPorConfirmar(undefined)}
          alConfirmar={() => solicitud.cambiar({ tipo: "actos", actos: porConfirmar })}
        >
          <p>
            Vas a quitar{" "}
            {marcados
              .filter((id) => !porConfirmar.includes(id))
              .map(nombre)
              .join(", ")}
            , con sus cláusulas editadas y las personas que elegiste. Los documentos y los datos leídos se
            conservan.
          </p>
        </Pregunta>
      )}
    </section>
  );
}
