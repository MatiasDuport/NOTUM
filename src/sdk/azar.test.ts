// Miles de expedientes con una verdad conocida y lecturas equivocadas: nada falso puede salir con respaldo.
import { expect, test } from "vitest";
import type { Caso, Dato, Documento, Entidad, Hecho } from "#shared/caso.ts";
import { cargarCatalogo } from "./catalogo.ts";
import { type Anotacion, caso, certificado, documento, entidad } from "./muestras.ts";
import { unirHechos } from "./unirHechos.ts";
import { juntar, mismoValor } from "./valores.ts";

const catalogo = cargarCatalogo();
const EXPEDIENTES = Number(process.env.EXPEDIENTES ?? 3000);

/** Generador con semilla (mulberry32): el mismo número repite el mismo expediente. */
function azar(semilla: number) {
  let s = semilla;
  const siguiente = () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
  const entero = (n: number) => Math.floor(siguiente() * n);
  const si = (p: number) => siguiente() < p;
  const uno = <T>(lista: T[]): T => lista[entero(lista.length)] as T;
  const mezclar = <T>(lista: T[]): T[] =>
    lista
      .map((v) => [siguiente(), v] as const)
      .sort((a, b) => a[0] - b[0])
      .map((p) => p[1]);
  return { entero, si, uno, mezclar };
}
type Azar = ReturnType<typeof azar>;

type Persona = { numero: string; nombre: string };
const NOMBRES = ["ANA UNO", "LUIS DOS", "EVA TRES", "ANA UNO", "RAUL CINCO", "INES SEIS"];
const EMBARGO = { codigo: "0427", nombre: "EMBARGO EJECUTIVO CON ACCION PERSONAL" };
const HIPOTECA = { codigo: "0204", nombre: "HIPOTECA ABIERTA" };
const CANCELA = { codigo: "0841", nombre: "CANCELACION PROVIDENCIA JUDICIAL" };

/** Historia de un inmueble: cada certificado muestra sus primeras anotaciones. */
function historia(r: Azar, personas: Persona[]): Anotacion[] {
  const refs = personas.map((_, i) => `p${i}`);
  let duenos = [r.uno(refs)];
  const lista: Anotacion[] = [{ codigo: "0125", nombre: "COMPRAVENTA", a: duenos }];
  const vigentes: number[] = [];
  for (let i = r.entero(6); i > 0; i--) {
    const n = lista.length + 1;
    const que = r.entero(vigentes.length ? 4 : 3);
    if (que === 0) {
      const a = r.mezclar(refs.filter((x) => !duenos.includes(x))).slice(0, 1 + r.entero(2));
      lista.push({ codigo: "0125", nombre: "COMPRAVENTA", de: duenos, a });
      duenos = a;
    } else if (que === 3) {
      lista.push({ ...CANCELA, cancela: vigentes.splice(r.entero(vigentes.length), 1) });
    } else {
      lista.push({ ...(que === 1 ? EMBARGO : HIPOTECA), de: ["p0"], a: ["p1"], valor: `${n}000000` });
      vigentes.push(n);
    }
  }
  return lista;
}

/** Lo que de verdad dice el último certificado. */
function estado(anotaciones: Anotacion[], personas: Persona[]) {
  const canceladas = new Set(anotaciones.flatMap((a) => a.cancela ?? []));
  const vigentes = (codigo: string) =>
    anotaciones.flatMap((a, i) => (a.codigo === codigo && !canceladas.has(i + 1) ? [i + 1] : []));
  const ventas = anotaciones.flatMap((a, i) => (a.codigo === "0125" ? [{ a: a.a ?? [], n: i + 1 }] : []));
  const ultima = ventas.at(-1);
  const titulo = (n: number) => `titulo:${1000 + n}-20${10 + n}-01-15`;
  return {
    "inmueble.propietarios": (ultima?.a ?? []).map(
      (ref) => `persona:${personas[Number(ref.slice(1))]?.numero}`,
    ),
    "inmueble.titulo_adquisicion": [titulo(ultima?.n ?? 0)],
    "inmueble.hipotecas": vigentes(HIPOTECA.codigo).map(titulo),
    "inmueble.embargo": [String(vigentes(EMBARGO.codigo).length > 0)],
  };
}

