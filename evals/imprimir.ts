// Entrega los documentos como llegan a una notaría: PDF con texto, escaneo, fotocopia o foto.
import { cpus } from "node:os";
import { type Browser, chromium, type Page } from "playwright-core";
import { type Azar, azar } from "#sdk/muestras.ts";
import type { Documento } from "#shared/caso.ts";
import type { CasoDificil, Expediente, Pieza } from "./expediente.ts";

export type Entrada = "pdf" | "escaneo" | "fotocopia" | "foto" | "mixto" | "ocr";
export type Archivo = {
  entrada: Entrada;
  /** Un PDF, o una foto por página de la tanda. */
  contenidos: Buffer[];
  /** Con qué defectos se tomó cada foto, para saber cuáles impiden leerla. */
  efectos: Record<string, number>[];
  /** NOTUM debe rechazar el archivo y explicar por qué. */
  rechazo?: "clave";
  documentos: Documento[];
};
export type Imprenta = {
  imprimir(e: Expediente): Promise<Archivo[]>;
  cerrar(): Promise<void>;
  /** Cuántos expedientes conviene imprimir a la vez. */
  aLaVez: number;
};

const MARCA = "MUESTRA SIN VALOR";
const ESTILO = `
@page { size: 816px 1056px; margin: 0 }
* { box-sizing: border-box }
body { margin: 0; background: #fff }
.hoja { position: relative; width: 816px; height: 1056px; overflow: hidden; background: #fff; color: #111; font: 13.5px/1.45 Arial, "Liberation Sans", sans-serif; break-after: page }
.cuerpo { position: absolute; inset: 60px 72px 56px }
.marca { position: absolute; left: 0; right: 0; top: 480px; text-align: center; font: 700 64px Arial; color: rgba(0,0,0,.07); transform: rotate(-32deg) }
.pie { position: absolute; bottom: 24px; left: 72px; right: 72px; text-align: center; font-size: 10px; color: #555 }
h1 { font-size: 18px; text-align: center; margin: 8px 0 14px } h2 { font-size: 14px; text-align: center; margin: 4px 0 }
p { margin: 0 0 9px; text-align: justify } .der { text-align: right }
.anotacion { border-top: 1px solid #999; padding: 6px 0; font-size: 12.5px } .anotacion p { margin: 0 0 3px }
.parte { display: flex; justify-content: space-between; width: 88% }
table { width: 100%; border-collapse: collapse; margin: 6px 0 12px } td, th { border: 1px solid #888; padding: 5px 8px; text-align: left; font-weight: 400 } th { width: 42%; background: #eee }
.firma { position: relative; display: inline-block; width: 46%; margin: 56px 3% 0 0; border-top: 1px solid #111; font-size: 11.5px }
.rubrica { position: absolute; left: 6px; bottom: 100%; width: 210px; height: 60px; margin-bottom: -12px } .diligencia .rubrica { position: static; margin: 0 }
.sello { display: inline-block; margin: 18px 0 0 30px; padding: 6px 14px; border: 3px solid; border-radius: 5px; font: 700 13px/1.25 "Courier New", monospace; text-align: center; mix-blend-mode: multiply; vertical-align: bottom }
.sello.redondo { display: inline-flex; align-items: center; justify-content: center; width: 112px; height: 112px; padding: 4px; border: 3px double; border-radius: 50%; font-size: 11px } .sello.encima { margin: -54px 0 0 330px; font-size: 19px }
.barras { height: 46px; margin: 6px 0; white-space: nowrap } .barras i { display: inline-block; height: 100%; background: #111 }
.seccion { background: #d9dfe7; border: 1px solid #888; border-bottom: 0; padding: 4px 8px; font-weight: 700; font-size: 11.5px } .seccion + table { margin-top: 0 }
.membrete { margin-bottom: 10px; padding-bottom: 6px; border-bottom: 1px solid #777; font-size: 11.5px } .membrete .parte { width: 100% }
.diligencia { margin-top: 26px; padding: 10px 14px; border: 1px solid #555; font-size: 12px; overflow: hidden }
.tarjetas { display: flex; flex-wrap: wrap; gap: 22px; justify-content: center }
.tarjeta { position: relative; width: 323px; height: 204px; padding: 10px 12px; border: 1px solid #777; border-radius: 9px; overflow: hidden; font: 10.5px/1.2 Arial, "Liberation Sans", sans-serif; color: #1a1a1a }
.tarjeta header { font-weight: 700; margin-bottom: 7px } .tarjeta div { margin-bottom: 5px } .tarjeta b { display: block; font-size: 12px }
.tarjeta .numero b { display: inline-block; font-size: 15px } .tarjeta small { font-size: 7px; color: #333 }
.tarjeta em { position: absolute; left: 0; right: 0; bottom: 0; background: #b00020; color: #fff; font: 700 9px/14px Arial; text-align: center; letter-spacing: 2px }
.retrato, .huella { float: right; width: 76px; height: 98px; border: 1px dashed #777; background: radial-gradient(circle at 50% 34%, #999 0 19%, transparent 20%), radial-gradient(ellipse at 50% 100%, #999 0 46%, transparent 47%) }
.huella { background: repeating-radial-gradient(ellipse at 50% 55%, #888 0 1px, transparent 1px 5px) }
.amarilla { background: #f3e3a1 } .digital { background: #e4eef6 } .extranjeria { background: #e2ecd9 } .contrasena { background: #fff }
.tapado { display: inline-block; width: 38px; height: 17px; vertical-align: middle; background: #6b4a35; border-radius: 8px }
.imagen { position: relative; width: 816px; height: 1056px; overflow: hidden; break-after: page } .imagen img { position: absolute; inset: 0; width: 816px; height: 1056px }
.toma { position: relative; overflow: hidden } .toma .capa { position: absolute; inset: 0 } .papel { position: absolute; left: 50%; top: 50% }`;

