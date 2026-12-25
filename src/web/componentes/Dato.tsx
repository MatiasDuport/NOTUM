import { type FormEvent, type KeyboardEvent, useId, useState } from "react";
import { normalizar, partir } from "#sdk/valores.ts";
import { mostrar, nombreDe } from "../formato.ts";
import type { Contexto } from "../solicitud.ts";
import { Aviso, Boton, CAJA, Campo, cn, useAccion } from "./ui.tsx";

const CASILLA =
  "chip flex min-h-14 cursor-pointer items-center gap-4 rounded-2xl px-5 py-2.5 has-checked:ring-2 has-checked:ring-current";

export const esEntidad = (tipo: string) => ["persona", "inmueble", "titulo"].includes(tipo);
const EJEMPLOS: Record<string, string> = {
  documento: "CC 1.234.567",
  persona: "CC 1.234.567 o NIT 900.123.456-7",
  matricula: "50C-123456",
  inmueble: "Matrícula: 50C-123456",
  dinero: "250.000.000",
  titulo: "1234 del 2015-03-10",
};
const sinRepetir = (e: KeyboardEvent) => {
  // Mantener oprimido Enter no debe responder la pregunta siguiente.
  if (e.key === "Enter" && e.repeat) e.preventDefault();
};

/** Elige entre lo leído o escribe otro valor. Sirve para responder una pregunta y para corregir un dato. */
export function EditorDato({
  ctx: { vista, catalogo, solicitud },
  entidad,
  campo,
  opciones = [],
  actuales = [],
  enfocar,
  alGuardar,
}: {
  ctx: Contexto;
  entidad: string;
  campo: string;
  opciones?: string[];
  actuales?: string[];
  enfocar?: boolean;
  alGuardar?: () => void;
}) {
  const def = catalogo.campos[campo];
  const id = useId();
  const { ocupado, error, setError, correr } = useAccion();
  const [marcados, setMarcados] = useState(actuales);
  const [escribe, setEscribe] = useState(false);
  const [texto, setTexto] = useState(def && !def.multiple && !esEntidad(def.tipo) ? (actuales[0] ?? "") : "");
  if (!def) return null;

  const responder = async (valores: string[]) => {
    if (await correr(() => solicitud.cambiar({ tipo: "responder", entidad, campo, valores }))) alGuardar?.();
  };
  const fijas = def.tipo === "booleano" ? ["true", "false"] : def.opciones;
  const delMismoTipo = esEntidad(def.tipo)
    ? vista.entidades.filter((e) => e.id.startsWith(`${def.tipo}:`)).map((e) => e.id)
    : [];
  // En un conflicto, cada opción de un campo de varios valores es una lista.
  const ofrecidas = [
    ...new Set([
      ...(fijas ?? (def.multiple ? opciones.flatMap(partir) : opciones)),
      ...delMismoTipo,
      ...(def.multiple ? actuales : []),
    ]),
  ];
  const enviar = (e: FormEvent) => {
    e.preventDefault();
    const otro = texto.trim();
    if (def.multiple && !marcados.length && !otro && !def.puedeFaltar) return setError("Di al menos uno.");
    void responder(def.multiple ? [...marcados, ...(otro ? [otro] : [])] : otro ? [otro] : []);
  };
  const largo =
    def.tipo === "literal" ||
    (def.tipo === "texto" && (texto.length > 80 || /linderos|forma_pago/.test(campo)));
  const comun = {
    id,
    value: texto,
    className: CAJA,
    autoFocus: escribe || (Boolean(enfocar) && ofrecidas.length === 0),
    required: !def.multiple,
    placeholder: EJEMPLOS[def.tipo],
  };

  // Con opciones a la vista, escribir otra es la excepción.
  const conCampo = def.multiple || (!fijas && (escribe || !ofrecidas.length));
  const noHay = def.puedeFaltar && (
    <Boton variante="suave" ocupado={ocupado} onClick={() => responder([])}>
      No hay
    </Boton>
  );
  const cortas = ofrecidas.every((o) => mostrar(def.tipo, o, vista).length < 12);

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: solo filtra la repetición de Enter.
    <div className="space-y-3" onKeyDown={sinRepetir}>
      {ofrecidas.length > 0 &&
        (def.multiple ? (
          <fieldset className="space-y-3">
            <legend className="sr-only">{def.nombre}</legend>
            {ofrecidas.map((o) => (
              <label key={o} className={CASILLA}>
                <input
                  type="checkbox"
                  className="size-5 shrink-0 accent-foco"
                  checked={marcados.includes(o)}
                  onChange={(e) =>
                    setMarcados(e.target.checked ? [...marcados, o] : marcados.filter((x) => x !== o))
                  }
                />
                {mostrar(def.tipo, o, vista)}
              </label>
            ))}
          </fieldset>
        ) : (
          <div className={cn("flex gap-3", cortas ? "flex-wrap" : "flex-col")}>
            {ofrecidas.map((o, i) => (
              <Boton
                key={o}
                ocupado={ocupado}
                // Con una sola lectura, Enter la confirma. Entre varias hay que elegir.
                autoFocus={Boolean(enfocar) && i === 0 && ofrecidas.length === 1}
                aria-pressed={actuales.includes(o)}
                className={cn(
                  "h-auto min-h-14 max-w-full justify-start px-6 py-3 text-left text-lg font-bold wrap-anywhere",
                  actuales.includes(o) && "ring-2 ring-current",
                )}
                onClick={() => responder([o])}
              >
                {mostrar(def.tipo, o, vista)}
              </Boton>
            ))}
          </div>
        ))}
      {conCampo && (
        <form onSubmit={enviar} className="flex flex-wrap items-end gap-3">
          <div className="min-w-56 flex-1">
            <label htmlFor={id} className="mb-1.5 block text-suave">
              {ofrecidas.length ? "Otro" : def.nombre}
            </label>
            {def.seRedacta && (
              <p className="mb-2 text-sm text-suave">
                Escribe el texto final, o una nota con todos los datos y pulsa "Redactar con IA". Revisa lo
                que devuelva antes de guardar.
              </p>
            )}
            {largo ? (
              <textarea
                {...comun}
                rows={6}
                onChange={(e) => setTexto(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey && !e.repeat && def.tipo !== "literal") {
                    e.preventDefault();
                    e.currentTarget.form?.requestSubmit();
                  }
                }}
              />
            ) : (
              <input
                {...comun}
                type={def.tipo === "fecha" ? "date" : "text"}
                inputMode={["dinero", "entero"].includes(def.tipo) ? "numeric" : undefined}
                onChange={(e) => setTexto(e.target.value)}
              />
            )}
          </div>
          <Boton
            type="submit"
            variante={ofrecidas.length && !def.multiple ? "normal" : "principal"}
            ocupado={ocupado}
          >
            Guardar
          </Boton>
          {def.seRedacta && (
            <Boton
              ocupado={ocupado}
              disabled={!texto.trim()}
              onClick={() => correr(async () => setTexto(await solicitud.redactar(campo, texto)))}
            >
              Redactar con IA
            </Boton>
          )}
          {noHay}
        </form>
      )}
      {!conCampo && !fijas && (
        <div className="flex flex-wrap gap-x-4">
          <Boton variante="suave" onClick={() => setEscribe(true)}>
            Es otra respuesta
          </Boton>
          {noHay}
        </div>
      )}
      {error && <Aviso>{error}</Aviso>}
    </div>
  );
}

