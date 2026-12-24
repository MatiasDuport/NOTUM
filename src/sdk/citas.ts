import type { Documento } from "#shared/caso.ts";
import type { Catalogo } from "./catalogo.ts";
import { palabras, partir } from "./valores.ts";

const MESES =
  "ENERO FEBRERO MARZO ABRIL MAYO JUNIO JULIO AGOSTO SEPTIEMBRE OCTUBRE NOVIEMBRE DICIEMBRE".split(" ");

/** Si el texto trae ese valor ya normalizado, en alguna de las formas en que se imprime. */
export function trae(
  texto: string,
  campo: string,
  valor: string,
  entidades: Documento["entidades"],
  catalogo: Catalogo,
): boolean {
  const def = catalogo.campos[campo];
  if (!def) return false;
  const hay = palabras(texto);
  const numeros = new Set(hay.filter((p) => /^\d/.test(p)).map((p) => String(BigInt(p))));
  const seguido = texto.replace(/[.,\s]/g, "").toUpperCase();
  return (def.multiple ? partir(valor) : [valor]).every((v) => {
    switch (def.tipo) {
      case "persona":
      case "inmueble":
      case "titulo": {
        const e = entidades.find((x) => x.ref === v && x.clase === def.tipo);
        const claves = {
          persona: ["numero", "nombre"],
          inmueble: ["matricula", "direccion"],
          titulo: ["numero"],
        };
        return claves[def.tipo].some((c) => {
          const dato = e?.datos.find((d) => d.campo === `${def.tipo}.${c}`)?.valor;
          return dato != null && trae(texto, `${def.tipo}.${c}`, dato, entidades, catalogo);
        });
      }
      case "documento":
        return seguido.includes(v.replace(/^\w+-/, ""));
      case "dinero":
        return seguido.includes(v);
      case "matricula":
        return seguido.includes(v.slice(v.indexOf("-") + 1)) && seguido.includes(v.slice(0, v.indexOf("-")));
      case "entero":
        return numeros.has(v) || numeros.has(String(BigInt(v)));
      case "codigo":
        return hay.includes(v) || numeros.has(String(BigInt(v)));
      case "fecha": {
        const [a = "", m = "", d = ""] = v.split("-");
        const mes = MESES[Number(m) - 1] ?? "";
        return (
          (numeros.has(a) || hay.includes(a.slice(2))) &&
          numeros.has(String(Number(d))) &&
          (numeros.has(String(Number(m))) || hay.includes(mes) || hay.includes(mes.slice(0, 3)))
        );
      }
      case "numero":
        return /^\d+$/.test(v) ? seguido.includes(v) : palabras(v).every((p) => hay.includes(p));
      default:
        // El estado civil se responde en masculino; el documento lo dice como corresponda.
        return palabras(v).every(
          (p) => hay.includes(p) || (campo === "persona.estado_civil" && hay.includes(p.replace(/O$/, "A"))),
        );
    }
  });
}
