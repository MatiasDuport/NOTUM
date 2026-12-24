import { Tabs } from "radix-ui";
import { type FormEvent, useState } from "react";
import type { ActoAdmin, Enlace, NotariaVista, VersionVista } from "#shared/api.ts";
import { pedir } from "../api.ts";
import { EnlaceDeAcceso } from "../componentes/Enlace.tsx";
import { Aviso, Boton, Campo, Dialogo, Pregunta, useAccion, useCarga } from "../componentes/ui.tsx";
import { cuando } from "../formato.ts";

const USD = new Intl.NumberFormat("es-CO", { style: "currency", currency: "USD", minimumFractionDigits: 2 });

export function Desarrollador() {
  const pestana =
    "min-h-10 border-b-2 border-transparent px-1 text-suave data-[state=active]:border-accion data-[state=active]:text-texto";
  return (
    <Tabs.Root defaultValue="notarias" className="mx-auto max-w-6xl space-y-6">
      <Tabs.List aria-label="Qué administrar" className="flex gap-6 border-b border-linea">
        <Tabs.Trigger value="notarias" className={pestana}>
          Notarías
        </Tabs.Trigger>
        <Tabs.Trigger value="catalogo" className={pestana}>
          Catálogo
        </Tabs.Trigger>
      </Tabs.List>
      <Tabs.Content value="notarias" tabIndex={-1}>
        <Notarias />
      </Tabs.Content>
      <Tabs.Content value="catalogo" tabIndex={-1}>
        <Catalogo />
      </Tabs.Content>
    </Tabs.Root>
  );
}

type Abierto = { que: "crear" } | { que: "editar" | "clave" | "suspender" | "eliminar"; n: NotariaVista };

