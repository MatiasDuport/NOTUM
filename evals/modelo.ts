// La historia ficticia de un expediente: personas, inmueble, anotaciones y negocio. Nadie de aquí existe.
import { type Azar, azar } from "#sdk/muestras.ts";
import { digitoNit } from "#sdk/valores.ts";

export type Parte = {
  /** Clase y número, como en campos.yaml: cc-123, ce-123, nit-900123456. */
  numero: string;
  nombre: string;
  domicilio: string;
  natural?: {
    nombres: string;
    apellidos: string;
    mujer: boolean;
    nacimiento: string;
    expedicion: string;
    /** soltero, casado, divorciado, viudo o unión marital de hecho. */
    estadoCivil: string;
    diseno: "amarilla" | "digital" | "extranjeria" | "contrasena";
  };
  juridica?: { naturaleza: string; representante: Parte };
};
export type Titulo = { clase: "ESCRITURA" | "OFICIO"; numero: string; fecha: string; despacho: string };
export type Anotacion = {
  codigo: string;
  nombre: string;
  titulo: Titulo;
  valor: number | null;
  de: Parte[];
  a: Parte[];
  cancela: number[];
};

const MUJERES =
  "ALBA AURORA BEATRIZ CAMILA CECILIA CLARA DANIELA ELENA ESTELA FERNANDA GLORIA HELENA INÉS IRENE JIMENA LAURA LUCÍA MARCELA NATALIA OLGA PATRICIA ROCÍO SOFÍA TERESA".split(
    " ",
  );
const HOMBRES =
  "ALBERTO ANDRÉS ARTURO BERNARDO CAMILO CÉSAR DARÍO EDUARDO ESTEBAN FELIPE GERMÁN HERNÁN IVÁN JAIME JULIÁN LEONARDO MAURICIO NICOLÁS ÓSCAR PABLO RAMIRO SERGIO TOMÁS VÍCTOR".split(
    " ",
  );
const APELLIDOS =
  "ACOSTA ARDILA BARRERA BEDOYA CÁRDENAS CIFUENTES CORREDOR DUQUE ECHEVERRI FORERO GAITÁN GALVIS HENAO HOYOS IBÁÑEZ JARAMILLO LONDOÑO MAHECHA MONTOYA MUÑOZ NARANJO NIÑO OCAMPO PATIÑO PEÑA PINZÓN QUINTERO RESTREPO RINCÓN SALDARRIAGA TOBÓN URIBE VALBUENA VILLAMIZAR YEPES ZÁRATE".split(
    " ",
  );
export const CIUDADES = [
  { circulo: "50C", oficina: "BOGOTA ZONA CENTRO", municipio: "BOGOTÁ D.C.", depto: "BOGOTÁ D.C." },
  { circulo: "50N", oficina: "BOGOTA ZONA NORTE", municipio: "BOGOTÁ D.C.", depto: "BOGOTÁ D.C." },
  { circulo: "001", oficina: "MEDELLIN SUR", municipio: "MEDELLÍN", depto: "ANTIOQUIA" },
  { circulo: "370", oficina: "CALI", municipio: "CALI", depto: "VALLE DEL CAUCA" },
  { circulo: "300", oficina: "BUCARAMANGA", municipio: "BUCARAMANGA", depto: "SANTANDER" },
];
const BANCOS = [
  "BANCO EJEMPLO DEL CENTRO S.A.",
  "BANCO FICTICIO DE VIVIENDA S.A.",
  "BANCO MUESTRA NACIONAL S.A.",
];

/** Una fecha entre dos años, sin pasar del 28 para no caer en meses cortos. */
const fecha = (r: Azar, desde: number, hasta: number): string =>
  `${desde + r.entero(hasta - desde + 1)}-${String(1 + r.entero(12)).padStart(2, "0")}-${String(1 + r.entero(28)).padStart(2, "0")}`;
export const cifras = (r: Azar, n: number): string =>
  `${1 + r.entero(9)}${Array.from({ length: n - 1 }, () => r.entero(10)).join("")}`;

