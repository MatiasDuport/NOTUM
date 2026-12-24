import { type FormEvent, type ReactNode, useState } from "react";
import type { Yo } from "#shared/api.ts";
import { Fallo, pedir } from "../api.ts";
import { Aviso, Boton, Campo, useAccion } from "../componentes/ui.tsx";
import { ir } from "../ruta.ts";

const Marco = ({ titulo, children }: { titulo: string; children: ReactNode }) => (
  <main className="mx-auto grid min-h-dvh max-w-sm content-center gap-5 p-6">
    <div>
      <p className="mb-6 text-xl font-semibold tracking-wide">NOTUM</p>
      <h1 className="text-2xl font-semibold">{titulo}</h1>
    </div>
    {children}
  </main>
);
const valor = (e: FormEvent<HTMLFormElement>, nombre: string) =>
  String(new FormData(e.currentTarget).get(nombre) ?? "");

export function Entrar({ aviso, alEntrar }: { aviso: string | undefined; alEntrar: (yo: Yo) => void }) {
  const { ocupado, error, correr } = useAccion();
  const [conCodigo, setConCodigo] = useState(false);
  return (
    <Marco titulo="Entrar">
      <form
        className="grid gap-4"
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
          Si olvidaste la contraseña, pide un enlace nuevo a quien te dio el acceso.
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
        className="grid gap-4"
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