const RUIDO = `url("data:image/svg+xml,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="300"><filter id="r"><feTurbulence type="fractalNoise" baseFrequency=".9" numOctaves="2"/><feColorMatrix values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 .9 0 0 0 -.25"/></filter><rect width="300" height="300" filter="url(#r)"/></svg>',
)}")`;

/** Dónde se apoya el papel para la foto. */
const MESAS = [
  "repeating-linear-gradient(92deg,#8a6a4d 0 9px,#7d5e43 9px 15px,#93734f 15px 31px,#76583d 31px 34px)",
  "linear-gradient(120deg,#d8d6d1,#bfbcb6)",
  "repeating-linear-gradient(0deg,#39424d 0 2px,#333b45 2px 4px)",
  "linear-gradient(160deg,#2b2623,#463c35 60%,#2f2925)",
  "repeating-linear-gradient(45deg,#b9a58a 0 3px,#ad997e 3px 6px)",
];
/** Las marcas de una hoja que se dobló en cuatro o en tres. */
const dobleces = (d: number) =>
  d
    ? `<div class="capa" style="background:linear-gradient(90deg,transparent 49.3%,rgba(0,0,0,${d}) 49.8%,rgba(255,255,255,.7) 50.2%,transparent 51%),linear-gradient(transparent 49.4%,rgba(0,0,0,${d}) 49.9%,rgba(255,255,255,.6) 50.2%,transparent 50.8%),linear-gradient(100deg,rgba(0,0,0,${d / 4}),transparent 50%,rgba(0,0,0,${d / 5}) 50%,transparent)"></div>`
    : "";

/** Reparte los bloques en hojas carta. Va como texto porque corre dentro del navegador. */
const PAGINAR = `(html) => {
  document.body.innerHTML = '<div id="origen">' + html + '</div>';
  const bloques = [...document.getElementById("origen").children];
  const membrete = bloques[0]?.classList.contains("membrete") ? bloques.shift() : null;
  const fijos = membrete ? 1 : 0;
  const hojas = [];
  const nueva = () => {
    const hoja = document.createElement("div");
    hoja.className = "hoja";
    hoja.innerHTML = '<div class="marca">${MARCA}</div><div class="cuerpo"></div><div class="pie"></div>';
    document.body.append(hoja);
    hojas.push(hoja);
    const cuerpo = hoja.querySelector(".cuerpo");
    if (membrete) cuerpo.innerHTML = membrete.outerHTML.replaceAll("{n}", hojas.length);
    return cuerpo;
  };
  let cuerpo = nueva();
  for (const b of bloques) {
    cuerpo.append(b);
    if (cuerpo.scrollHeight > cuerpo.clientHeight && cuerpo.children.length > 1 + fijos) (cuerpo = nueva()).append(b);
    if (cuerpo.scrollHeight > cuerpo.clientHeight) throw new Error("Un bloque no cabe en una hoja");
  }
  return hojas.map((h, i) => {
    h.querySelector(".pie").textContent = "${MARCA} · Página " + (i + 1) + " de " + hojas.length;
    return h.outerHTML;
  });
}`;