function Notarias() {
  const { datos: lista, error, cargar } = useCarga(() => pedir<NotariaVista[]>("GET", "/notarias"));
  const [abierto, setAbierto] = useState<Abierto>();
  const [enlace, setEnlace] = useState<{ enlace: Enlace; para: string }>();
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
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">Notarías</h1>
        <Boton variante="principal" onClick={() => setAbierto({ que: "crear" })}>
          Crear notaría
        </Boton>
      </div>
      {accion.error && <Aviso>{accion.error}</Aviso>}
      {lista.length === 0 && <p className="text-suave">Crea la primera para darle acceso a su notario.</p>}
      {lista.length > 0 && (
        <section className="overflow-x-auto" aria-label="Lista de notarías">
          <table className="w-full min-w-3xl text-left text-sm">
            <thead className="text-suave">
              <tr className="border-b border-linea">
                <th className="py-2 pr-4 font-normal">Notaría</th>
                <th className="py-2 pr-4 font-normal">Gasto del mes</th>
                <th className="py-2 pr-4 font-normal">Trabajadores</th>
                <th className="py-2 pr-4 font-normal">Datos corregidos</th>
                <th className="py-2 font-normal">Acciones</th>
              </tr>
            </thead>
            <tbody>
              {lista.map((n) => (
                <tr key={n.id} className="border-b border-linea align-top">
                  <th scope="row" className="py-3 pr-4 font-normal">
                    <span className="block font-semibold">{n.datos.nombre}</span>
                    <span className="block text-suave">{n.datos.notario}</span>
                    {n.estado === "suspendida" && <span className="block text-mal">Suspendida</span>}
                    {!n.tieneClave && (
                      <span className="block text-pregunta">Sin API key: no puede leer documentos</span>
                    )}
                  </th>
                  <td className="py-3 pr-4 tabular-nums">
                    {USD.format(n.gastoMes)} de {USD.format(n.limiteUsd)}
                    <span className="block text-suave">{n.llamadasMes} llamadas</span>
                  </td>
                  <td className="py-3 pr-4 tabular-nums">
                    {n.trabajadores} de {n.cupo}
                  </td>
                  <td className="py-3 pr-4 tabular-nums">{n.corregidosMes}</td>
                  <td className="py-1.5">
                    <div className="flex flex-wrap">
                      <Boton variante="suave" onClick={() => setAbierto({ que: "editar", n })}>
                        Editar
                        <span className="sr-only"> {n.datos.nombre}</span>
                      </Boton>
                      <Boton variante="suave" onClick={() => setAbierto({ que: "clave", n })}>
                        API key
                        <span className="sr-only"> de {n.datos.nombre}</span>
                      </Boton>
                      <Boton variante="suave" ocupado={accion.ocupado} onClick={() => darEnlace(n)}>
                        Enlace del notario
                        <span className="sr-only"> de {n.datos.nombre}</span>
                      </Boton>
                      {n.estado === "activa" ? (
                        <Boton variante="suave" onClick={() => setAbierto({ que: "suspender", n })}>
                          Suspender
                          <span className="sr-only"> {n.datos.nombre}</span>
                        </Boton>
                      ) : (
                        <Boton variante="suave" ocupado={accion.ocupado} onClick={() => reactivar(n)}>
                          Reactivar
                          <span className="sr-only"> {n.datos.nombre}</span>
                        </Boton>
                      )}
                      <Boton
                        variante="suave"
                        className="text-mal"
                        onClick={() => setAbierto({ que: "eliminar", n })}
                      >
                        Eliminar
                        <span className="sr-only"> {n.datos.nombre}</span>
                      </Boton>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
      {abierto?.que === "crear" && (
        <FormularioNotaria
          alCerrar={cerrar}
          alGuardar={(e, para = "") => {
            listo();
            if (e) setEnlace({ enlace: e, para });
          }}
        />
      )}
      {abierto?.que === "editar" && <FormularioNotaria n={abierto.n} alCerrar={cerrar} alGuardar={listo} />}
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
  alCerrar,
  alGuardar,
}: {
  n?: NotariaVista;
  alCerrar: () => void;
  alGuardar: (enlace?: Enlace, para?: string | undefined) => void;
}) {
  const { ocupado, error, correr } = useAccion();
  const enviar = (e: FormEvent<HTMLFormElement>) => {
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
        return alGuardar();
      }
      const { enlace } = await pedir<{ enlace: Enlace }>("POST", "/notarias", { ...cuerpo, correo });
      alGuardar(enlace, datos.notario);
    });
  };
  const d = n?.datos;
  return (
    <Dialogo titulo={n ? "Editar notaría" : "Crear notaría"} alCerrar={alCerrar} ancho="max-w-2xl">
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
        </div>
      </form>
    </Dialogo>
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
        className="grid gap-4 text-sm"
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

function Catalogo() {
  const { datos: actos, error, cargar } = useCarga(() => pedir<ActoAdmin[]>("GET", "/actos"));
  const { datos: versiones } = useCarga(() => pedir<VersionVista[]>("GET", "/versiones"));
  const accion = useAccion();
  if (!actos) return error ? <Aviso>{error}</Aviso> : <p className="text-suave">Cargando…</p>;
  const familias = Map.groupBy(actos, (a) => a.familia);
  const cambiar = (a: ActoAdmin) =>
    accion.correr(async () => {
      await pedir(a.retirado ? "DELETE" : "PUT", `/actos/${a.id}/retirado`);
      await cargar();
    });
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Catálogo</h1>
        <p className="mt-1 max-w-2xl text-sm text-suave">
          Retirar un acto lo quita de todas las notarías. Las solicitudes que ya lo llevan no se pueden
          descargar hasta quitarlo o devolverlo.
        </p>
      </div>
      {accion.error && <Aviso>{accion.error}</Aviso>}
      {[...familias].map(([familia, suyos]) => (
        <section key={familia} aria-label={familia}>
          <h2 className="font-semibold">{familia}</h2>
          <ul className="divide-y divide-linea text-sm">
            {suyos.map((a) => (
              <li key={a.id} className="flex min-h-11 items-center gap-4">
                <span className={`flex-1 ${a.disponible ? "" : "text-suave"}`}>{a.nombre}</span>
                {a.descargas > 0 && (
                  <span className="text-suave tabular-nums">
                    {a.descargas === 1 ? "1 minuta" : `${a.descargas} minutas`}
                  </span>
                )}
                {a.disponible || a.retirado ? (
                  <Boton variante="suave" ocupado={accion.ocupado} onClick={() => cambiar(a)}>
                    {a.retirado ? "Devolver" : "Retirar"}
                    <span className="sr-only"> {a.nombre}</span>
                  </Boton>
                ) : (
                  <span className="text-suave">Aún no disponible</span>
                )}
              </li>
            ))}
          </ul>
        </section>
      ))}
      {Boolean(versiones?.length) && (
        <section aria-label="Minutas por versión">
          <h2 className="font-semibold">Minutas por versión</h2>
          <p className="mt-1 max-w-2xl text-sm text-suave">
            Si una versión salió con un error, aquí están las notarías que descargaron minutas con ella.
          </p>
          <ul className="divide-y divide-linea text-sm">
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
