import { Tabs } from "radix-ui";
import { type FormEvent, useState } from "react";
import type { ActoAdmin, Enlace, NotariaVista, VersionVista } from "#shared/api.ts";
import { coincide } from "../actos.ts";
import { pedir } from "../api.ts";
import { Cabecera } from "../componentes/Cabecera.tsx";
import { EnlaceDeAcceso } from "../componentes/Enlace.tsx";
import {
  Aviso,
  Boton,
  CAJA,
  Campo,
  cn,
  Dialogo,
  H1,
  H2,
  Pregunta,
  Renglon,
  useAccion,
  useCarga,
} from "../componentes/ui.tsx";
import { cuando } from "../formato.ts";

const USD = new Intl.NumberFormat("es-CO", { style: "currency", currency: "USD", minimumFractionDigits: 2 });

export function Desarrollador({ de, alSalir }: { de: string; alSalir: () => void }) {
  const pestana =
    "group min-h-11 space-y-1.5 text-suave hover:text-texto data-[state=active]:font-bold data-[state=active]:text-texto";
  const raya = (
    <span
      aria-hidden="true"
      className="guiones block text-raya group-data-[state=active]:bg-none group-data-[state=active]:bg-current group-data-[state=active]:text-texto"
    />
  );
  return (
    <Tabs.Root defaultValue="notarias">
      <Cabecera de={de} alSalir={alSalir}>
        <Tabs.List aria-label="Qué administrar" className="flex gap-7 sm:ml-4">
          <Tabs.Trigger value="notarias" className={pestana}>
            Notarías
            {raya}
          </Tabs.Trigger>
          <Tabs.Trigger value="catalogo" className={pestana}>
            Catálogo
            {raya}
          </Tabs.Trigger>
        </Tabs.List>
      </Cabecera>
      <main className="mx-auto max-w-[77rem] px-5 pt-[clamp(1rem,4vw,3.5rem)] pb-24 sm:px-8">
        <Tabs.Content value="notarias" tabIndex={-1} className="outline-none">
          <Notarias />
        </Tabs.Content>
        <Tabs.Content value="catalogo" tabIndex={-1} className="outline-none">
          <Catalogo />
        </Tabs.Content>
      </main>
    </Tabs.Root>
  );
}

type Abierto = { que: "crear" } | { que: "clave" | "suspender" | "eliminar"; n: NotariaVista };