const poner = (page: Page, cuerpo: string) =>
  page.setContent(
    `<!doctype html><html lang="es"><meta charset="utf-8"><style>${ESTILO}</style><body>${cuerpo}`,
  );

const caras = (html: string) => html.match(/<section[\s\S]*?<\/section>/g) ?? [];
const enHoja = (tarjetas: string[]) => `<div class="tarjetas">${tarjetas.join("")}</div>`;

async function paginar(page: Page, html: string): Promise<string[]> {
  await poner(page, "");
  return page.evaluate(`(${PAGINAR})(${JSON.stringify(html)})`);
}

/** Lo que hace un escáner o una fotocopiadora, o una mano con un teléfono. */
function efecto(r: Azar, entrada: "escaneo" | "fotocopia" | "foto"): Record<string, number> {
  const entre = (a: number, b: number) => Math.round((a + (r.entero(1000) / 1000) * (b - a)) * 100) / 100;
  const calidad = 40 + r.entero(45);
  if (entrada === "escaneo")
    return { calidad, giro: entre(-0.8, 0.8), desenfoque: entre(0, 0.5), ruido: entre(0.05, 0.2) };
  if (entrada === "fotocopia")
    return {
      calidad,
      giro: entre(-1.5, 1.5),
      desenfoque: entre(0.2, 0.9),
      ruido: entre(0.2, 0.5),
      contraste: entre(1.4, 2.4),
      gris: 1,
    };
  return {
    calidad,
    giro: entre(-4, 4) + (r.si(0.06) ? r.uno([90, 180, 270]) : 0),
    inclinaX: entre(-14, 14),
    inclinaY: entre(-14, 14),
    desenfoque: r.si(0.75) ? entre(0, 0.5) : entre(0.5, 1.2),
    ruido: entre(0.05, 0.3),
    sombra: entre(0, 0.5),
    reflejo: r.si(0.4) ? entre(0.2, 0.7) : 0,
    x: entre(15, 85),
    y: entre(15, 85),
    mesa: r.entero(MESAS.length),
    luz: entre(-1, 1),
    doblez: r.si(0.45) ? entre(0.1, 0.3) : 0,
  };
}

async function tomar(
  page: Page,
  contenido: string,
  e: Record<string, number>,
  foto: boolean,
  tarjeta: boolean,
) {
  const [ancho, alto] = foto ? [1000, tarjeta ? 750 : 1333] : [816, 1056];
  const v = (k: string) => e[k] ?? 0;
  const filtro = `grayscale(${v("gris")}) contrast(${e.contraste ?? 1})${v("desenfoque") ? ` blur(${v("desenfoque")}px)` : ""}`;
  // Una hoja girada debe caber entera en la foto.
  const acostada = Math.abs(Math.round(v("giro") / 90)) % 2 === 1;
  const escala = !foto ? 1 : tarjeta ? (acostada ? 0.8 : 1) : acostada ? 0.8 : 1.08;
  const capas = foto
    ? `<div class="capa" style="background:linear-gradient(${v("x") * 3.6}deg,rgba(0,0,0,${v("sombra")}),transparent 65%)"></div>` +
      `<div class="capa" style="background:radial-gradient(circle at ${v("x")}% ${v("y")}%,rgba(255,255,255,${v("reflejo")}),transparent 22%)"></div>` +
      // Luz cálida de bombillo o fría de ventana.
      `<div class="capa" style="mix-blend-mode:multiply;background:rgba(${v("luz") > 0 ? "255,214,150" : "190,215,255"},${Math.abs(v("luz")) * 0.45})"></div>`
    : "";
  await poner(
    page,
    `<div class="toma" style="width:${ancho}px;height:${alto}px;background:${foto ? MESAS[v("mesa")] : "#fff"}">` +
      `<div class="papel" style="transform:translate(-50%,-50%) perspective(2600px) rotateX(${v("inclinaX")}deg) rotateY(${v("inclinaY")}deg) rotateZ(${v("giro")}deg) scale(${escala});filter:${filtro}"><div style="position:relative;zoom:${foto && tarjeta ? 2.4 : 1};${foto ? "box-shadow:0 6px 22px rgba(0,0,0,.45)" : ""}">${contenido}${tarjeta ? "" : dobleces(v("doblez"))}</div></div>` +
      `${capas}<div class="capa" style="background:${RUIDO.replaceAll('"', "&quot;")};opacity:${v("ruido")}"></div></div>`,
  );
  return page.locator(".toma").screenshot({ type: "jpeg", quality: v("calidad") });
}