function expediente(semilla: number) {
  const r = azar(semilla);
  const personas = Array.from({ length: 3 + r.entero(4) }, (_, i) => ({
    numero: `cc-${1001 + i * 111}`,
    nombre: NOMBRES[i] ?? "",
  }));
  const inmuebles = Array.from({ length: 1 + r.entero(2) }, (_, i) => ({
    matricula: `50C-${100 + i}`,
    direccion: `CL ${i + 1} 20 30 AP 50${i}`,
    historia: historia(r, personas),
  }));
  const precio = `${1 + r.entero(900)}000000`;
  const vendedores = r.mezclar(personas).slice(0, 1 + r.entero(2));
  const compradores = personas.filter((p) => !vendedores.includes(p)).slice(0, 1 + r.entero(2));
  const veces = () => r.uno([1, 1, 5, 7]);
  const persona = (p: Persona, conNumero = true) =>
    entidad(
      "persona",
      `p${personas.indexOf(p)}`,
      conNumero ? { ...p } : { nombre: p.nombre, numero: null },
      veces(),
    );

  // Límite aceptado: alguien sin número se toma por su homónimo si este es el único del expediente.
  const homonimo = (p: Persona) => personas.some((q) => q !== p && q.nombre === p.nombre);

  const docs: Documento[] = [];
  for (const p of personas) if (r.si(0.7)) docs.push(documento("identidad", [persona(p)]));
  if (r.si(0.8))
    docs.push(
      documento("promesa-compraventa", [
        ...[...vendedores, ...compradores].map((p) => persona(p, homonimo(p) || r.si(0.7))),
        ...inmuebles.map((i, n) =>
          entidad("inmueble", `i${n}`, { matricula: i.matricula, direccion: i.direccion }, veces()),
        ),
        entidad(
          "negocio",
          "n",
          {
            precio,
            vendedores: juntar(vendedores.map((p) => `p${personas.indexOf(p)}`)),
            compradores: juntar(compradores.map((p) => `p${personas.indexOf(p)}`)),
            inmuebles: juntar(inmuebles.map((_, n) => `i${n}`)),
          },
          veces(),
        ),
      ]),
    );
  for (const i of inmuebles) {
    if (r.si(0.4))
      docs.push(
        documento("predial", [
          entidad("inmueble", "x", { matricula: i.matricula, direccion: i.direccion }, veces()),
        ]),
      );
    const cortes = r.si(0.4) ? [1 + r.entero(i.historia.length), i.historia.length] : [i.historia.length];
    cortes.forEach((n, k) => {
      const c = certificado(
        Object.fromEntries(personas.map((p, j) => [`p${j}`, [p.numero, p.nombre] as [string, string]])),
        i.historia.slice(0, n),
        { fecha: `2026-0${k + 1}-01`, veces: r.uno([1, 5, 7]), matricula: i.matricula },
      );
      for (const d of c.entidades.find((e) => e.clase === "inmueble")?.datos ?? [])
        if (d.campo === "inmueble.direccion")
          Object.assign(d, { valor: i.direccion, lecturas: d.lecturas?.map(() => i.direccion) });
      docs.push(c);
    });
  }

  // Varios documentos pueden venir en un mismo archivo, y alguno se quita.
  const documentos: Record<string, Documento> = {};
  let archivo = 0;
  docs.forEach((d, i) => {
    if (i && r.si(0.7)) archivo++;
    if (r.si(0.9)) documentos[`${archivo}/${i}`] = d;
  });
  const correcciones: Caso["correcciones"] = {};
  equivocar(r, documentos, correcciones, personas);
  return { r, personas, inmuebles, precio, vendedores, compradores, documentos, correcciones };
}

