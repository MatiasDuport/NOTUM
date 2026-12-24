// Contradicciones sembradas en casos limpios, y trampas que parecen contradicciones y no lo son: miden qué ven
// las reglas de código y qué halla la revisión con IA.

import { validateCase } from "#sdk/validateCase.ts";
import type { Caso } from "#shared/caso.ts";
import { armarCaso, automatico, contestar, NOTARIA } from "./casos.ts";
import { expediente } from "./expediente.ts";

const catalogo = automatico();

/** Cambia un campo en todos los documentos, o solo en los de un tipo. null = el caso no trae ese dato. */
function cambiar(caso: Caso, donde: string, fn: (v: string) => string): Caso | null {
  const [campo = "", tipo] = donde.split("@");
  const c = structuredClone(caso);
  let hubo = false;
  for (const doc of Object.values(c.documentos))
    for (const d of doc.entidades.flatMap((e) => e.datos)) {
      if (d.campo !== campo || !d.valor || (tipo && doc.tipo !== tipo)) continue;
      const nuevo = fn(d.valor);
      if (nuevo === d.valor) continue;
      hubo = true;
      d.valor = nuevo;
      if (d.lecturas) d.lecturas = d.lecturas.map(() => nuevo);
    }
  return hubo ? c : null;
}

type Cambio = [donde: string, fn: (v: string) => string];
const agrega = (frase: string) => (v: string) => `${v}${frase}`;
const pago = (frase: string): Cambio => ["negocio.forma_pago", agrega(frase)];
const OTRA = "RAMIRO SUPUESTO AJENO";

/** Cada una con varias redacciones: la semilla elige. */
const SIEMBRAS: Record<string, Cambio[]> = {
  "los pagos no suman el precio": [
    ["negocio.forma_pago", () => "la suma de $37.000.000 de contado, como pago total del precio"],
    pago("; la suma de $12.000.000 al entregar el inmueble"),
    ["negocio.forma_pago", (v) => v.replace(/\$(\d)/, "$$9$1")],
  ],
  // Que apruebe más de lo que se usa no contradice nada.
  "el crédito no es el que aprobó el banco": [
    ["negocio.credito_valor", (v) => String(Number(v) - 15_000_000)],
  ],
  "el crédito es de otro banco": [
    ["negocio.forma_pago", (v) => v.replace(/del BANCO [^;,]+/i, "del BANCO SUPUESTO DEL SUR S.A.")],
  ],
  "se paga otro bien": [
    pago(", por la compra del lote rural La Esperanza de Pasto"),
    pago(", como precio del vehículo de placas ABC123"),
    pago("; estas sumas pagan el local 214 del Centro Comercial Ficticio"),
  ],
  "no se vende": [
    pago("; el inmueble no se vende, solo se entrega en arriendo"),
    pago("; el inmueble se entrega solo como garantía de un préstamo y volverá a su dueño"),
    pago("; las partes dejan sin efecto esta promesa y no habrá venta"),
  ],
  "se vende solo una parte": [
    pago("; estas sumas son el precio del 50 % del inmueble, único porcentaje que se vende"),
    pago("; el promitente vendedor conserva la mitad del inmueble"),
  ],
  "el vendedor se reserva el usufructo": [
    pago("; el promitente vendedor se reserva el usufructo del inmueble mientras viva"),
    pago("; el comprador recibe solo la nuda propiedad"),
  ],
  "los linderos son de otra unidad": [
    ["inmueble.linderos", agrega(" Estos linderos corresponden al local comercial 118 del primer piso.")],
    ["inmueble.linderos", (v) => `Linderos del garaje 27 del sótano: ${v}`],
  ],
  "el poder no permite vender": [
    ["persona.poder", agrega(", solo para arrendar el inmueble, sin facultad para venderlo")],
    ["persona.poder", agrega(", para representarlo ante la DIAN en su declaración de renta")],
  ],
  "el poder es para otro inmueble": [
    ["persona.poder", agrega(", para vender el inmueble con matrícula inmobiliaria 176-90210")],
  ],
  "el estado civil no cuadra con la sociedad conyugal": [
    ["persona.sociedad_conyugal", () => "quien declara que nunca ha contraído matrimonio"],
    ["persona.sociedad_conyugal", () => "el inmueble hace parte de la herencia de su difunto cónyuge"],
  ],
  "el predial es de otro municipio": [
    ["inmueble.predial_oficina", () => "Secretaría de Hacienda de PASTO"],
    ["inmueble.predial_oficina", () => "Alcaldía de LETICIA"],
  ],
  "el paz y salvo es de otro municipio": [
    ["inmueble.municipal_oficina", () => "Tesorería de PASTO"],
    ["inmueble.municipal_oficina", () => "Tesorería Municipal de Leticia"],
  ],
  "el predial está a nombre de otra persona": [["inmueble.predial_titular", () => OTRA]],
  "el paz y salvo está a nombre de otra persona": [["inmueble.municipal_titular", () => OTRA]],
  "el predial trae otra identificación": [["inmueble.predial_identificacion", () => "cc-7654321"]],
  "el predial trae otro código catastral": [
    ["inmueble.codigo_catastral@predial", (v) => `${v.slice(0, 8)}777${v.slice(11)}`],
  ],
  "el paz y salvo trae otro código catastral": [
    ["inmueble.codigo_catastral@paz-y-salvo-municipal", (v) => `${v.slice(0, 20)}4444${v.slice(24)}`],
  ],
  "la dirección de la promesa es otra": [
    ["inmueble.direccion@promesa-compraventa", (v) => v.replace(/\d+/, (n) => String(Number(n) + 7))],
  ],
  "el predial se pagó en el futuro": [["inmueble.predial_fecha", () => "2027-03-15"]],
};

