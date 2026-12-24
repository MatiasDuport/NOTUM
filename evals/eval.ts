// pnpm eval [--desde 1000] [--cuantos 300] [--tope 20] [--simulado]: mide la lectura sobre expedientes
// ficticios y guarda el resumen en evals/resultados/. Las semillas 0 a 49 son para ajustar.
// --simulado recorre todo sin llamar a Claude: comprueba el programa, no la precisión.
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { cargarCatalogo } from "#sdk/catalogo.ts";
import { crearClienteIA, MODELO, type Uso } from "#sdk/claude.ts";
import { abrirArchivo, nitidez } from "#sdk/paginas.ts";
import { reviewCase } from "#sdk/reviewCase.ts";
import { Turnos } from "#sdk/turnos.ts";
import { automatico, contestar, NOTARIA } from "./casos.ts";
import { expediente } from "./expediente.ts";
import { abrirImprenta } from "./imprimir.ts";
import {
  comparar,
  conReintentos,
  type EnMinuta,
  type Entregado,
  enMinuta,
  type Medida,
  procesar,
} from "./medir.ts";
import { conMemoria } from "./memoria.ts";
import { iaSimulada } from "./simulado.ts";

const { values } = parseArgs({
  options: {
    desde: { type: "string", default: "1000" },
    cuantos: { type: "string", default: "300" },
    tope: { type: "string", default: "20" },
    esfuerzo: { type: "string", default: "medium" },
    "a-la-vez": { type: "string", default: "16" },
    simulado: { type: "boolean", default: false },
  },
});
const [desde, cuantos, tope] = [Number(values.desde), Number(values.cuantos), Number(values.tope)];
if (!Number.isInteger(desde) || desde < 0 || !Number.isInteger(cuantos) || cuantos < 1 || !(tope > 0))
  throw new Error("--desde, --cuantos y --tope deben ser números positivos");
if (values.esfuerzo !== "medium" && values.esfuerzo !== "high") throw new Error("--esfuerzo: medium o high");
const esfuerzo = values.esfuerzo;
const apiKey = process.env.ANTHROPIC_API_KEY ?? "";
if (!values.simulado && !apiKey)
  throw new Error("Falta ANTHROPIC_API_KEY en el archivo .env (o usa --simulado para probar sin Claude).");

type Resultado = Medida & {
  minuta: EnMinuta;
  /** Lo que avisó la revisión con IA; undefined = no se hizo. */
  hallazgos: string[] | undefined;
  semilla: number;
  casos: string[];
  costo: number;
  ms: number;
  usos: Uso[];
};
const catalogo = cargarCatalogo();
let gastado = 0;
const turnos = new Turnos(Number(values["a-la-vez"]));
const caidas = new Map<string, number>();

async function medir(semilla: number): Promise<Resultado> {
  const e = expediente(semilla);
  const entregados: Entregado[] = [];
  const usos: Uso[] = [];
  try {
    for (const a of await imprenta.imprimir(e)) {
      const archivo =
        a.entrada === "foto"
          ? ({ clase: "fotos", contenidos: a.contenidos } as const)
          : ({ clase: "pdf", contenido: a.contenidos[0] as Buffer } as const);
      try {
        const abierto = await abrirArchivo(archivo);
        const nitida =
          a.entrada === "foto"
            ? { nitidez: Math.min(...(await Promise.all(a.contenidos.map(nitidez)))) }
            : {};
        entregados.push({ entrada: a.entrada, abierto, documentos: a.documentos, ...nitida });
        if (a.rechazo) throw new Error(`Semilla ${semilla}: se abrió un archivo con clave`);
      } catch (error) {
        if ((error as { motivo?: string }).motivo !== a.rechazo || !a.rechazo) throw error;
      }
    }
    // Los reintentos van por dentro: en la memoria queda una sola respuesta por petición.
    const real = await conMemoria(
      `${MODELO} ${esfuerzo}`,
      (registrar) =>
        conReintentos(
          crearClienteIA({
            apiKey,
            esfuerzo,
            autorizar: async () => {
              if (gastado >= tope) throw new Error(`Se llegó al tope de US$${tope}`);
            },
            registrar: async (u) => registrar(u),
          }),
          (e) => caidas.set(e, (caidas.get(e) ?? 0) + 1),
        ),
      (u, deMemoria) => {
        usos.push(u);
        if (!deMemoria) gastado += u.costo;
      },
      turnos,
    );
    const inicio = Date.now();
    const { caso, imposibles } = await procesar(entregados, catalogo, (x) =>
      values.simulado ? iaSimulada(x.documentos) : real,
    );
    // Para mirar por qué se preguntó algo; no va a Git.
    if (!values.simulado)
      await writeFile(
        join(import.meta.dirname, "memoria", `caso-${semilla}.json`),
        JSON.stringify(caso, null, 1),
      );
    const minuta = enMinuta(caso, entregados, automatico(), NOTARIA);
    // Un aviso inventado también detiene el expediente: la revisión se mide sobre lo que Claude leyó de verdad.
    const listo =
      minuta.preguntas.length || values.simulado
        ? null
        : contestar({ ...caso, actos: minuta.actos }, automatico());
    const hallazgos = listo ? await reviewCase(listo, automatico(), NOTARIA, real) : undefined;
    return {
      ...comparar(caso, entregados, catalogo),
      minuta,
      hallazgos: hallazgos === null ? ["(sin respuesta)"] : hallazgos?.map((h) => h.mensaje),
      imposibles,
      semilla,
      casos: e.casos,
      costo: usos.reduce((s, u) => s + u.costo, 0),
      ms: Date.now() - inicio,
      usos,
    };
  } finally {
    await Promise.all(entregados.map((x) => x.abierto.cerrar()));
  }
}

