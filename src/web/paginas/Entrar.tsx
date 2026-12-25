import { type FormEvent, type ReactNode, useState } from "react";
import type { Yo } from "#shared/api.ts";
import { Fallo, pedir } from "../api.ts";
import { Marca } from "../componentes/Cabecera.tsx";
import { Aviso, Boton, Campo, cn, H1, MARGEN, useAccion } from "../componentes/ui.tsx";
import { ir } from "../ruta.ts";

const Blanco = () => <span className="ml-1 inline-block w-28 border-current border-b" />;
const Marco = ({ titulo, children }: { titulo: string; children: ReactNode }) => (
  <main
    className={cn(
      MARGEN,
      "grid min-h-dvh grid-cols-[minmax(0,1fr)] content-start gap-x-20 gap-y-10 py-8 lg:grid-cols-[minmax(0,26rem)_minmax(0,1fr)] lg:content-stretch",
    )}
  >
    <div className="flex flex-col gap-10">
      <Marca />
      <div className="my-auto space-y-8">
        <h1 className={H1}>{titulo}</h1>
        <div className="panel p-6 sm:p-8">{children}</div>
      </div>
    </div>
    {/* Lo que se hace aquí: una escritura a medio llenar. */}
    <div
      aria-hidden="true"
      className="hoja papel my-auto min-h-[82vh] select-none space-y-4 px-14 py-20 max-lg:hidden"
    >
      <p>
        <b>ESCRITURA PÚBLICA NÚMERO:</b>
        <Blanco />
      </p>
      <p>
        <b>FECHA DE OTORGAMIENTO:</b>
        <Blanco />
      </p>
      <div className="titulo">Compraventa de inmueble urbano</div>
      <p>
        <b>PRIMERA. OBJETO:</b> LA PARTE VENDEDORA transfiere a título de compraventa a favor de LA PARTE
        COMPRADORA, que adquiere al mismo título, el derecho de dominio y la posesión que tiene y ejerce sobre
        el inmueble con matrícula
        <Blanco />.
      </p>
      <p>
        <b>SEGUNDA. ENTREGA:</b> LA PARTE VENDEDORA entrega real y materialmente lo vendido a LA PARTE
        COMPRADORA, con sus usos, costumbres y servidumbres, el día
        <Blanco />.
      </p>
      <p>
        <b>TERCERA. SANEAMIENTO:</b> LA PARTE VENDEDORA se obliga al saneamiento por evicción y por vicios
        redhibitorios en los términos de la ley.
      </p>
      <p>
        <b>CUARTA. ACEPTACIÓN:</b> LA PARTE COMPRADORA acepta esta escritura y la venta que contiene.
      </p>
    </div>
  </main>
);
const valor = (e: FormEvent<HTMLFormElement>, nombre: string) =>
  String(new FormData(e.currentTarget).get(nombre) ?? "");

export function Entrar({ aviso, alEntrar }: { aviso: string | undefined; alEntrar: (yo: Yo) => void }) {
  const { ocupado, error, correr } = useAccion();
  const [conCodigo, setConCodigo] = useState(false);
  return (
    <Marco titulo="Entra a tu notaría">
      <form
        className="grid gap-6"
        onSubmit={(e) => {
          e.preventDefault();
          const codigo = valor(e, "codigo");
          const cuerpo = {
            correo: valor(e, "correo"),
            clave: valor(e, "clave"),
            ...(codigo ? { codigo } : {}),
          };
          void correr(async () => {
            try {
              alEntrar(await pedir<Yo>("POST", "/entrar", cuerpo));
            } catch (fallo) {
              if (fallo instanceof Fallo && fallo.codigo === "codigo") setConCodigo(true);
              throw fallo;
            }
          });
        }}
      >
        {(error ?? aviso) && <Aviso tono={conCodigo ? "pregunta" : "mal"}>{error ?? aviso}</Aviso>}
        <Campo etiqueta="Correo" name="correo" type="email" autoComplete="username" required autoFocus />
        <Campo etiqueta="Contraseña" name="clave" type="password" autoComplete="current-password" required />
        {conCodigo && (
          <Campo
            etiqueta="Código de verificación"
            name="codigo"
            inputMode="numeric"
            autoComplete="one-time-code"
            required
            autoFocus
          />
        )}
        <Boton type="submit" variante="principal" ocupado={ocupado}>
          Entrar
        </Boton>
        <p className="text-sm text-suave">
          ¿Olvidaste la contraseña? Pide un enlace nuevo a quien te dio el acceso.
        </p>
      </form>
    </Marco>
  );
}

export function Activar() {
  const { ocupado, error, setError, correr } = useAccion();
  return (
    <Marco titulo="Elige tu contraseña">
      <form
        className="grid gap-6"
        onSubmit={(e) => {
          e.preventDefault();
          const clave = valor(e, "clave");
          if (clave !== valor(e, "repetida")) return setError("Las dos contraseñas no son iguales.");
          void correr(async () => {
            await pedir("POST", "/activar", { token: location.hash.slice(1), clave });
            ir("/", true);
          });
        }}
      >
        {error && <Aviso>{error}</Aviso>}
        <Campo
          etiqueta="Contraseña"
          ayuda="Al menos 12 caracteres. Una frase corta es fácil de recordar."
          name="clave"
          type="password"
          autoComplete="new-password"
          minLength={12}
          required
          autoFocus
        />
        <Campo
          etiqueta="Repítela"
          name="repetida"
          type="password"
          autoComplete="new-password"
          minLength={12}
          required
        />
        <Boton type="submit" variante="principal" ocupado={ocupado}>
          Guardar contraseña
        </Boton>
      </form>
    </Marco>
  );
}