function natural(r: Azar, estadoCivil?: string): Parte {
  const mujer = r.si(0.5);
  const lista = r.mezclar(mujer ? MUJERES : HOMBRES);
  const nombres = lista.slice(0, r.si(0.7) ? 2 : 1).join(" ");
  const apellidos = r.mezclar(APELLIDOS).slice(0, 2).join(" ");
  const caso = r.entero(20);
  const diseno = caso === 0 ? "extranjeria" : caso === 1 ? "contrasena" : caso < 9 ? "digital" : "amarilla";
  const nuip = r.si(0.4);
  const nacimiento = nuip ? fecha(r, 1987, 2004) : fecha(r, 1945, 1984);
  const numero =
    diseno === "extranjeria" ? `ce-${cifras(r, 6)}` : `cc-${nuip ? `10${cifras(r, 8)}` : cifras(r, 8)}`;
  return {
    numero,
    nombre: `${nombres} ${apellidos}`,
    domicilio: r.uno(CIUDADES).municipio,
    natural: {
      nombres,
      apellidos,
      mujer,
      nacimiento,
      expedicion: diseno === "amarilla" ? fecha(r, 2005, 2019) : fecha(r, 2021, 2025),
      estadoCivil:
        estadoCivil ??
        r.uno(["soltero", "soltero", "casado", "divorciado", "viudo", "unión marital de hecho"]),
      diseno,
    },
  };
}

function juridica(r: Azar, nombre: string, naturaleza: string): Parte {
  return {
    numero: `nit-${r.si(0.5) ? 8 : 9}${cifras(r, 8)}`,
    nombre,
    domicilio: r.uno(CIUDADES).municipio,
    juridica: { naturaleza, representante: natural(r) },
  };
}
const empresa = (r: Azar) =>
  juridica(
    r,
    `${r.uno(["INVERSIONES", "CONSTRUCTORA", "PROMOTORA"])} ${r.uno(APELLIDOS)} FICTICIA S.A.S.`,
    "sociedad por acciones simplificada",
  );
/** Un banco que sale dos veces en el expediente es el mismo: los de `ya` toman el NIT y el domicilio del último. */
function banco(r: Azar, ya: Parte[], distintoDe?: string): Parte {
  const parte = juridica(r, r.uno(BANCOS.filter((b) => b !== distintoDe)), "establecimiento bancario");
  for (const b of ya)
    if (b.nombre === parte.nombre) Object.assign(b, { numero: parte.numero, domicilio: parte.domicilio });
  ya.push(parte);
  return parte;
}

const HOY = "2026-12-20";
/** Un día de noviembre o diciembre de 2026, antes de HOY. */
const reciente = (r: Azar) =>
  r.si(0.5) ? fecha(r, 2026, 2026).replace(/-\d\d-/, "-11-") : `2026-12-0${1 + r.entero(9)}`;