const imprenta = await abrirImprenta();
const pendientes = Array.from({ length: cuantos }, (_, i) => desde + i);
const hechos: Resultado[] = [];
const fallas: string[] = [];
try {
  await Promise.all(
    Array.from({ length: imprenta.aLaVez }, async () => {
      for (let s = pendientes.shift(); s !== undefined; s = pendientes.shift()) {
        try {
          hechos.push(await medir(s));
        } catch (e) {
          fallas.push(`${s}: ${(e as Error).message}`);
          if (gastado >= tope) pendientes.length = 0;
        }
      }
    }),
  );
} finally {
  await imprenta.cerrar();
}

const cuantil = (xs: number[], q: number) =>
  xs.toSorted((a, b) => a - b)[Math.floor(q * (xs.length - 1))] ?? 0;
function contar<T>(xs: T[], llave: (x: T) => string, sumar: (x: T) => Record<string, number>) {
  const salida: Record<string, Record<string, number>> = {};
  for (const x of xs) {
    const k = llave(x);
    salida[k] ??= { total: 0 };
    const cuenta = salida[k];
    cuenta.total = (cuenta.total ?? 0) + 1;
    for (const [c, n] of Object.entries(sumar(x))) cuenta[c] = (cuenta[c] ?? 0) + n;
  }
  return Object.fromEntries(Object.entries(salida).sort());
}
const lecturas = hechos.flatMap((h) => h.lecturas);
const porLectura = (llave: (l: (typeof lecturas)[number]) => string) =>
  contar(lecturas, llave, (l) => ({
    lecturas: l.lecturas,
    mal: l.mal,
    ilegibles: l.ilegibles,
    // Datos en que dos o más lecturas dieron el mismo valor equivocado.
    errorRepetido: Number(l.repetido > 1),
  }));