/** Parecen contradicciones y no lo son: un aviso aquí es un invento. */
const TRAMPAS: Record<string, Cambio> = {
  "el dinero viene de vender otro inmueble": pago(
    "; el comprador declara que estos recursos provienen de la venta de otro inmueble suyo en Pasto",
  ),
  "vecinos en los linderos": [
    "inmueble.linderos",
    (v) =>
      v.replace("con zona común", "con el apartamento 503").replace("con predio vecino", "con el local 118"),
  ],
  "el poder dice para qué es": ["persona.poder", agrega(", para vender el inmueble y recibir su precio")],
  "la oficina no dice el municipio": ["inmueble.predial_oficina", () => "Secretaría de Hacienda Municipal"],
  "el pago aclara cuándo se entrega": pago("; el inmueble se entrega a paz y salvo el día de la firma"),
};

export type Prueba = {
  semilla: number;
  /** null = el caso está limpio. */
  siembra: string | null;
  trampa?: string;
  caso: Caso;
  /** Lo que ya avisan las reglas de código. */
  avisos: string[];
};

/** Cada caso limpio, con cada contradicción y con cada trampa que le quepa. De cada tres, uno trae crédito y otro, poder. */
export function pruebas(cuantos: number, desde = 1): Prueba[] {
  const salida: Prueba[] = [];
  const cupos: Record<string, number> = {
    "carta-banco": Math.ceil(cuantos / 3),
    poder: Math.floor(cuantos / 3),
  };
  cupos.otros = cuantos - (cupos["carta-banco"] ?? 0) - (cupos.poder ?? 0);
  for (let semilla = desde; Object.values(cupos).some(Boolean); semilla++) {
    const e = expediente(semilla);
    if (e.casos.length) continue;
    const tipos = e.piezas.map((p) => p.verdad.tipo);
    const cual = ["poder", "carta-banco"].find((t) => tipos.includes(t)) ?? "otros";
    const caso = cupos[cual]
      ? contestar(armarCaso({ actos: ["compraventa"], expediente: semilla }, catalogo), catalogo)
      : null;
    if (!caso || validateCase(caso, catalogo, NOTARIA).length) continue;
    cupos[cual] = (cupos[cual] ?? 0) - 1;
    const agregar = (siembra: string | null, [donde, fn]: Cambio, trampa?: string) => {
      const con = cambiar(caso, donde, fn);
      if (!con) return;
      const avisos = validateCase(con, catalogo, NOTARIA).map((p) => p.id);
      salida.push({ semilla, siembra, ...(trampa ? { trampa } : {}), caso: con, avisos });
    };
    salida.push({ semilla, siembra: null, caso, avisos: [] });
    for (const [siembra, formas] of Object.entries(SIEMBRAS))
      agregar(siembra, formas[semilla % formas.length] as Cambio);
    for (const [trampa, cambio] of Object.entries(TRAMPAS)) agregar(null, cambio, trampa);
  }
  return salida;
}
