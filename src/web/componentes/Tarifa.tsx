import { type ReactNode, useState } from "react";
import { mostrar, nombreDe } from "../formato.ts";
import type { Contexto } from "../solicitud.ts";
import { EditorDato } from "./Dato.tsx";
import { Aviso, cn, H2 } from "./ui.tsx";

const COBRO = { exento: "Exento", incluido: "Sin cobro aparte" };
const FALTA = "Falta un dato";

/** Lo que cobra la notaría por la escritura, con la norma de cada valor. */
export function Tarifa(ctx: Contexto) {
  const { vista, catalogo } = ctx;
  const { lineas, faltan, aparte, revisar, iva, recaudo, normas, total, resolucion, enlace, anio, vencida } =
    vista.tarifa;
  // Lo ya respondido sigue a la vista para poder cambiarlo.
  const [preguntas, setPreguntas] = useState(faltan);
  const nuevas = faltan.filter((f) => !preguntas.some((p) => p.entidad === f.entidad && p.campo === f.campo));
  if (nuevas.length) setPreguntas([...preguntas, ...nuevas]);
  const pesos = (n: number) => mostrar("dinero", String(n), vista);
  const valor = (n: number | null) => (n === null ? FALTA : pesos(n));
  if (!lineas.length) return <p className="text-suave">Elige el tipo de minuta para ver lo que se cobra.</p>;
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-x-14 gap-y-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,27rem)]">
      <section
        aria-labelledby="cobro"
        className="hoja space-y-8 px-[clamp(1.25rem,5vw,4rem)] py-[clamp(1.5rem,5vw,3.75rem)]"
      >
        <div>
          <h2
            id="cobro"
            className="text-[clamp(1.7rem,2.8vw,2.3rem)] leading-tight font-black tracking-tight"
          >
            Lo que se cobra por la escritura
          </h2>
          <p className="text-suave">{vista.titulo}</p>
        </div>
        {vencida && (
          <Aviso tono="pregunta">
            Estos valores son de {anio}. Verifica si ya salieron los del año nuevo antes de cobrar.
          </Aviso>
        )}
        {preguntas.length > 0 && (
          <div className="space-y-6 rounded-[20px] bg-panel p-5">
            {preguntas.map(({ entidad, campo }) => (
              <div key={`${entidad} ${campo}`} className="space-y-3">
                <h3 className="font-extrabold">
                  {catalogo.campos[campo]?.nombre}
                  {entidad !== "negocio" && `: ${nombreDe(entidad, vista)}`}
                </h3>
                <EditorDato
                  ctx={ctx}
                  entidad={entidad}
                  campo={campo}
                  actuales={
                    vista.entidades.find((e) => e.id === entidad)?.datos.find((d) => d.campo === campo)
                      ?.valores ?? []
                  }
                />
              </div>
            ))}
            {faltan.length > 0 && (
              <p className="text-sm text-suave">
                Es para el total. La minuta se puede descargar sin responder.
              </p>
            )}
          </div>
        )}
        {total === null && !faltan.length && (
          <p className="text-suave">
            Para calcular el total falta saber de qué inmueble o hipoteca se trata: complétalo en la minuta.
          </p>
        )}
        <Valores
          titulo="Derechos notariales, IVA y recaudo"
          conRenglon
          total={{ concepto: "Total estimado", valor: valor(total) }}
          filas={[
            ...lineas.map((l) => ({
              concepto: l.concepto,
              detalle: [l.base === undefined ? undefined : `Sobre ${pesos(l.base)}`, l.norma, l.nota],
              valor: l.cobro ? COBRO[l.cobro] : valor(l.valor),
            })),
            { concepto: "IVA sobre los derechos", detalle: [normas.iva], valor: valor(iva) },
            {
              concepto: "Recaudo para la Superintendencia y el Fondo de Notariado",
              detalle: [normas.recaudo],
              valor: valor(recaudo),
            },
          ]}
        />
        <p className="text-sm text-suave">
          Los artículos sin otra norma son de la{" "}
          <a
            href={enlace}
            target="_blank"
            rel="noreferrer"
            className="text-texto underline decoration-1 underline-offset-4"
          >
            {resolucion}
          </a>
          . La minuta no se cobra: lo prohíbe la Ley 1 de 1962, art. 8.
        </p>
      </section>
      <div className="space-y-6">
        <section className="panel space-y-3 p-6">
          <div>
            <h2 className={H2}>Se suma según el caso</h2>
            <p className="text-sm text-suave">No está en el total y lleva IVA.</p>
          </div>
          <Valores
            titulo="Valores que no están en el total"
            filas={aparte.map((a) => ({ concepto: a.concepto, detalle: [a.norma], valor: pesos(a.valor) }))}
          />
          <p className="border-linea border-t pt-4 text-sm text-suave">
            Tampoco están en el total la retención en la fuente, el impuesto de registro ni los derechos de
            registro.
          </p>
        </section>
        {revisar.length > 0 && (
          <details className="panel group">
            <summary className="flex items-center justify-between gap-4 rounded-3xl p-6">
              <span>
                <span className="block text-lg font-extrabold">Revisa si aplica</span>
                <span className="block text-sm text-suave">Casos especiales que cambian el cobro</span>
              </span>
              <svg
                viewBox="0 0 12 12"
                className="size-4 shrink-0 motion-safe:transition-transform group-open:rotate-180"
                aria-hidden="true"
              >
                <path d="M2 4l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.8" />
              </svg>
            </summary>
            <ul className="list-disc space-y-3 px-6 pb-6 pl-11 text-sm text-suave">
              {revisar.map((r) => (
                <li key={r}>{r}</li>
              ))}
            </ul>
          </details>
        )}
      </div>
    </div>
  );
}

