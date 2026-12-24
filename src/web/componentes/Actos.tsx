import { Command } from "cmdk";
import { Popover } from "radix-ui";
import { useState } from "react";
import type { CatalogoVista } from "#shared/api.ts";
import { pierdeTrabajo, sePuede, tipoDe, validos } from "../actos.ts";
import type { Contexto } from "../solicitud.ts";
import { Aviso, CAJA, cn, Pregunta, useAccion } from "./ui.tsx";

const plano = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
/** Cada palabra escrita debe empezar alguna del acto. */
const coincide = (texto: string, busca: string) => {
  const suyas = plano(texto).split(/[^a-z0-9]+/);
  return plano(busca)
    .split(/\s+/)
    .every((b) => suyas.some((s) => s.startsWith(b)));
};
/** Va primero lo que coincide por su nombre y no solo por su categoría. */
const puntaje = (_: string, busca: string, [familia = "", ...claves]: string[] = []) =>
  coincide(claves.join(" "), busca) ? 1 : coincide([familia, ...claves].join(" "), busca) ? 0.5 : 0;

/** El menú para elegir el tipo de minuta, con buscador, categorías y lo que más usa la notaría. */
export function TipoDeMinuta({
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
    "flex min-h-10 cursor-pointer items-center justify-between gap-3 rounded px-3 py-1.5 text-sm data-[selected=true]:bg-linea data-[disabled=true]:cursor-default data-[disabled=true]:text-suave";
  return (
    <Popover.Root open={abierto} onOpenChange={setAbierto}>
      <Popover.Trigger className={cn(CAJA, "flex items-center justify-between gap-2 text-left")}>
        <span className="sr-only">Tipo de minuta:</span>
        <span className={actual ? "" : "text-suave"}>
          {actual ? nombre(actual, actual) : "Elige el tipo de minuta"}
        </span>
        <svg viewBox="0 0 12 12" className="size-3 shrink-0" aria-hidden="true">
          <path d="M2 4l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.5" />
        </svg>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          align="start"
          sideOffset={4}
          className="z-10 w-(--radix-popover-trigger-width) min-w-72 overflow-hidden rounded-lg border border-linea bg-alto"
        >
          <Command
            label="Tipo de minuta"
            filter={puntaje}
          >
            <Command.Input
              placeholder="Busca: venta, hipoteca, poder…"
              className="w-full border-b border-linea bg-transparent px-3 py-3 text-base outline-none placeholder:text-suave sm:text-sm"
            />
            <Command.List className="max-h-[min(24rem,60dvh)] overflow-y-auto p-1">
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
                        {!t.disponible && <span className="shrink-0 text-sm">Aún no disponible</span>}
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
  const marcados = vista.actos.map((a) => a.id);
  const tipo = tipoDe(catalogo, marcados[0]);
  const sugeridos = new Set(
    vista.pendientes.flatMap((p) => (p.id.startsWith("sugiere/") && p.acto ? [p.acto] : [])),
  );
  const nombre = (id: string) =>
    tipo?.admite.find((a) => a.id === id)?.nombre ?? tipoDe(catalogo, id)?.nombre ?? id;

  const guardar = (actos: string[]) => correr(() => solicitud.cambiar({ tipo: "actos", actos }));
  const proponer = (actos: string[]) => {
    const fuera = marcados.filter((id) => !actos.includes(id));
    if (pierdeTrabajo(vista, fuera)) setPorConfirmar(actos);
    else void guardar(actos);
  };

  return (
    <section aria-labelledby="tipo" className="space-y-3">
      <h2 id="tipo" className="font-semibold">
        Tipo de minuta
      </h2>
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
      {tipo && tipo.admite.length > 0 && (
        <fieldset disabled={ocupado}>
          <legend className="mb-1 text-sm text-suave">Actos de esta minuta</legend>
          {tipo.admite.map((a) => {
            const marcado = marcados.includes(a.id);
            const puede = sePuede(a, marcados);
            const falta = a.disponible
              ? !puede && a.solo_con
                ? `Se marca junto a ${a.solo_con.map(nombre).join(" o ")}`
                : undefined
              : "Aún no disponible";
            return (
              <label key={a.id} className="flex min-h-9 items-start gap-2.5 py-1.5 text-sm">
                <input
                  type="checkbox"
                  className="mt-0.5 size-4 accent-accion"
                  checked={marcado}
                  // Uno marcado siempre se puede quitar.
                  disabled={!marcado && !puede}
                  onChange={() =>
                    proponer(
                      validos(tipo, marcado ? marcados.filter((id) => id !== a.id) : [...marcados, a.id]),
                    )
                  }
                />
                <span className={marcado || puede ? "" : "text-suave"}>
                  {a.nombre}
                  {falta && <span className="block text-suave">{falta}</span>}
                  {!marcado && puede && sugeridos.has(a.id) && (
                    <span className="block text-pregunta">Los documentos indican que hace falta</span>
                  )}
                </span>
              </label>
            );
          })}
        </fieldset>
      )}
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