const NUEVA: Record<string, { que: string; numero: [string, string]; dato: [string, string] }> = {
  persona: {
    que: "Agregar una persona",
    numero: ["Documento", "CC 1.234.567"],
    dato: ["Nombre completo", "persona.nombre"],
  },
  inmueble: {
    que: "Agregar un inmueble",
    numero: ["Matrícula inmobiliaria", "50C-123456"],
    dato: ["Dirección", "inmueble.direccion"],
  },
  titulo: {
    que: "Agregar un título",
    numero: ["Número", "1234"],
    dato: ["Notaría u oficina", "titulo.despacho"],
  },
};
/** Escribe a mano alguien o algo que ningún documento trae. */
export function NuevaEntidad({
  ctx,
  clase,
  alCrear,
}: {
  ctx: Contexto;
  clase: string;
  alCrear?: (id: string) => Promise<void>;
}) {
  const [abierta, setAbierta] = useState(false);
  const { ocupado, error, setError, correr } = useAccion();
  const def = NUEVA[clase];
  if (!def) return null;
  if (!abierta)
    return (
      <Boton variante="suave" onClick={() => setAbierta(true)}>
        {def.que}
      </Boton>
    );
  const crear = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const d = new FormData(e.currentTarget);
    const [numero, dato, fecha] = ["numero", "dato", "fecha"].map((k) => String(d.get(k) ?? ""));
    const tipo = clase === "persona" ? "documento" : clase === "inmueble" ? "matricula" : "numero";
    const n = normalizar(tipo, false, numero ?? "");
    if (!n || n === "?") return setError(`No se entiende "${numero}". Escríbelo así: ${def.numero[1]}.`);
    const id = `${clase}:${n}${clase === "titulo" ? `-${fecha}` : ""}`;
    void correr(async () => {
      await ctx.solicitud.cambiar({
        tipo: "responder",
        entidad: id,
        campo: def.dato[1],
        valores: [dato ?? ""],
      });
      await alCrear?.(id);
      setAbierta(false);
    });
  };
  return (
    <form onSubmit={crear} className="space-y-4 rounded-[20px] bg-hondo/60 p-5">
      <p className="font-bold">{def.que}</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <Campo etiqueta={def.numero[0]} name="numero" placeholder={def.numero[1]} required autoFocus />
        {clase === "titulo" && <Campo etiqueta="Fecha" name="fecha" type="date" required />}
        <Campo etiqueta={def.dato[0]} name="dato" required />
      </div>
      {error && <Aviso>{error}</Aviso>}
      <div className="flex gap-2">
        <Boton type="submit" variante="principal" ocupado={ocupado}>
          Agregar
        </Boton>
        <Boton variante="suave" onClick={() => setAbierta(false)}>
          Cancelar
        </Boton>
      </div>
    </form>
  );
}