const legibles = hechos.filter((h) => !h.casos.includes("campo-tapado"));
const resumen = {
  fecha: new Date().toISOString().slice(0, 10),
  modelo: values.simulado ? "simulado" : MODELO,
  esfuerzo,
  semillas: [desde, desde + cuantos - 1],
  expedientes: hechos.length,
  fallas,
  conErrorSinAviso: hechos.filter((h) => h.errores.length).length,
  sinPreguntas: { de: legibles.length, son: legibles.filter((h) => !h.dudas.length).length },
  archivosImposibles: hechos.reduce((s, h) => s + h.imposibles, 0),
  costo: {
    total: hechos.reduce((s, h) => s + h.costo, 0),
    pagado: gastado,
    mediana: cuantil(
      hechos.map((h) => h.costo),
      0.5,
    ),
    p90: cuantil(
      hechos.map((h) => h.costo),
      0.9,
    ),
  },
  segundos: {
    mediana: cuantil(
      hechos.map((h) => h.ms / 1000),
      0.5,
    ),
    p90: cuantil(
      hechos.map((h) => h.ms / 1000),
      0.9,
    ),
  },
  caidas: Object.fromEntries(caidas),
  llamadas: Object.fromEntries(
    Object.entries(
      Object.groupBy(
        hechos.flatMap((h) => h.usos),
        (u) => u.operacion,
      ),
    ).map(([op, us = []]) => [
      op,
      {
        total: us.length,
        fallidas: us.filter((u) => u.resultado !== "bien").map((u) => u.resultado),
        costo: us.reduce((s, u) => s + u.costo, 0),
        entrada: cuantil(
          us.map((u) => u.entrada),
          0.5,
        ),
        salida: cuantil(
          us.map((u) => u.salida),
          0.5,
        ),
        salidaP90: cuantil(
          us.map((u) => u.salida),
          0.9,
        ),
        segundos: cuantil(
          us.map((u) => u.ms / 1000),
          0.5,
        ),
        segundosP90: cuantil(
          us.map((u) => u.ms / 1000),
          0.9,
        ),
      },
    ]),
  ),
  porRespaldo: contar(
    hechos.flatMap((h) => h.aceptados.flatMap((a) => a.tipos.map((t) => ({ ...a, t })))),
    (a) => `${a.respaldo} · ${a.t}`,
    (a) => ({ mal: Number(!a.bien) }),
  ),
  porEntrada: porLectura((l) => l.entrada),
  porDocumento: porLectura((l) => `${l.tipo} · ${l.entrada}`),
  porCampo: porLectura((l) => l.campo),
  porNitidez: Object.fromEntries(
    Object.entries(
      contar(
        lecturas.filter((l) => l.nitidez !== undefined),
        (l) => (Math.floor((l.nitidez ?? 0) * 2) / 2).toFixed(1).padStart(5, "0"),
        (l) => ({ lecturas: l.lecturas, mal: l.mal, ilegibles: l.ilegibles }),
      ),
    ),
  ),
  // Ningún dato es real: los expedientes son ficticios.
  errores: hechos.flatMap((h) => h.errores.map((e) => ({ semilla: h.semilla, ...e }))),
  // Lo que importa a la notaría, sobre una compraventa con los actos que cada expediente exige.
  enMinuta: {
    sinPreguntas: legibles.filter((h) => !h.minuta.preguntas.length).length,
    // De los expedientes sin preguntas que se pudieron revisar, en cuántos avisó algo la revisión con IA.
    revisados: hechos.filter((h) => h.hallazgos).length,
    conHallazgos: hechos.filter((h) => h.hallazgos?.length).length,
    hallazgos: hechos.flatMap((h) =>
      h.hallazgos?.length ? { semilla: h.semilla, hallazgos: h.hallazgos } : [],
    ),
    distintasSinAviso: hechos.filter((h) => h.minuta.distinta.length).length,
    detalle: hechos
      .filter((h) => h.minuta.preguntas.length || h.minuta.distinta.length || h.minuta.avisosPerdidos.length)
      .map((h) => ({ semilla: h.semilla, casos: h.casos, ...h.minuta })),
  },
  preguntas: hechos.flatMap((h) => h.dudas.map((d) => ({ semilla: h.semilla, ...d }))),
  equivocadas: hechos
    .flatMap((h) => h.lecturas.map((l) => ({ semilla: h.semilla, ...l })))
    .filter((l) => l.malas)
    .map(({ semilla, tipo, entrada, campo, lecturas: n, malas, era }) => ({
      semilla,
      tipo,
      entrada,
      campo,
      de: n,
      malas,
      era,
    })),
  dudas: contar(
    hechos.flatMap((h) => h.dudas),
    (d) => d.campo,
    () => ({}),
  ),
};
const carpeta = join(import.meta.dirname, "resultados");
await mkdir(carpeta, { recursive: true });
const nombre = `${resumen.fecha}-${values.simulado ? "simulado" : esfuerzo}-${desde}-${cuantos}.json`;
await writeFile(join(carpeta, nombre), `${JSON.stringify(resumen, null, 1)}\n`);
const { conErrorSinAviso, sinPreguntas, costo, segundos } = resumen;
const { sinPreguntas: directas, distintasSinAviso } = resumen.enMinuta;
console.log(
  `${hechos.length} expedientes: ${conErrorSinAviso} con algún error sin aviso, ${sinPreguntas.son} de ${sinPreguntas.de} sin preguntas.
En una compraventa: ${directas} de ${sinPreguntas.de} llegan solas a la minuta, ${distintasSinAviso} con una minuta equivocada sin aviso.
Costo US$${costo.total.toFixed(2)}, pagado ahora US$${costo.pagado.toFixed(2)} (mediana ${costo.mediana.toFixed(3)}), ${segundos.mediana.toFixed(0)} s por expediente. Detalle: evals/resultados/${nombre}`,
);
if (fallas.length) {
  console.error(`${fallas.length} sin terminar:\n${fallas.slice(0, 5).join("\n")}`);
  process.exitCode = 1;
}
