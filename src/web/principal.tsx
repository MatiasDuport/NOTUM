import { StrictMode, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import type { Yo } from "#shared/api.ts";
import { Fallo, pedir, SESION_TERMINADA } from "./api.ts";
import { Aviso, Boton } from "./componentes/ui.tsx";
import { Desarrollador } from "./paginas/Desarrollador.tsx";
import { Activar, Entrar } from "./paginas/Entrar.tsx";
import { Inicio } from "./paginas/Inicio.tsx";
import { Notario } from "./paginas/Notario.tsx";
import { Nueva, Solicitud } from "./paginas/Solicitud.tsx";
import { enlace, ir, useRuta } from "./ruta.ts";
import "./tema.css";

function Pagina({ yo, ruta }: { yo: Yo; ruta: string }) {
  if (yo.rol === "desarrollador") return <Desarrollador />;
  if (yo.rol === "notario") return <Notario />;
  if (ruta === "/nueva") return <Nueva />;
  const [, id] = /^\/solicitudes\/([0-9a-f-]{36})$/.exec(ruta) ?? [];
  return id ? <Solicitud key={id} id={id} /> : <Inicio />;
}

function Aplicacion() {
  const ruta = useRuta();
  const [yo, setYo] = useState<Yo | null>();
  const [aviso, setAviso] = useState<string>();
  useEffect(() => {
    const terminada = (e: Event) => {
      setYo(null);
      setAviso((e as CustomEvent<string>).detail);
    };
    addEventListener(SESION_TERMINADA, terminada);
    pedir<Yo>("GET", "/yo").then(setYo, (e) => {
      setYo(null);
      // Al abrir la página por primera vez no hay nada que avisar.
      setAviso(e instanceof Fallo && e.codigo === "sesion" ? undefined : (e as Error).message);
    });
    return () => removeEventListener(SESION_TERMINADA, terminada);
  }, []);

  if (ruta === "/activar") return <Activar />;
  if (yo === undefined) return null;
  if (!yo)
    return (
      <Entrar
        aviso={aviso}
        alEntrar={(quien) => {
          setAviso(undefined);
          setYo(quien);
        }}
      />
    );
  return (
    <div className="min-h-dvh">
      <header className="flex items-center gap-4 border-b border-linea px-4 py-2 sm:px-6">
        <a {...enlace("/")} className="text-lg font-semibold tracking-wide">
          NOTUM
        </a>
        <p className="ml-auto min-w-0 truncate text-sm text-suave">
          {yo.nombre}
          {yo.notaria && <span className="hidden sm:inline">, {yo.notaria}</span>}
        </p>
        <Boton
          variante="suave"
          onClick={async () => {
            await pedir("POST", "/salir").catch(() => {});
            setYo(null);
            ir("/", true);
          }}
        >
          Salir
        </Boton>
      </header>
      {aviso && <Aviso>{aviso}</Aviso>}
      <main className="px-4 py-6 sm:px-6">
        <Pagina yo={yo} ruta={ruta} />
      </main>
    </div>
  );
}

createRoot(document.getElementById("raiz") as HTMLElement).render(
  <StrictMode>
    <Aplicacion />
  </StrictMode>,
);