/** Lecturas malas: hasta 4 iguales por dato, sin repetirse entre tipos salvo la primera de un mismo archivo. */
function equivocar(
  r: Azar,
  documentos: Record<string, Documento>,
  correcciones: Caso["correcciones"],
  personas: Persona[],
) {
  let consecutivo = 0;
  const primeras = new Map<string, string>();
  const tipoDelError = new Map<string, string>();
  const mal = (d: Dato, e: Entidad, doc: Documento): string | null => {
    const n = ++consecutivo;
    const refs = doc.entidades.filter((x) => x.clase === "persona").map((x) => x.ref);
    switch (catalogo.campos[d.campo]?.tipo) {
      case "documento": {
        // A veces, el número de otra persona; no el de su homónimo, que ningún cruce podría descubrir.
        const suyo = personas.find((q) => q.numero === d.valor)?.nombre;
        const otra = r.uno(personas);
        const par = `${d.valor} ${otra.numero}`;
        const libre = (tipoDelError.get(par) ?? doc.tipo) === doc.tipo;
        if (r.si(0.6) || otra.nombre === suyo || !libre) return `cc-9${n}`;
        tipoDelError.set(par, doc.tipo);
        return otra.numero;
      }
      case "matricula":
        return r.si(0.4) && doc.tipo === "certificado-tradicion" ? `50C-${100 + r.entero(2)}` : `50C-9${n}`;
      case "nombre":
        return `OTRO NOMBRE${n}`;
      case "dinero":
        return `${n}999`;
      case "persona":
        return refs.length ? r.uno(refs) : null;
      case "codigo":
        return r.uno(["0125", "0427", "0204", "0841", "0843"]);
      case "entero":
        return e.clase === "anotacion" && d.campo === "anotacion.cancela"
          ? r.uno(["", "1", "2"])
          : String(1 + r.entero(9));
      case "fecha":
        return `2001-01-${10 + (n % 18)}`;
      case "inmueble":
      case "titulo":
        return null;
      default:
        return r.si(0.5) ? null : `MAL ${n}`;
    }
  };
  for (const [id, doc] of Object.entries(documentos)) {
    if (r.si(0.1)) doc.titulo = "ILEGIBLE";
    if (doc.fecha && doc.lecturas && r.si(0.2)) {
      doc.fecha = "2025-12-31";
      doc.lecturas.fecha = Array(4).fill(doc.fecha);
    }
    for (const e of doc.entidades)
      for (const d of e.datos) {
        const verdad = d.valor;
        const clave = `${id.split("/")[0]} ${e.ref} ${d.campo}`;
        if (!d.lecturas || !r.si(primeras.has(clave) ? 0.6 : 0.06)) continue;
        const error = primeras.get(clave) ?? mal(d, e, doc);
        if (error !== null) primeras.set(clave, error);
        const cuantas = Math.min(d.lecturas.length, 1 + r.entero(4));
        // La primera lectura es la del archivo entero: su error puede repetirse en otro documento del archivo.
        const otra = mal(d, e, doc);
        d.lecturas = d.lecturas.map((v, i) => (i === 0 ? error : i < cuantas ? otra : v));
        d.valor = d.lecturas[0] ?? null;
        if (r.si(0.2)) {
          const c = correcciones[id] ?? { entidades: [] };
          correcciones[id] = c;
          const previa = c.entidades.find((x) => x.ref === e.ref);
          if (previa) previa.datos.push({ campo: d.campo, valor: verdad });
          else c.entidades.push({ ref: e.ref, clase: e.clase, datos: [{ campo: d.campo, valor: verdad }] });
        }
      }
  }
}

const clavesDe = (hechos: Hecho[]) => {
  const identidad = new Map<string, boolean>();
  for (const h of hechos)
    if (["persona.numero", "inmueble.matricula", "titulo.numero", "titulo.fecha"].includes(h.campo))
      identidad.set(
        h.entidad,
        (identidad.get(h.entidad) ?? true) && Boolean(h.respaldo) && h.valores.length === 1 && !h.enConflicto,
      );
  return identidad;
};

