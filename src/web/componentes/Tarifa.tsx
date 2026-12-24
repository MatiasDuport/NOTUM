import type { ReactNode } from "react";
import { mostrar, nombreDe } from "../formato.ts";
import type { Contexto } from "../solicitud.ts";
import { EditorDato } from "./Dato.tsx";
import { Aviso } from "./ui.tsx";

const COBRO = { exento: "Exento", incluido: "Sin cobro aparte" };

/** Lo que cobra la notaría por la escritura, con la norma de cada valor. */
export function Tarifa(ctx: Contexto) {
  const { vista, catalogo } = ctx;
  const { lineas, faltan, aparte, revisar, iva, recaudo, normas, total, resolucion, enlace, anio, vencida } =
    vista.tarifa;
  const pesos = (n: number) => mostrar("dinero", String(n), vista);
  const valor = (n: number | null) => (n === null ? "Falta un dato" : pesos(n));
  if (!lineas.length) return <p className="text-suave">Elige el tipo de minuta para ver lo que se cobra.</p>;
  return (
    <div className="max-w-3xl space-y-8">
      {vencida && (
        <Aviso tono="pregunta">
          Estos valores son de {anio}. Verifica si ya salieron los del año nuevo antes de cobrar.
        </Aviso>
      )}
      {faltan.length > 0 && (
        <section className="space-y-4">
          <h2 className="text-lg font-semibold">Falta para calcular el total</h2>
          <p className="text-sm text-suave">No impide hacer ni descargar la minuta.</p>
          {faltan.map(({ entidad, campo }) => (
            <div key={`${entidad} ${campo}`} className="space-y-2">
              <h3 className="text-sm font-semibold">
                {catalogo.campos[campo]?.nombre}
                {entidad !== "negocio" && `: ${nombreDe(entidad, vista)}`}
              </h3>
              <EditorDato ctx={ctx} entidad={entidad} campo={campo} />
            </div>
          ))}
        </section>
      )}
      {total === null && !faltan.length && (
        <p className="text-sm text-suave">
          Para calcular el total falta saber de qué inmueble o hipoteca se trata: complétalo en la minuta.
        </p>
      )}
      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Lo que se cobra por la escritura</h2>
        <Valores
          titulo="Derechos notariales, IVA y recaudo"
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
          <a href={enlace} target="_blank" rel="noreferrer" className="text-accion underline">
            {resolucion}
          </a>
          . La minuta no se cobra: lo prohíbe la Ley 1 de 1962, art. 8.
        </p>
      </section>
      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Se suma según el caso</h2>
        <Valores
          titulo="Valores que no están en el total"
          filas={aparte.map((a) => ({ concepto: a.concepto, detalle: [a.norma], valor: pesos(a.valor) }))}
        />
        <p className="text-sm text-suave">
          Estos valores llevan IVA. Tampoco están en el total la retención en la fuente, el impuesto de
          registro ni los derechos de registro.
        </p>
      </section>
      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Revisa si aplica</h2>
        <ul className="list-disc space-y-2 pl-5 text-sm text-suave">
          {revisar.map((r) => (
            <li key={r}>{r}</li>
          ))}
        </ul>
      </section>
    </div>
  );
}

function Valores({
  titulo,
  filas,
  total,
}: {
  titulo: string;
  filas: { concepto: string; detalle: (string | undefined)[]; valor: string }[];
  total?: { concepto: string; valor: string };
}) {
  const celda = (texto: ReactNode) => (
    <td className="py-3 pl-4 text-right align-top whitespace-nowrap tabular-nums">{texto}</td>
  );
  return (
    <table className="w-full text-sm">
      <caption className="sr-only">{titulo}</caption>
      <thead className="sr-only">
        <tr>
          <th scope="col">Concepto</th>
          <th scope="col">Valor</th>
        </tr>
      </thead>
      <tbody className="divide-y divide-linea">
        {filas.map((f) => (
          <tr key={f.concepto}>
            <th scope="row" className="py-3 text-left font-normal">
              {f.concepto}
              {f.detalle.filter(Boolean).map((d) => (
                <span key={d} className="block text-suave">
                  {d}
                </span>
              ))}
            </th>
            {celda(f.valor)}
          </tr>
        ))}
      </tbody>
      {total && (
        <tfoot className="border-t border-linea font-semibold">
          <tr>
            <th scope="row" className="py-3 text-left">
              {total.concepto}
            </th>
            {celda(total.valor)}
          </tr>
        </tfoot>
      )}
    </table>
  );
}
