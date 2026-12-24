const HASTA_29 =
  " UN DOS TRES CUATRO CINCO SEIS SIETE OCHO NUEVE DIEZ ONCE DOCE TRECE CATORCE QUINCE DIECISÉIS DIECISIETE DIECIOCHO DIECINUEVE VEINTE VEINTIÚN VEINTIDÓS VEINTITRÉS VEINTICUATRO VEINTICINCO VEINTISÉIS VEINTISIETE VEINTIOCHO VEINTINUEVE".split(
    " ",
  );
const DECENAS = "TREINTA CUARENTA CINCUENTA SESENTA SETENTA OCHENTA NOVENTA".split(" ");
const CENTENAS =
  "CIENTO DOSCIENTOS TRESCIENTOS CUATROCIENTOS QUINIENTOS SEISCIENTOS SETECIENTOS OCHOCIENTOS NOVECIENTOS".split(
    " ",
  );

function hastaMil(n: number): string {
  if (n === 100) return "CIEN";
  if (n > 100) return `${CENTENAS[Math.floor(n / 100) - 1]} ${hastaMil(n % 100)}`.trim();
  if (n < 30) return HASTA_29[n] ?? "";
  const unidad = n % 10;
  return `${DECENAS[Math.floor(n / 10) - 3]}${unidad ? ` Y ${HASTA_29[unidad]}` : ""}`;
}

function hastaMillon(n: number): string {
  const miles = Math.floor(n / 1000);
  return `${miles ? `${miles === 1 ? "" : hastaMil(miles)} MIL` : ""} ${hastaMil(n % 1000)}`.trim();
}

/** Cantidad en letras, en la forma que va antes de un sustantivo: VEINTIÚN PESOS. */
export function enLetras(n: number): string {
  if (!Number.isInteger(n) || n < 1 || n >= 1e12) throw new Error(`No se puede escribir en letras: ${n}`);
  const millones = Math.floor(n / 1e6);
  const escritos = millones ? `${hastaMillon(millones)} ${millones === 1 ? "MILLÓN" : "MILLONES"}` : "";
  return `${escritos} ${hastaMillon(n % 1e6)}`.trim();
}