function Notarias() {
  const { datos: lista, error, cargar } = useCarga(() => pedir<NotariaVista[]>("GET", "/notarias"));
  const [abierto, setAbierto] = useState<Abierto>();
  const [enlace, setEnlace] = useState<{ enlace: Enlace; para: string }>();
  const [administrada, setAdministrada] = useState<string>();
  const accion = useAccion();
  const cerrar = () => setAbierto(undefined);
  const listo = () => {
    cerrar();
    void cargar();
  };
  const reactivar = (n: NotariaVista) =>
    accion.correr(async () => {
      await pedir("PUT", `/notarias/${n.id}/estado`, { estado: "activa" });
      await cargar();
    });
  const darEnlace = (n: NotariaVista) =>
    accion.correr(async () =>
      setEnlace({ enlace: await pedir<Enlace>("POST", `/notarias/${n.id}/enlace`), para: n.datos.notario }),
    );
  if (!lista) return error ? <Aviso>{error}</Aviso> : <p className="text-suave">Cargando…</p>;
  const una = lista.find((n) => n.id === administrada);
  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className={H1}>Notarías</h1>
        <Boton variante="principal" onClick={() => setAbierto({ que: "crear" })}>
          Crear notaría
        </Boton>
      </div>
      {accion.error && <Aviso>{accion.error}</Aviso>}
      {lista.length === 0 && <p className="text-suave">Crea la primera para darle acceso a su notario.</p>}
      {lista.length > 0 && (
        <section className="panel relative overflow-x-auto p-3 sm:px-7" aria-label="Lista de notarías">
          <table className="w-full min-w-3xl text-left">
            <thead className="text-sm text-suave">
              <tr>
                <th className="py-3 pr-6 font-normal">Notaría</th>
                <th className="py-3 pr-6 font-normal">Gasto del mes</th>
                <th className="py-3 pr-6 font-normal">Trabajadores</th>
                <th className="py-3 pr-6 font-normal">Datos corregidos</th>
                <th className="py-3 font-normal">
                  <span className="sr-only">Acciones</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {lista.map((n) => {
                const usado = n.limiteUsd ? n.gastoMes / n.limiteUsd : 0;
                return (
                  <tr key={n.id} className="border-linea border-t">
                    <th scope="row" className="py-4 pr-6 font-normal">
                      <span className="block font-bold">{n.datos.nombre}</span>
                      <span className="block text-sm text-suave">{n.datos.notario}</span>
                      {n.estado === "suspendida" && (
                        <span className="block text-sm text-mal">Suspendida</span>
                      )}
                      {!n.tieneClave && (
                        <span className="block text-sm text-pregunta">
                          Sin API key: no puede leer documentos
                        </span>
                      )}
                      {usado >= 0.8 && (
                        <span className="block text-sm text-pregunta">
                          {usado >= 1 ? "Llegó a su límite del mes" : "Cerca de su límite del mes"}
                        </span>
                      )}
                    </th>
                    <td className="min-w-56 py-4 pr-6 tabular-nums">
                      {USD.format(n.gastoMes)} de {USD.format(n.limiteUsd)}
                      <Renglon avance={usado} className={cn("my-1.5", usado >= 0.8 && "text-pregunta")} />
                      <span className="block text-sm text-suave">{n.llamadasMes} llamadas</span>
                    </td>
                    <td className="py-4 pr-6 tabular-nums">
                      {n.trabajadores} de {n.cupo}
                    </td>
                    <td className="py-4 pr-6 tabular-nums">{n.corregidosMes}</td>
                    <td className="py-4 text-right">
                      <Boton
                        aria-expanded={n.id === administrada}
                        className={cn(n.id === administrada && "ring-2 ring-texto")}
                        onClick={() => setAdministrada(n.id === administrada ? undefined : n.id)}
                      >
                        Administrar
                        <span className="sr-only"> {n.datos.nombre}</span>
                      </Boton>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>
      )}
      {una && (
        <section key={una.id} aria-labelledby="administrar" className="panel space-y-7 p-6 sm:p-8">
          <h2 id="administrar" className={H2}>
            {una.datos.nombre}
          </h2>
          <div className="flex flex-wrap gap-x-5 gap-y-1">
            <Boton variante="suave" className="pl-0" onClick={() => setAbierto({ que: "clave", n: una })}>
              {una.tieneClave ? "Cambiar API key" : "Poner API key"}
            </Boton>
            <Boton variante="suave" ocupado={accion.ocupado} onClick={() => darEnlace(una)}>
              Enlace para su notario
            </Boton>
            {una.estado === "activa" ? (
              <Boton variante="suave" onClick={() => setAbierto({ que: "suspender", n: una })}>
                Suspender notaría
              </Boton>
            ) : (
              <Boton variante="suave" ocupado={accion.ocupado} onClick={() => reactivar(una)}>
                Reactivar notaría
              </Boton>
            )}
            <Boton
              variante="suave"
              className="text-mal"
              onClick={() => setAbierto({ que: "eliminar", n: una })}
            >
              Eliminar notaría
            </Boton>
          </div>
          <FormularioNotaria n={una} alGuardar={() => void cargar()} />
        </section>
      )}
      {abierto?.que === "crear" && (
        <Dialogo titulo="Crear notaría" alCerrar={cerrar} ancho="max-w-3xl">
          <FormularioNotaria
            alGuardar={(e, para = "") => {
              listo();
              if (e) setEnlace({ enlace: e, para });
            }}
          />
        </Dialogo>
      )}
      {abierto?.que === "clave" && <ClaveIA n={abierto.n} alCerrar={cerrar} alGuardar={listo} />}
      {abierto?.que === "suspender" && (
        <Pregunta
          titulo={`Suspender ${abierto.n.datos.nombre}`}
          boton="Suspender"
          alCerrar={cerrar}
          alConfirmar={async () => {
            await pedir("PUT", `/notarias/${abierto.n.id}/estado`, { estado: "suspendida" });
            await cargar();
          }}
        >
          <p>Todas sus personas salen de inmediato y se detiene la lectura en curso. No se borra nada.</p>
        </Pregunta>
      )}
      {abierto?.que === "eliminar" && <Eliminar n={abierto.n} alCerrar={cerrar} alGuardar={listo} />}
      {enlace && <EnlaceDeAcceso {...enlace} alCerrar={() => setEnlace(undefined)} />}
    </div>
  );
}

const campos = (e: FormEvent<HTMLFormElement>) => {
  e.preventDefault();
  return Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
};

function FormularioNotaria({
  n,
  alGuardar,
}: {
  n?: NotariaVista;
  alGuardar: (enlace?: Enlace, para?: string | undefined) => void;
}) {
  const { ocupado, error, correr } = useAccion();
  const [guardada, setGuardada] = useState(false);
  const enviar = (e: FormEvent<HTMLFormElement>) => {
    setGuardada(false);
    const { correo, limiteUsd, cupo, conservacionDias, ...datos } = campos(e);
    const cuerpo = {
      datos,
      limiteUsd: Number(limiteUsd),
      cupo: Number(cupo),
      conservacionDias: Number(conservacionDias),
    };
    void correr(async () => {
      if (n) {
        await pedir("PUT", `/notarias/${n.id}`, cuerpo);
        setGuardada(true);
        return alGuardar();
      }
      const { enlace } = await pedir<{ enlace: Enlace }>("POST", "/notarias", { ...cuerpo, correo });
      alGuardar(enlace, datos.notario);
    });
  };
  const d = n?.datos;
  return (
    <form onSubmit={enviar} className="grid gap-4 sm:grid-cols-2">
      <Campo
        className="sm:col-span-2"
        etiqueta="Nombre, como va en la escritura"
        name="nombre"
        defaultValue={d?.nombre}
        placeholder="Notaría Primera del Círculo de Cali"
        minLength={3}
        required
      />
      <Campo etiqueta="Municipio" name="municipio" defaultValue={d?.municipio} minLength={2} required />
      <Campo
        etiqueta="Departamento"
        name="departamento"
        defaultValue={d?.departamento}
        minLength={2}
        required
      />
      <Campo etiqueta="Quién es notario" name="notario" defaultValue={d?.notario} minLength={3} required />
      <Campo
        etiqueta="Su cargo"
        name="cargo"
        defaultValue={d?.cargo}
        placeholder="Notario Primero, Notaria encargada…"
        minLength={3}
        required
      />
      {!n && (
        <Campo
          className="sm:col-span-2"
          etiqueta="Correo del notario"
          name="correo"
          type="email"
          ayuda="Con él va a entrar."
          required
        />
      )}
      <Campo
        etiqueta="Límite de IA al mes, en dólares"
        name="limiteUsd"
        type="number"
        min={0}
        max={10000}
        step="0.01"
        defaultValue={n?.limiteUsd ?? 20}
        required
      />
      <Campo
        etiqueta="Trabajadores que puede tener"
        name="cupo"
        type="number"
        min={1}
        max={200}
        defaultValue={n?.cupo ?? 5}
        required
      />
      <Campo
        etiqueta="Días que se conserva un expediente"
        name="conservacionDias"
        type="number"
        min={7}
        max={3650}
        defaultValue={n?.conservacionDias ?? 90}
        ayuda="Desde su última actividad. Después se borra."
        required
      />
      <div className="space-y-3 sm:col-span-2">
        {error && <Aviso>{error}</Aviso>}
        <Boton type="submit" variante="principal" ocupado={ocupado}>
          {n ? "Guardar cambios" : "Crear notaría"}
        </Boton>
        {guardada && <Aviso tono="listo">Cambios guardados</Aviso>}
      </div>
    </form>
  );
}

function ClaveIA({
  n,
  alCerrar,
  alGuardar,
}: {
  n: NotariaVista;
  alCerrar: () => void;
  alGuardar: () => void;
}) {
  const { ocupado, error, correr } = useAccion();
  return (
    <Dialogo titulo={`API key de ${n.datos.nombre}`} alCerrar={alCerrar}>
      <form
        className="grid gap-4"
        onSubmit={(e) => {
          const { clave } = campos(e);
          void correr(async () => {
            await pedir("PUT", `/notarias/${n.id}/clave-ia`, { clave });
            alGuardar();
          });
        }}
      >
        <Campo
          etiqueta={n.tieneClave ? "API key nueva de Claude" : "API key de Claude"}
          ayuda="Se comprueba al guardarla y no se vuelve a mostrar."
          name="clave"
          type="password"
          autoComplete="off"
          minLength={10}
          required
          autoFocus
        />
        {error && <Aviso>{error}</Aviso>}
        <Boton type="submit" variante="principal" ocupado={ocupado}>
          Guardar API key
        </Boton>
      </form>
    </Dialogo>
  );
}

function Eliminar({
  n,
  alCerrar,
  alGuardar,
}: {
  n: NotariaVista;
  alCerrar: () => void;
  alGuardar: () => void;
}) {
  const { ocupado, error, correr } = useAccion();
  return (
    <Dialogo titulo={`Eliminar ${n.datos.nombre}`} alCerrar={alCerrar}>
      <form
        className="grid gap-4"
        onSubmit={(e) => {
          const { nombre } = campos(e);
          void correr(async () => {
            await pedir("DELETE", `/notarias/${n.id}`, { nombre });
            alGuardar();
          });
        }}
      >
        <p>Se borran sus personas, solicitudes, documentos y minutas. No se puede deshacer.</p>
        <Campo
          etiqueta={`Escribe "${n.datos.nombre}" para confirmar`}
          name="nombre"
          autoComplete="off"
          required
        />
        {error && <Aviso>{error}</Aviso>}
        <Boton type="submit" variante="peligro" ocupado={ocupado}>
          Eliminar notaría
        </Boton>
      </form>
    </Dialogo>
  );
}

const TANDA = 10;
function Catalogo() {
  const { datos: actos, error, cargar } = useCarga(() => pedir<ActoAdmin[]>("GET", "/actos"));
  const [texto, setTexto] = useState("");
  const [cuantos, setCuantos] = useState(TANDA);
  const { datos: versiones } = useCarga(() => pedir<VersionVista[]>("GET", "/versiones"));
  const accion = useAccion();
  if (!actos) return error ? <Aviso>{error}</Aviso> : <p className="text-suave">Cargando…</p>;
  const suyos = actos.filter((a) => coincide(`${a.nombre} ${a.familia}`, texto.trim()));
  const retirados = suyos.filter((a) => a.retirado);
  const demas = suyos.filter((a) => !a.retirado);
  const visibles = demas.slice(0, cuantos);
  const cambiar = (a: ActoAdmin) =>
    accion.correr(async () => {
      await pedir(a.retirado ? "DELETE" : "PUT", `/actos/${a.id}/retirado`);
      await cargar();
    });
  const fila = (a: ActoAdmin) => (
    <li key={a.id} className="flex min-h-15 flex-wrap items-center gap-x-6 py-2">
      <span className="min-w-0 flex-1 basis-40">
        <span className={cn("block", !a.disponible && "text-suave")}>{a.nombre}</span>
        <span className="block text-sm text-suave">
          {a.familia}
          {a.descargas > 0 && `, ${a.descargas === 1 ? "1 minuta" : `${a.descargas} minutas`}`}
        </span>
      </span>
      {a.disponible || a.retirado ? (
        <Boton variante="suave" className="px-0" ocupado={accion.ocupado} onClick={() => cambiar(a)}>
          {a.retirado ? "Devolver" : "Retirar"}
          <span className="sr-only"> {a.nombre}</span>
        </Boton>
      ) : (
        <span className="text-sm text-suave">No disponible</span>
      )}
    </li>
  );
  return (
    <div className="space-y-8">
      <div>
        <h1 className={H1}>Catálogo</h1>
        <p className="mt-4 max-w-2xl text-suave">
          Retirar un acto lo quita de todas las notarías. Las solicitudes que ya lo llevan no se pueden
          descargar hasta quitarlo o devolverlo.
        </p>
      </div>
      <label className="block">
        <span className="mb-1.5 block text-suave">Buscar un acto</span>
        <input
          type="search"
          value={texto}
          onChange={(e) => {
            setTexto(e.target.value);
            setCuantos(TANDA);
          }}
          placeholder="Venta, poder, hipoteca…"
          className={cn(CAJA, "min-h-16 px-6 text-lg")}
        />
      </label>
      {accion.error && <Aviso>{accion.error}</Aviso>}
      {suyos.length === 0 && <p className="text-suave">Ningún acto coincide. Prueba con otra palabra.</p>}
      {retirados.length > 0 && (
        <section aria-labelledby="retirados" className="panel px-5 pt-6 pb-3 sm:px-7">
          <h2 id="retirados" className={H2}>
            Retirados
          </h2>
          <ul className="mt-2 divide-y divide-linea">{retirados.map(fila)}</ul>
        </section>
      )}
      {demas.length > 0 && (
        <ul className="panel divide-y divide-linea px-5 py-3 sm:px-7">{visibles.map(fila)}</ul>
      )}
      {demas.length > visibles.length && (
        <Boton className="font-bold" onClick={() => setCuantos(demas.length)}>
          Ver {demas.length - visibles.length} más
        </Boton>
      )}
      {Boolean(versiones?.length) && (
        <section aria-labelledby="versiones" className="panel space-y-3 p-6 sm:p-7">
          <h2 id="versiones" className={H2}>
            Minutas por versión
          </h2>
          <p className="max-w-2xl text-suave">
            Si una versión salió con un error, aquí están las notarías que descargaron minutas con ella.
          </p>
          <ul className="divide-y divide-linea">
            {versiones?.map((v) => (
              <li key={`${v.version} ${v.notaria}`} className="flex min-h-11 flex-wrap items-center gap-x-4">
                <span className="flex-1">{v.notaria}</span>
                <span className="text-suave">versión {v.version.slice(0, 7)}</span>
                <span className="text-suave tabular-nums">
                  {v.minutas === 1 ? "1 minuta" : `${v.minutas} minutas`}, la última {cuando(v.ultima)}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