test(
  `ningún dato falso sale con respaldo en ${EXPEDIENTES} expedientes`,
  () => {
    const comprobados: Record<string, number> = {};
    for (let semilla = 1; semilla <= EXPEDIENTES; semilla++) {
      const e = expediente(semilla);
      const hechos = unirHechos(caso(e.documentos, { correcciones: e.correcciones }), catalogo);
      const identidad = clavesDe(hechos);
      const inmueblesClaros = [...identidad].every(([k, firme]) => !k.startsWith("inmueble:") || firme);

      for (const h of hechos) {
        if (!h.respaldo || h.enConflicto || h.entidad.startsWith("documento:")) continue;
        const nombradas = h.valores.filter((v) => /^(persona|inmueble|titulo):/.test(v));
        if (![h.entidad, ...nombradas].every((k) => k === "negocio" || identidad.get(k))) continue;
        if (h.entidad.startsWith("inmueble:") && !inmueblesClaros) continue;

        const verdad = loCierto(e, h);
        if (!verdad) continue;
        comprobados[h.campo] = (comprobados[h.campo] ?? 0) + 1;
        const tipo = catalogo.campos[h.campo]?.tipo ?? "texto";
        const iguales =
          verdad.length === h.valores.length &&
          verdad.every((v) => h.valores.some((w) => v === w || mismoValor(tipo, v, w)));
        if (!iguales) expect({ semilla, hecho: h }).toEqual({ semilla, verdad });
      }
    }
    // La prueba no vale si casi todo quedó sin respaldo.
    for (const campo of [
      "persona.nombre",
      "persona.numero",
      "inmueble.propietarios",
      "inmueble.embargo",
      "negocio.precio",
      "negocio.vendedores",
    ])
      expect(comprobados[campo] ?? 0, campo).toBeGreaterThan(EXPEDIENTES / 20);
  },
  60_000 + EXPEDIENTES * 5,
);

function loCierto(e: ReturnType<typeof expediente>, h: Hecho): string[] | null {
  const numeros = (lista: Persona[]) => lista.map((p) => `persona:${p.numero}`);
  if (h.campo.startsWith("persona.")) {
    const p = e.personas.find((x) => `persona:${x.numero}` === h.entidad);
    if (h.campo === "persona.numero") return p ? [p.numero] : [];
    return h.campo === "persona.nombre" ? [p?.nombre ?? ""] : null;
  }
  if (h.campo === "negocio.precio") return [e.precio];
  if (h.campo === "negocio.vendedores") return numeros(e.vendedores);
  if (h.campo === "negocio.compradores") return numeros(e.compradores);
  if (h.campo === "negocio.inmuebles") return e.inmuebles.map((i) => `inmueble:${i.matricula}`);
  const i = e.inmuebles.find((x) => `inmueble:${x.matricula}` === h.entidad);
  if (!i) return h.entidad.startsWith("inmueble:") ? [] : null;
  if (h.campo === "inmueble.matricula") return [i.matricula];
  if (h.campo === "inmueble.direccion") return [i.direccion];
  // Lo cierto según el certificado más reciente que siga cargado.
  const cortes = Object.values(e.documentos).flatMap((d) => {
    const suyo =
      d.tipo === "certificado-tradicion" &&
      d.entidades.some((x) =>
        x.datos.some((y) => y.valor === i.direccion || y.lecturas?.includes(i.direccion)),
      );
    return suyo ? [d.entidades.filter((x) => x.clase === "anotacion").length] : [];
  });
  const real = estado(i.historia.slice(0, Math.max(...cortes)), e.personas);
  return real[h.campo as keyof typeof real] ?? null;
}

test("el orden en que llegan los documentos no cambia nada", () => {
  for (let semilla = 1; semilla <= 300; semilla++) {
    const e = expediente(semilla);
    const desordenados = Object.fromEntries(
      e.r
        .mezclar(Object.entries(e.documentos))
        .map(([id, d]) => [id, { ...d, entidades: e.r.mezclar(d.entidades) }]),
    );
    const resto = { correcciones: e.correcciones };
    expect(unirHechos(caso(desordenados, resto), catalogo), `semilla ${semilla}`).toEqual(
      unirHechos(caso(e.documentos, resto), catalogo),
    );
  }
});
