import { StrictMode, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import type { Yo } from "#shared/api.ts";
import { Fallo, pedir, SESION_TERMINADA } from "./api.ts";
import { Cabecera } from "./componentes/Cabecera.tsx";
import { Desarrollador } from "./paginas/Desarrollador.tsx";
import { Activar, Entrar } from "./paginas/Entrar.tsx";
import { Inicio } from "./paginas/Inicio.tsx";
import { Notario } from "./paginas/Notario.tsx";
import { Solicitud } from "./paginas/Solicitud.tsx";
import { ir, useRuta } from "./ruta.ts";
import "./tema.css";

function Pagina({ yo, ruta, alSalir }: { yo: Yo; ruta: string; alSalir: () => void }) {
  const de = yo.notaria ?? yo.nombre;
  if (yo.rol === "desarrollador") return <Desarrollador de={de} alSalir={alSalir} />;
  const [, id] = /^\/solicitudes\/([0-9a-f-]{36})$/.exec(ruta) ?? [];
  // Una solicitud trae su propia cabecera, con los pasos.
  if (id && yo.rol === "trabajador") return <Solicitud key={id} id={id} />;
  return (
    <>
      <Cabecera de={de} alSalir={alSalir} />
      {yo.rol === "notario" ? <Notario /> : <Inicio />}
    </>
  );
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
  const salir = async () => {
    await pedir("POST", "/salir").catch(() => {});
    setYo(null);
    ir("/", true);
  };
  return <Pagina yo={yo} ruta={ruta} alSalir={() => void salir()} />;
}

createRoot(document.getElementById("raiz") as HTMLElement).render(
  <StrictMode>
    <Aplicacion />
  </StrictMode>,
);
