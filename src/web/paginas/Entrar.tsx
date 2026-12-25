import { type FormEvent, type ReactNode, useState } from "react";
import type { Yo } from "#shared/api.ts";
import { Fallo, pedir } from "../api.ts";
import { Aviso, Boton, Campo, H1, useAccion } from "../componentes/ui.tsx";
import { ir } from "../ruta.ts";

const Marco = ({ titulo, children }: { titulo: string; children: ReactNode }) => (
  <div className="flex justify-center sm:px-6 sm:pt-[clamp(1rem,8vh,4.5rem)]">
    <main className="hoja w-full max-w-2xl px-[clamp(1.5rem,7vw,5.5rem)] py-[clamp(2.5rem,7vw,4.5rem)] max-sm:mr-0 max-sm:min-h-dvh max-sm:rounded-none">
      <p className="flex items-center gap-4 text-xl font-bold tracking-wide">
        <span aria-hidden="true" className="guiones flex-1 text-[#9aa7b0]" />
        NOTUM
        <span aria-hidden="true" className="guiones flex-1 text-[#9aa7b0]" />
      </p>
      <h1 className={`mt-11 mb-8 ${H1}`}>{titulo}</h1>
      {children}
    </main>
  </div>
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
