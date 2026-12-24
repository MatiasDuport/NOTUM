import { useState } from "react";
import type { Enlace } from "#shared/api.ts";
import { Boton, CAJA, Dialogo } from "./ui.tsx";

const VENCE = new Intl.DateTimeFormat("es-CO", { dateStyle: "long", timeStyle: "short" });

/** El enlace para poner la contraseña. Se ve una sola vez: hay que copiarlo y enviarlo. */
export function EnlaceDeAcceso({
  enlace,
  para,
  alCerrar,
}: {
  enlace: Enlace;
  para: string;
  alCerrar: () => void;
}) {
  const [copiado, setCopiado] = useState(false);
  const direccion = `${location.origin}/activar#${enlace.token}`;
  return (
    <Dialogo titulo={`Enlace de acceso para ${para}`} alCerrar={alCerrar}>
      <div className="space-y-4 text-sm">
        <p>
          Envíaselo por un medio privado. Con él elige su contraseña. Sirve una sola vez, hasta el{" "}
          {VENCE.format(new Date(enlace.vence))}, y no se vuelve a mostrar.
        </p>
        <input
          readOnly
          value={direccion}
          aria-label="Enlace"
          onFocus={(e) => e.target.select()}
          className={CAJA}
        />
        <Boton
          variante="principal"
          onClick={() => navigator.clipboard.writeText(direccion).then(() => setCopiado(true))}
        >
          {copiado ? "Enlace copiado" : "Copiar enlace"}
        </Boton>
      </div>
    </Dialogo>
  );
}