function Valores({
  titulo,
  filas,
  total,
  conRenglon = false,
}: {
  titulo: string;
  filas: { concepto: string; detalle: (string | undefined)[]; valor: string }[];
  total?: { concepto: string; valor: string };
  /** Une el concepto con su valor, como en un recibo. */
  conRenglon?: boolean;
}) {
  const color = (v: string) => v === FALTA && "text-pregunta";
  return (
    <table className="w-full">
      <caption className="sr-only">{titulo}</caption>
      <thead className="sr-only">
        <tr>
          <th scope="col">Concepto</th>
          <th scope="col">Valor</th>
        </tr>
      </thead>
      <tbody className={conRenglon ? "" : "divide-y divide-linea border-linea border-t"}>
        {filas.map((f) => (
          <tr key={f.concepto} className="align-top">
            <th scope="row" className={cn("w-full text-left font-normal", conRenglon ? "pb-5" : "py-3")}>
              <span className="flex items-center gap-3">
                <span className={cn(conRenglon && "font-bold")}>{f.concepto}</span>
                {conRenglon && (
                  <span
                    aria-hidden="true"
                    className="min-w-0 flex-1 border-raya border-t-2 border-dashed max-sm:hidden"
                  />
                )}
              </span>
              {f.detalle.filter(Boolean).map(
                (d): ReactNode => (
                  <span key={d} className="block text-sm text-suave">
                    {d}
                  </span>
                ),
              )}
            </th>
            <td
              className={cn(
                "pl-3 text-right font-bold whitespace-nowrap tabular-nums",
                !conRenglon && "py-3",
                color(f.valor),
              )}
            >
              {f.valor}
            </td>
          </tr>
        ))}
      </tbody>
      {total && (
        <tfoot className="border-tinta border-t-4">
          <tr>
            <th scope="row" colSpan={2} className="pt-3 text-left">
              <span className="flex flex-wrap items-baseline justify-between gap-x-4">
                <span className="text-xl font-extrabold">{total.concepto}</span>
                <span
                  className={cn(
                    "text-[clamp(1.7rem,3vw,2.6rem)] leading-tight font-black tracking-tight tabular-nums",
                    color(total.valor),
                  )}
                >
                  {total.valor}
                </span>
              </span>
            </th>
          </tr>
        </tfoot>
      )}
    </table>
  );
}