/** Quién ocupa un papel. Entre `opciones` si las hay; si no, entre todos los de su clase. */
export function ElegirPapel({
  ctx,
  acto,
  papel,
  opciones,
  alGuardar,
}: {
  ctx: Contexto;
  acto: string;
  papel: string;
  opciones?: string[] | undefined;
  alGuardar?: () => void;
}) {
  const { vista, catalogo, solicitud } = ctx;
  const def = catalogo.papeles[acto]?.[papel];
  const suyo = vista.actos.find((a) => a.id === acto);
  const [marcados, setMarcados] = useState(suyo?.papeles[papel] ?? []);
  const { ocupado, error, correr } = useAccion();
  if (!def) return null;
  const candidatos = [
    ...new Set([
      ...marcados,
      ...(opciones ?? vista.entidades.filter((e) => e.id.startsWith(`${def.tipo}:`)).map((e) => e.id)),
    ]),
  ];
  const guardar = async (entidades: string[] | null) => {
    if (await correr(() => solicitud.cambiar({ tipo: "papel", acto, papel, entidades }))) alGuardar?.();
  };
  return (
    <div className="space-y-3">
      {candidatos.length > 0 && (
        <fieldset className="space-y-3">
          <legend className="sr-only">{def.etiqueta}</legend>
          {candidatos.map((id) => (
            <label key={id} className={CASILLA}>
              <input
                type="checkbox"
                className="size-5 shrink-0 accent-foco"
                checked={marcados.includes(id)}
                onChange={(e) =>
                  setMarcados(e.target.checked ? [...marcados, id] : marcados.filter((x) => x !== id))
                }
              />
              {nombreDe(id, vista)}
            </label>
          ))}
        </fieldset>
      )}
      <div className="flex flex-wrap gap-2">
        {candidatos.length > 0 && (
          <Boton
            variante="principal"
            ocupado={ocupado}
            disabled={!marcados.length}
            onClick={() => guardar(marcados)}
          >
            Guardar
          </Boton>
        )}
        {suyo?.aMano.includes(papel) && (
          <Boton ocupado={ocupado} onClick={() => guardar(null)}>
            Volver a lo que dicen los documentos
          </Boton>
        )}
        <NuevaEntidad
          ctx={ctx}
          clase={def.tipo}
          alCrear={async (id) => {
            const quienes = [...new Set([...marcados, id])];
            await solicitud.cambiar({ tipo: "papel", acto, papel, entidades: quienes });
            setMarcados(quienes);
          }}
        />
      </div>
      {error && <Aviso>{error}</Aviso>}
    </div>
  );
}
