import { useState } from "react";
import type { Lugar } from "#shared/api.ts";
import { Dialogo } from "./ui.tsx";

const direccion = (solicitud: string, { archivo, pagina, recuadro }: Lugar) =>
  `/api/solicitudes/${solicitud}/archivos/${archivo}/paginas/${pagina}${recuadro ? `?r=${recuadro.map((x) => x.toFixed(4)).join(",")}` : ""}`;

/** La página entera de donde salió un dato. */
export function Hoja({
  solicitud,
  lugar,
  titulo,
  alCerrar,
}: {
  solicitud: string;
  lugar: Lugar;
  titulo: string;
  alCerrar: () => void;
}) {
  const { archivo, pagina } = lugar;
  return (
    <Dialogo titulo={`${titulo}, página ${pagina}`} alCerrar={alCerrar} ancho="max-w-4xl">
      <img
        src={direccion(solicitud, { archivo, pagina })}
        alt={`Página ${pagina} de ${titulo}`}
        className="mx-auto max-w-full rounded"
      />
    </Dialogo>
  );
}

/** El trozo de la página donde está el dato. Al pulsarlo se ve entera. */
export function Recorte({ solicitud, lugar, titulo }: { solicitud: string; lugar: Lugar; titulo: string }) {
  const [entera, setEntera] = useState(false);
  const [falla, setFalla] = useState(false);
  if (falla) return <p className="text-sm text-suave">No se pudo mostrar la página de {titulo}.</p>;
  return (
    <figure className="hoja">
      <button
        type="button"
        onClick={() => setEntera(true)}
        className="block w-full overflow-hidden rounded-[3px]"
      >
        <img
          src={direccion(solicitud, lugar)}
          onError={() => setFalla(true)}
          alt={`${titulo}, página ${lugar.pagina}. Ver la página entera`}
          className="max-h-[34rem] min-h-24 w-full object-contain"
        />
      </button>
      <figcaption className="px-5 py-3.5 text-sm text-suave">
        {titulo}, página {lugar.pagina}
      </figcaption>
      {entera && (
        <Hoja solicitud={solicitud} lugar={lugar} titulo={titulo} alCerrar={() => setEntera(false)} />
      )}
    </figure>
  );
}