const deImagen = (jpeg: Buffer, debajo = "") =>
  `<div class="imagen">${debajo}<img src="data:image/jpeg;base64,${jpeg.toString("base64")}"></div>`;

async function pdf(page: Page, hojas: string[]): Promise<Buffer> {
  await poner(page, hojas.join(""));
  return page.pdf({ preferCSSPageSize: true, printBackground: true });
}

/** Un PDF mínimo que exige clave: basta con declararse cifrado. */
function pdfConClave(): Buffer {
  const cadena = `<${"5a".repeat(32)}>`;
  const objetos = [
    "<</Type/Catalog/Pages 2 0 R>>",
    "<</Type/Pages/Kids[3 0 R]/Count 1>>",
    "<</Type/Page/Parent 2 0 R/MediaBox[0 0 612 792]>>",
    `<</Filter/Standard/V 1/R 2/O${cadena}/U${cadena}/P -4>>`,
  ];
  let texto = "%PDF-1.4\n";
  const inicios = objetos.map((o, i) => {
    const inicio = texto.length;
    texto += `${i + 1} 0 obj${o}endobj\n`;
    return `${String(inicio).padStart(10, "0")} 00000 n \n`;
  });
  const xref = texto.length;
  texto += `xref\n0 5\n0000000000 65535 f \n${inicios.join("")}trailer<</Size 5/Root 1 0 R/Encrypt 4 0 R/ID[<00><00>]>>\nstartxref\n${xref}\n%%EOF`;
  return Buffer.from(texto, "latin1");
}

type Entrega = { entrada: Entrada; piezas: Pieza[]; modo?: CasoDificil };

/** Qué documentos van en cada archivo y cómo llega cada uno. */
function repartir(e: Expediente, r: Azar): Entrega[] {
  const [caso] = e.casos;
  if (caso === "todo-en-un-pdf") return [{ entrada: "escaneo", piezas: e.piezas }];
  const cedulas = e.piezas.filter((p) => p.tarjeta);
  const otros = e.piezas.filter((p) => !p.tarjeta);
  const entregas: Entrega[] = [];

  if (caso === "dos-cedulas-en-una-foto") entregas.push({ entrada: "foto", piezas: cedulas, modo: caso });
  else if (caso === "frentes-y-reversos")
    entregas.push({ entrada: "fotocopia", piezas: cedulas, modo: caso });
  else
    for (const p of cedulas)
      entregas.push({ entrada: r.uno(["foto", "foto", "foto", "escaneo", "fotocopia"]), piezas: [p] });

  if (caso === "pdf-mixto") entregas.push({ entrada: "mixto", piezas: otros.splice(0, 3), modo: caso });
  for (const p of otros) {
    const digital = ["certificado-tradicion", "consulta-redam", "existencia-representacion", "rut"];
    const formas: Entrada[] = digital.includes(p.verdad.tipo)
      ? ["pdf", "pdf", "pdf", "escaneo", "foto"]
      : ["pdf", "escaneo", "escaneo", "fotocopia", "foto", "foto"];
    const conOcr = caso === "ocr-equivocado" && p.verdad.tipo === "certificado-tradicion";
    entregas.push({ entrada: conOcr ? "ocr" : r.uno(formas), piezas: [p] });
  }
  return entregas;
}