export function modelo(semilla: number) {
  const r = azar(semilla * 7919 + 1);
  const ciudad = r.uno(CIUDADES);
  const ph = r.si(0.65);
  const via = r.uno(["CL", "KR", "DG", "TV"]);
  const placa = [1 + r.entero(170), 1 + r.entero(99), 1 + r.entero(99)] as const;
  const unidad = ph ? { torre: 1 + r.entero(6), apto: (1 + r.entero(12)) * 100 + 1 + r.entero(6) } : null;

  const escritura = (anio: number): Titulo => ({
    clase: "ESCRITURA",
    numero: String(100 + r.entero(8900)),
    fecha: fecha(r, anio, anio),
    despacho: `NOTARIA ${1 + r.entero(29)} DE ${r.uno(CIUDADES).municipio}`,
  });

  const anotaciones: Anotacion[] = [];
  const anotar = (
    codigo: string,
    nombre: string,
    titulo: Titulo,
    de: Parte[],
    a: Parte[],
    valor: number | null = null,
    cancela: number[] = [],
  ) => anotaciones.push({ codigo, nombre, titulo, de, a, valor, cancela });

  let anio = 1996 + r.entero(6);
  const avanzar = () => {
    anio += 1 + r.entero(3);
    return anio;
  };
  const constructora = empresa(r);
  if (ph)
    anotar("0317", "CONSTITUCION REGLAMENTO DE PROPIEDAD HORIZONTAL", escritura(anio), [constructora], []);

  let precio = 30_000_000 + r.entero(80) * 500_000;
  const bancos: Parte[] = [];
  let duenos: Parte[] = ph ? [constructora] : [natural(r)];
  const ventas = 1 + r.entero(3);
  for (let i = 1; i <= ventas; i++) {
    const ultima = i === ventas;
    const nuevos =
      ultima && r.si(0.1) ? [empresa(r)] : Array.from({ length: r.si(0.3) ? 2 : 1 }, () => natural(r));
    const compra = escritura(avanzar());
    precio += r.entero(60) * 1_000_000;
    if (!ultima && r.si(0.15)) anotar("0109", "ADJUDICACION EN SUCESION", compra, duenos, nuevos, precio);
    else anotar("0125", "COMPRAVENTA", compra, duenos, nuevos, precio);
    duenos = nuevos;
    // Lo que se inscribió y se canceló antes de la venta siguiente. La hipoteca, en la misma escritura.
    if (!ultima && r.si(0.5)) {
      const b = banco(r, bancos);
      const n = anotar("0203", "HIPOTECA", compra, duenos, [b], Math.round(precio * 0.6));
      anotar("0843", "CANCELACION POR VOLUNTAD DE LAS PARTES", escritura(avanzar()), [b], duenos, null, [n]);
    }
    if (!ultima && r.si(0.15)) {
      const n = anotar("0304", "AFECTACION A VIVIENDA FAMILIAR", compra, duenos, []);
      anotar("0843", "CANCELACION POR VOLUNTAD DE LAS PARTES", escritura(avanzar()), duenos, [], null, [n]);
    }
  }
  const vendedores = duenos;
  const adquisicion = anotaciones.findLast((a) => a.codigo === "0125") as Anotacion;
  const persona = vendedores[0]?.natural !== undefined;
  const hipoteca = r.si(0.35) ? banco(r, bancos) : null;
  if (hipoteca)
    anotar(
      "0219",
      "HIPOTECA ABIERTA SIN LIMITE DE CUANTIA",
      adquisicion.titulo,
      vendedores,
      [hipoteca],
      r.si(0.5) ? Math.round(precio * 0.7) : null,
    );
  const afectacion = persona && r.si(0.1);
  if (afectacion) anotar("0304", "AFECTACION A VIVIENDA FAMILIAR", adquisicion.titulo, vendedores, []);
  const patrimonio = persona && !afectacion && r.si(0.1);
  if (patrimonio)
    anotar("0315", "CONSTITUCION PATRIMONIO DE FAMILIA", adquisicion.titulo, vendedores, vendedores);
  const usufructo = r.si(0.07);
  if (usufructo) anotar("0314", "CONSTITUCION DE USUFRUCTO", escritura(avanzar()), vendedores, [natural(r)]);
  const demandante = natural(r);
  const embargo: Titulo | null = r.si(0.1)
    ? {
        clase: "OFICIO",
        numero: String(100 + r.entero(3000)),
        fecha: fecha(r, 2025, 2025),
        despacho: `JUZGADO ${1 + r.entero(60)} CIVIL MUNICIPAL DE ${ciudad.municipio}`,
      }
    : null;
  if (embargo)
    anotar("0427", "EMBARGO EJECUTIVO CON ACCION PERSONAL", embargo, [demandante], vendedores.slice(0, 1));

  const compradores = r.si(0.08) ? [empresa(r)] : Array.from({ length: r.si(0.3) ? 2 : 1 }, () => natural(r));
  const venta = precio + (20 + r.entero(200)) * 1_000_000;
  const credito = r.si(0.45)
    ? { banco: banco(r, bancos, hipoteca?.nombre), valor: Math.round((venta * 0.6) / 1e6) * 1e6 }
    : null;
  return {
    r,
    hoy: HOY,
    ciudad,
    matricula: `${ciudad.circulo}-${cifras(r, r.si(0.7) ? 7 : 6)}`,
    catastral: `${cifras(r, 2)}${Array.from({ length: 28 }, () => r.entero(10)).join("")}`,
    via,
    placa,
    unidad,
    conjunto: `CONJUNTO RESIDENCIAL ${r.uno(["ALTOS", "PORTAL", "PRADOS"])} DE MUESTRA`,
    area: `${40 + r.entero(120)}.${String(10 + r.entero(89))}`,
    lados: Array.from({ length: 4 }, () => `${3 + r.entero(20)}.${10 + r.entero(89)}`),
    anotaciones,
    vendedores,
    compradores,
    apoderado:
      persona && r.si(0.15) ? { de: vendedores[0] as Parte, es: natural(r), fecha: reciente(r) } : null,
    adquisicion: adquisicion.titulo,
    hipoteca,
    afectacion,
    patrimonio,
    usufructo,
    embargo,
    ph,
    precio: venta,
    credito,
    arras: r.si(0.6) ? Math.round((venta * 0.1) / 1e6) * 1e6 : null,
    avaluo: Math.round((venta * 0.7) / 1000) * 1000,
    fechas: {
      certificado: reciente(r),
      promesa: reciente(r),
      predial: `2026-0${3 + r.entero(4)}-1${r.entero(9)}`,
      otra: reciente(r),
    },
    numeros: { predial: cifras(r, 11), municipal: cifras(r, 7) },
  };
}
export type Modelo = ReturnType<typeof modelo>;

export const digito = (nit: string): string => digitoNit(nit.replace("nit-", ""));