/** El mismo texto con cifras confundidas, como lo deja un mal reconocimiento. */
const confundir = (html: string) =>
  html.replace(/>[^<]+/g, (t) => t.replace(/[1583]/g, (d) => ({ 1: "7", 5: "6", 8: "3", 3: "8" })[d] ?? d));

async function entregar(page: Page, { entrada, piezas, modo }: Entrega, r: Azar): Promise<Archivo> {
  const archivo: Archivo = { entrada, contenidos: [], efectos: [], documentos: [] };
  const hojas: string[] = [];
  let total = 0;
  const agregar = async (
    html: string,
    tarjeta: boolean,
    i: number,
  ): Promise<{ n: number; texto: boolean }> => {
    const forma = entrada === "mixto" ? (i % 2 ? "escaneo" : "pdf") : entrada === "ocr" ? "escaneo" : entrada;
    total++;
    if (forma === "pdf") {
      hojas.push(html);
      return { n: total, texto: true };
    }
    const e = efecto(r, forma);
    const jpeg = await tomar(page, html, e, forma === "foto", tarjeta);
    archivo.efectos.push(e);
    if (forma === "foto") archivo.contenidos.push(jpeg);
    else hojas.push(deImagen(jpeg, entrada === "ocr" ? confundir(html) : ""));
    return { n: total, texto: false };
  };

  if (modo === "frentes-y-reversos") {
    const paginas: Documento["paginas"] = [];
    for (const lado of [0, 1]) {
      const [hoja = ""] = await paginar(page, enHoja(piezas.map((p) => caras(p.html)[lado] ?? "")));
      paginas.push(await agregar(hoja, false, 0));
    }
    archivo.documentos = piezas.map((p) => ({ ...p.verdad, paginas }));
  } else if (modo === "dos-cedulas-en-una-foto") {
    for (let i = 0; i < piezas.length; i += 2) {
      const par = piezas.slice(i, i + 2);
      const juntas = `<div style="width:420px;zoom:.62">${enHoja(par.map((p) => caras(p.html)[0] ?? ""))}</div>`;
      const pagina = await agregar(juntas, true, 0);
      archivo.documentos.push(...par.map((p) => ({ ...p.verdad, paginas: [pagina] })));
    }
  } else {
    for (const [i, p] of piezas.entries()) {
      const suelta = p.tarjeta && entrada === "foto";
      const partes = suelta ? caras(p.html) : await paginar(page, p.tarjeta ? enHoja(caras(p.html)) : p.html);
      const paginas: Documento["paginas"] = [];
      for (const html of partes) paginas.push(await agregar(html, suelta === true, i));
      archivo.documentos.push({ ...p.verdad, paginas });
    }
  }
  if (hojas.length) archivo.contenidos.push(await pdf(page, hojas));
  return archivo;
}

export async function abrirImprenta(): Promise<Imprenta> {
  // Con la tarjeta gráfica, Chrome a veces repite la hoja en mosaico y la corta.
  const navegador: Browser = await chromium.launch({ channel: "chrome", args: ["--disable-gpu"] });
  const contexto = await navegador.newContext({
    deviceScaleFactor: 2,
    viewport: { width: 1000, height: 1333 },
    javaScriptEnabled: true,
    offline: true,
  });
  return {
    aLaVez: Math.max(1, Math.min(6, Math.floor(cpus().length / 2))),
    async imprimir(e) {
      const r = azar(e.semilla * 104_729 + 7);
      const page = await contexto.newPage();
      try {
        const archivos: Archivo[] = [];
        for (const entrega of repartir(e, r)) archivos.push(await entregar(page, entrega, r));
        if (e.casos.includes("pdf-con-clave"))
          archivos.push({
            entrada: "pdf",
            contenidos: [pdfConClave()],
            efectos: [],
            rechazo: "clave",
            documentos: [],
          });
        return archivos;
      } finally {
        await page.close();
      }
    },
    cerrar: () => navegador.close(),
  };
}
