import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import { purgar, repetirEliminaciones } from "#api/eliminar.ts";
import { withNotaria } from "#db/contexto.ts";
import { hayBD } from "#db/pruebas.ts";
import { eventos, sesiones, solicitudes } from "#db/schema.ts";
import type { Cambio, Rol, SolicitudVista } from "#shared/api.ts";
import { expediente } from "./expediente.ts";
import { CLAVE, enUnaFoto, foto, type Servidor, servidorDePrueba } from "./servidor.ts";

type Respuesta = Awaited<ReturnType<Servidor["app"]["inject"]>>;
type Metodo = "GET" | "POST" | "PUT" | "DELETE";
const ORIGEN = { host: "notum.test", origin: "https://notum.test" };

let s: Servidor;
/** Un navegador: guarda su cookie. */
function navegador(cookie = "") {
  const pedir = async (method: Metodo, url: string, cuerpo?: object | Buffer, headers = {}) => {
    const r = await s.app.inject({
      method,
      url,
      headers: { ...ORIGEN, ...(cookie ? { cookie } : {}), ...headers },
      ...(cuerpo ? { payload: cuerpo } : {}),
    });
    const nueva = r.headers["set-cookie"];
    if (typeof nueva === "string") cookie = nueva.split(";")[0] ?? "";
    return r;
  };
  const subir = (url: string, archivos: { nombre: string; contenido: Buffer }[]) => {
    const limite = "limite-de-prueba";
    const partes = archivos.flatMap(({ nombre, contenido }) => [
      Buffer.from(
        `--${limite}\r\ncontent-disposition: form-data; name="archivos"; filename="${nombre}"\r\ncontent-type: application/octet-stream\r\n\r\n`,
      ),
      contenido,
      Buffer.from("\r\n"),
    ]);
    const cuerpo = Buffer.concat([...partes, Buffer.from(`--${limite}--\r\n`)]);
    return pedir("POST", url, cuerpo, { "content-type": `multipart/form-data; boundary=${limite}` });
  };
  return {
    pedir,
    subir,
    entrar: (correo: string, clave = CLAVE) => pedir("POST", "/api/entrar", { correo, clave }),
  };
}
type Navegador = ReturnType<typeof navegador>;

async function adentro(correo: string): Promise<Navegador> {
  const n = navegador();
  expect((await n.entrar(correo)).statusCode).toBe(200);
  return n;
}
const ver = async (n: Navegador, id: string) =>
  (await n.pedir("GET", `/api/solicitudes/${id}`)).json<SolicitudVista>();
async function hasta(
  n: Navegador,
  id: string,
  cumple: (v: SolicitudVista) => boolean,
): Promise<SolicitudVista> {
  let v = await ver(n, id);
  for (let i = 0; i < 200 && !cumple(v); i++) {
    await new Promise((ok) => setTimeout(ok, 50));
    v = await ver(n, id);
  }
  if (cumple(v)) return v;
  const { estado, aviso, archivos, pendientes } = v;
  throw new Error(JSON.stringify([estado, aviso, archivos.map((a) => a.motivo ?? a.estado), pendientes]));
}
const quieta = (v: SolicitudVista) => v.estado !== "leyendo";
const cambiar = async (n: Navegador, v: SolicitudVista, cambio: Cambio): Promise<Respuesta> =>
  n.pedir("POST", `/api/solicitudes/${v.id}/cambios`, { version: v.version, cambio });

/** Lo único que un expediente sin dudas pregunta en una venta. */
const RECIBO = {
  tipo: "responder",
  entidad: "negocio",
  campo: "negocio.pago_recibido",
  valores: ["Todavía nada"],
} satisfies Cambio;

async function crear(n: Navegador, actos: string[]): Promise<string> {
  const r = await n.pedir("POST", "/api/solicitudes", { actos });
  expect(r.statusCode).toBe(201);
  return r.json<{ id: string }>().id;
}
async function cargar(n: Navegador, id: string, semilla: number, cuales = (_tipo: string) => true) {
  // El número es el del expediente entero: la misma pieza es siempre la misma foto.
  const piezas = expediente(semilla)
    .piezas.map(({ verdad }, i) => ({ verdad, i }))
    .filter((p) => cuales(p.verdad.tipo));
  const subidas = await Promise.all(
    piezas.map(async ({ verdad, i }) =>
      n.subir(`/api/solicitudes/${id}/archivos`, [
        { nombre: `${verdad.tipo}-${i}.jpg`, contenido: await foto(`${semilla} ${i}`, [enUnaFoto(verdad)]) },
      ]),
    ),
  );
  expect(subidas.map((r) => r.statusCode)).toEqual(piezas.map(() => 201));
}

describe.runIf(hayBD)("servidor", { timeout: 60_000 }, () => {
  beforeAll(async () => {
    s = await servidorDePrueba();
  }, 60_000);
  afterAll(() => s?.cerrar());
  beforeEach(() => {
    s.control.falla = undefined as never;
    s.control.antes = undefined as never;
    s.control.hallazgos = [];
    s.control.llamadas = [];
  });

  describe("acceso", () => {
    test("la cookie es solo de esta página y la petición también", async () => {
      const { correo } = await s.notaria();
      const n = navegador();
      expect((await n.pedir("GET", "/api/yo")).statusCode).toBe(401);
      const mal = await n.entrar(correo, "otra clave larga");
      const nadie = await n.entrar("no-existe@notum.test");
      expect([mal.statusCode, mal.body]).toEqual([401, nadie.body]);
      const bien = await n.entrar(correo.toUpperCase());
      expect(bien.headers["set-cookie"]).toMatch(
        /^__Host-notum=.*Path=\/; HttpOnly; Secure; SameSite=Strict/,
      );
      expect((await n.pedir("GET", "/api/yo")).json()).toMatchObject({ rol: "trabajador" });
      for (const origin of ["https://otro.test", "null", ""])
        expect((await n.pedir("POST", "/api/solicitudes", { actos: [] }, { origin })).statusCode).toBe(403);
      await n.pedir("POST", "/api/salir", {});
      expect((await n.pedir("GET", "/api/yo")).statusCode).toBe(401);
    });

    test("al sexto intento la cuenta espera, aunque la clave sea la buena", async () => {
      const { correo } = await s.notaria();
      const n = navegador();
      for (let i = 0; i < 6; i++) expect((await n.entrar(correo, "no es esta")).statusCode).toBe(401);
      expect((await n.entrar(correo)).statusCode).toBe(429);
    });

    test("un enlace sirve una vez y cierra lo que hubiera abierto", async () => {
      const { correoNotario, correo } = await s.notaria();
      const { servicios } = s;
      const id = (await servicios.bd.execute(sql`select id from usuarios where correo = ${correoNotario}`))
        .rows[0]?.id as string;
      const { crearEnlace } = await import("#api/acceso.ts");
      const viejo = await crearEnlace(servicios.bd, id);
      const { token } = await crearEnlace(servicios.bd, id);
      const n = navegador();
      const activar = (t: string, clave = CLAVE) => n.pedir("POST", "/api/activar", { token: t, clave });
      expect((await activar(viejo.token)).statusCode).toBe(410);
      expect((await activar(token, "corta")).statusCode).toBe(400);
      expect((await activar(token)).statusCode).toBe(204);
      expect((await activar(token)).statusCode).toBe(410);
      const notario = await adentro(correoNotario);

      const panel = (await notario.pedir("GET", "/api/notaria")).json();
      const [t] = panel.trabajadores;
      const trabajador = await adentro(correo);
      expect((await notario.pedir("POST", `/api/notaria/trabajadores/${t.id}/revocar`, {})).statusCode).toBe(
        204,
      );
      expect((await trabajador.pedir("GET", "/api/yo")).statusCode).toBe(401);
      expect((await navegador().entrar(correo)).statusCode).toBe(401);
      const nuevo = (await notario.pedir("POST", `/api/notaria/trabajadores/${t.id}/enlace`, {})).json();
      expect((await activar(nuevo.token)).statusCode).toBe(204);
      expect((await navegador().entrar(correo)).statusCode).toBe(200);
    });

    test("el segundo factor es obligatorio y cada código sirve una vez", async () => {
      const { ponerTotp } = await import("#api/acceso.ts");
      const { codigoTotp, pasoTotp, secretoTotp } = await import("#api/totp.ts");
      const id = await s.usuario("desarrollador", null, "dev-totp@notum.test");
      const secreto = secretoTotp();
      await ponerTotp(s.servicios.bd, id, secreto, s.servicios.llave);
      const entrar = (codigo?: string) =>
        navegador().pedir("POST", "/api/entrar", { correo: "dev-totp@notum.test", clave: CLAVE, codigo });
      expect((await entrar()).json().codigo).toBe("codigo");
      const codigo = codigoTotp(secreto, pasoTotp());
      expect((await entrar(codigo)).statusCode).toBe(200);
      expect((await entrar(codigo)).statusCode).toBe(401);
    });
  });

  describe("recorrido del trabajador", () => {
    test("un expediente sin dudas solo pregunta qué se ha pagado y llega a la minuta", async () => {
      const notaria = "Notaría de Versiones";
      const { correo } = await s.notaria(notaria);
      const n = await adentro(correo);
      const id = await crear(n, ["compraventa"]);
      expect((await n.pedir("GET", `/api/solicitudes/${id}/minuta.docx`)).statusCode).toBe(409);
      await cargar(n, id, 55);
      const duda = await hasta(n, id, quieta);
      expect(duda.pendientes.map((p) => p.campo)).toEqual([RECIBO.campo]);
      expect(duda.version).toBe(0);
      expect((await cambiar(n, duda, RECIBO)).statusCode).toBe(200);
      const v = await hasta(n, id, (x) => x.estado === "lista");
      expect(v.pendientes).toEqual([]);
      expect(s.control.llamadas.filter((l) => l === "revisar")).toHaveLength(1);
      expect(v.minuta.map((b) => b.base).join()).not.toContain("PENDIENTE");

      const [docx, pdf] = await Promise.all(
        ["docx", "pdf"].map((f) => n.pedir("GET", `/api/solicitudes/${id}/minuta.${f}`)),
      );
      expect(docx?.rawPayload.subarray(0, 2).toString()).toBe("PK");
      expect(pdf?.rawPayload.subarray(0, 5).toString()).toBe("%PDF-");
      // Word y PDF de la misma solicitud son una sola minuta.
      await s.usuario("desarrollador", null, "versiones@notum.test");
      const versiones = await (await adentro("versiones@notum.test")).pedir("GET", "/api/versiones");
      expect(versiones.json()).toContainEqual({
        version: s.config.VERSION,
        notaria,
        minutas: 1,
        ultima: expect.any(String),
      });

      const persona = v.entidades.find((e) => e.id.startsWith("persona:"));
      const { lugar } = persona?.datos.find((d) => d.lugar) ?? {};
      const ruta = `/api/solicitudes/${id}/archivos/${lugar?.archivo}/paginas/${lugar?.pagina}`;
      for (const r of ["", "?r=0,0,0.5,0.5", "?r=basura"]) {
        const imagen = await n.pedir("GET", ruta + r);
        expect([imagen.statusCode, imagen.headers["content-type"], imagen.headers["cache-control"]]).toEqual([
          200,
          "image/jpeg",
          "no-store",
        ]);
      }
      expect((await n.pedir("GET", ruta.replace(/\d+$/, "9"))).statusCode).toBe(404);

      const buscar = async (texto: string) =>
        (await n.pedir("POST", "/api/solicitudes/buscar", { texto })).json().map((x: { id: string }) => x.id);
      expect(await buscar(persona?.nombre.split(" ")[0] ?? "")).toEqual([id]);
      expect(await buscar("venta")).toEqual([id]);
      expect(await buscar("%")).toEqual([]);
    });

    test("un dato que falta se pregunta, se responde y la revisión con IA llega después, una vez", async () => {
      s.control.hallazgos = [
        { mensaje: "No cuadra", cita_a: "MUESTRA que no existe", cita_b: "tampoco", incompatibles: true },
      ];
      const { correo } = await s.notaria();
      const n = await adentro(correo);
      const id = await crear(n, ["compraventa"]);
      await cargar(n, id, 43);
      let v = await hasta(n, id, quieta);
      expect(v.estado).toBe("con preguntas");
      v = (await cambiar(n, v, RECIBO)).json();
      expect(s.control.llamadas).not.toContain("revisar");
      const [p] = v.pendientes;
      expect(p).toMatchObject({ efecto: "bloquea", campo: "persona.sociedad_conyugal" });
      const mal = await cambiar(n, v, {
        tipo: "responder",
        entidad: "negocio",
        campo: "negocio.precio",
        valores: ["mucha plata"],
      });
      expect([mal.statusCode, mal.json().mensaje]).toEqual([422, expect.stringContaining("250.000.000")]);
      const cambio: Cambio = {
        tipo: "responder",
        entidad: p?.entidad ?? "",
        campo: p?.campo ?? "",
        valores: [p?.opciones?.[0] ?? "no hace parte de la sociedad conyugal"],
      };
      expect((await cambiar(n, { ...v, version: 9 }, cambio)).statusCode).toBe(409);
      expect((await cambiar(n, v, cambio)).statusCode).toBe(200);
      v = await hasta(n, id, (x) => x.estado === "lista");
      expect(s.control.llamadas.filter((l) => l === "revisar")).toHaveLength(1);
      expect(v.version).toBe(2);

      // Una cláusula editada se conserva; si cambia su texto base, hay que revisarla.
      const precio = v.minuta.find((b) => b.id === "compraventa/precio");
      const parrafos = [[{ texto: "Mi redacción.", negrita: false }]];
      v = (await cambiar(n, v, { tipo: "editar", bloque: "compraventa/precio", parrafos })).json();
      expect(v.minuta.find((b) => b.id === precio?.id)).toMatchObject({
        parrafos,
        editado: true,
        revisar: false,
      });
      expect(v.estado).toBe("lista");
      const otro: Cambio = {
        tipo: "responder",
        entidad: "negocio",
        campo: "negocio.precio",
        valores: ["$999.000.000"],
      };
      v = (await cambiar(n, v, otro)).json();
      expect(v.minuta.find((b) => b.id === precio?.id)).toMatchObject({ parrafos, revisar: true });
      expect((await n.pedir("GET", `/api/solicitudes/${id}/minuta.docx`)).statusCode).toBe(409);
      expect((await n.pedir("GET", `/api/solicitudes/${id}/minuta.docx?borrador=1`)).statusCode).toBe(200);
      v = (await cambiar(n, v, { tipo: "usar-nuevo", bloque: "compraventa/precio" })).json();
      expect(v.minuta.find((b) => b.id === precio?.id)).toMatchObject({ editado: false, revisar: false });

      // Queda anotado qué campo se corrigió, nunca su valor.
      const { rows } = await s.servicios.bd.transaction(async (tx) => {
        await tx.execute(sql`select set_config('notum.rol', 'desarrollador', true)`);
        return tx.execute(sql`select detalle from eventos where solicitud_id = ${id} and tipo = 'corrigió'`);
      });
      expect(rows).toHaveLength(1);
      expect(JSON.stringify(rows)).toContain("negocio.precio");
      expect(JSON.stringify(rows)).not.toContain("999");
    });

    test("una cláusula editada con un hueco ya resuelto no sale en la versión final", async () => {
      const { correo } = await s.notaria();
      const n = await adentro(correo);
      const id = await crear(n, ["compraventa"]);
      await cargar(n, id, 43);
      let v = await hasta(n, id, quieta);
      v = (await cambiar(n, v, RECIBO)).json();
      const b = v.minuta.find((x) => x.base.includes("[PENDIENTE:"));
      const [p] = v.pendientes;
      if (!b || !p) throw new Error("La semilla 43 debe dejar un hueco");
      const editar = (parrafos: typeof b.parrafos): Cambio => ({ tipo: "editar", bloque: b.id, parrafos });
      v = (await cambiar(n, v, editar([...b.parrafos, [{ texto: "Agregado mío.", negrita: false }]]))).json();
      const { entidad = "", campo = "", opciones = [] } = p;
      v = (await cambiar(n, v, { tipo: "responder", entidad, campo, valores: opciones.slice(0, 1) })).json();
      const conserva = await cambiar(n, v, { tipo: "conservar", bloque: b.id });
      expect([conserva.statusCode, conserva.json().mensaje]).toEqual([
        422,
        expect.stringMatching(/pendiente/),
      ]);
      // Guardar otra vez el texto con el hueco tampoco la deja lista.
      expect((await cambiar(n, v, editar(b.parrafos))).statusCode).toBe(200);
      v = await hasta(n, id, quieta);
      expect(v.pendientes).toEqual([]);
      expect(v.estado).toBe("con preguntas");
      expect((await n.pedir("GET", `/api/solicitudes/${id}/minuta.docx`)).statusCode).toBe(409);
      v = (await cambiar(n, v, editar([[{ texto: "Completa.", negrita: false }]]))).json();
      expect(v.estado).toBe("lista");
    });

    test("al reemplazar un documento vuelven las cláusulas editadas que habían desaparecido", async () => {
      const { correo } = await s.notaria();
      const n = await adentro(correo);
      const id = await crear(n, ["compraventa"]);
      await cargar(n, id, 55);
      let v = await hasta(n, id, quieta);
      const suya = (x: SolicitudVista) =>
        x.minuta.find((b) => b.id.startsWith("compraventa/propiedad-horizontal/"));
      const bloque = suya(v)?.id ?? "";
      const parrafos = [[{ texto: "Mi redacción.", negrita: false }]];
      v = (await cambiar(n, v, { tipo: "editar", bloque, parrafos })).json();
      const esCertificado = (tipo: string) => tipo === "certificado-tradicion";
      const viejo = v.archivos.find((a) => a.documentos.some((d) => esCertificado(d.tipo)));
      await n.pedir("DELETE", `/api/solicitudes/${id}/archivos/${viejo?.id}`);
      v = await hasta(n, id, quieta);
      expect(suya(v)).toBeUndefined();
      // Editar otra mientras tanto no la pierde.
      const otra = v.minuta.find((b) => b.id === "compraventa/precio")?.id ?? "";
      expect((await cambiar(n, v, { tipo: "editar", bloque: otra, parrafos })).statusCode).toBe(200);
      await cargar(n, id, 55, esCertificado);
      v = await hasta(n, id, quieta);
      expect(suya(v)).toMatchObject({ id: bloque, editado: true, parrafos });
    });

    test("al corregir una cédula, la cláusula editada de esa persona se conserva y se revisa", async () => {
      const { correo } = await s.notaria();
      const n = await adentro(correo);
      const id = await crear(n, ["compraventa"]);
      await cargar(n, id, 55);
      let v = await hasta(n, id, quieta);
      const bloque = v.minuta.find((b) => b.id.startsWith("apertura/comparecencia/persona:"))?.id ?? "";
      const entidad = bloque.split("/")[2] ?? "";
      const parrafos = [[{ texto: "Mi redacción.", negrita: false }]];
      v = (await cambiar(n, v, { tipo: "editar", bloque, parrafos })).json();
      const corregir = async (de: string, numero: string) => {
        const cambio: Cambio = { tipo: "responder", entidad: de, campo: "persona.numero", valores: [numero] };
        expect((await cambiar(n, v, cambio)).statusCode).toBe(200);
        v = await hasta(n, id, quieta);
      };
      await corregir(entidad, "CC 61933158");
      const otra = "apertura/comparecencia/persona:cc-61933158";
      expect(v.minuta.find((b) => b.id === otra)).toMatchObject({ editado: true, revisar: true, parrafos });
      await corregir("persona:cc-61933158", entidad.replace("persona:cc-", "CC "));
      expect(v.minuta.find((b) => b.id === bloque)).toMatchObject({ editado: true, parrafos });
    });

    test("un valor de un billón o más se rechaza y dice hasta cuánto", async () => {
      const { correo } = await s.notaria();
      const n = await adentro(correo);
      const v = await ver(n, await crear(n, ["compraventa"]));
      const precio = { tipo: "responder", entidad: "negocio", campo: "negocio.precio" } as const;
      const r = await cambiar(n, v, { ...precio, valores: ["1.000.000.000.000"] });
      expect([r.statusCode, r.json().mensaje]).toEqual([422, expect.stringContaining("billón")]);
      expect((await cambiar(n, v, { ...precio, valores: ["999.999.999.999"] })).statusCode).toBe(200);
    });

    test("una minuta solo recibe los actos que admite", async () => {
      const { correo } = await s.notaria();
      const n = await adentro(correo);
      const mal = ["compraventa", "cancelacion-comodato"];
      expect((await n.pedir("POST", "/api/solicitudes", { actos: mal })).statusCode).toBe(422);
      const id = await crear(n, ["compraventa", "hipoteca-cerrada"]);
      const v = await ver(n, id);
      expect((await cambiar(n, v, { tipo: "actos", actos: mal })).statusCode).toBe(422);
      expect((await ver(n, id)).actos.map((a) => a.id)).toEqual(["compraventa", "hipoteca-cerrada"]);
    });

    test("sin leer: el archivo se conserva, se llena a mano y se puede quitar", async () => {
      const { correo } = await s.notaria();
      const n = await adentro(correo);
      const id = await crear(n, ["compraventa"]);
      s.control.antes = () => {
        throw Object.assign(new Error("clave mala"), { status: 401 });
      };
      await cargar(n, id, 55, (t) => t === "identidad");
      let v = await hasta(n, id, quieta);
      expect(v.archivos.map((a) => a.estado)).toEqual(v.archivos.map(() => "fallo"));
      expect(v.archivos[0]?.motivo).toMatch(/soporte/);
      const [a, b] = v.archivos;
      const llenar = (datos: Record<string, string>) =>
        ({ tipo: "llenar", archivo: a?.id ?? "", como: "identidad", datos }) as const;
      expect((await cambiar(n, v, llenar({ "negocio.precio": "1" }))).statusCode).toBe(422);
      const datos = { "persona.numero": "CC 1.234.567", "persona.nombre": "Zoila Muestra Falsa" };
      s.control.antes = undefined as never;
      v = (await cambiar(n, v, llenar(datos))).json();
      expect(v.archivos[0]).toMatchObject({ estado: "leido", documentos: [{ tipo: "identidad" }] });
      expect(v.entidades.map((e) => e.nombre).join()).toMatch(/zoila muestra falsa/i);
      v = (await n.pedir("DELETE", `/api/solicitudes/${id}/archivos/${b?.id}`)).json();
      expect(v.archivos.map((x) => x.id)).not.toContain(b?.id);
      expect((await n.pedir("POST", `/api/solicitudes/${id}/reintentar`, {})).statusCode).toBe(200);
      v = await hasta(n, id, quieta);
      expect(v.archivos.map((x) => x.estado)).toEqual(v.archivos.map(() => "leido"));
    });

    test("al llegar al límite del mes no se llama a Claude y se dice a quién acudir", async () => {
      const { correo, id: notaria } = await s.notaria();
      await s.servicios.bd.execute(sql`update notarias set limite_usd = 0 where id = ${notaria}`);
      const n = await adentro(correo);
      const id = await crear(n, ["compraventa"]);
      await cargar(n, id, 55, (t) => t === "identidad");
      const v = await hasta(n, id, quieta);
      expect(v.archivos[0]?.motivo).toMatch(/límite mensual/);
      expect(s.control.llamadas).toEqual([]);
    });

    test("redacta un campo a partir de una nota, sin guardar nada ni agregar datos", async () => {
      const { correo, id: notaria } = await s.notaria();
      const n = await adentro(correo);
      const id = await crear(n, ["poder-especial"]);
      const antes = await ver(n, id);
      const redactar = async (redaccion: string, campo = "negocio.facultades") => {
        s.control.redaccion = redaccion;
        const nota = "que venda el carro y reciba 20 millones";
        const r = await n.pedir("POST", `/api/solicitudes/${id}/redactar`, { campo, nota });
        return [r.statusCode, r.json().texto ?? r.json().codigo];
      };
      const bien = "Vender el carro y recibir 20 millones.";
      expect(await redactar(bien)).toEqual([200, bien]);
      expect(await redactar("Vender el carro por 30 millones.")).toEqual([422, "redaccion"]);
      expect(await redactar(bien, "negocio.precio")).toEqual([400, "campo"]);
      expect((await ver(n, id)).version).toBe(antes.version);
      await s.servicios.bd.execute(sql`update notarias set limite_usd = 0 where id = ${notaria}`);
      s.control.llamadas = [];
      expect(await redactar(bien)).toEqual([503, "ia"]);
      expect(s.control.llamadas).toEqual([]);
    });

    test("el mismo archivo en la misma notaría no se paga dos veces; en otra, sí", async () => {
      const una = await s.notaria();
      const n = await adentro(una.correo);
      const leer = () => s.control.llamadas.filter((l) => l === "leer").length;
      for (const esperadas of [1, 1]) {
        const id = await crear(n, []);
        await cargar(n, id, 55, (t) => t === "promesa-compraventa");
        await hasta(n, id, quieta);
        expect(leer()).toBe(esperadas);
      }
      const otra = await adentro((await s.notaria()).correo);
      const id = await crear(otra, []);
      await cargar(otra, id, 55, (t) => t === "promesa-compraventa");
      await hasta(otra, id, quieta);
      expect(leer()).toBe(2);
    });

    test("si el proceso se detiene en plena lectura, al volver la termina sin subir nada otra vez", async () => {
      const { correo } = await s.notaria();
      const n = await adentro(correo);
      const id = await crear(n, ["compraventa"]);
      let soltar = () => {};
      const quieto = new Promise<void>((ok) => {
        soltar = ok;
      });
      s.control.antes = () => quieto;
      await cargar(n, id, 55);
      await hasta(n, id, (v) => v.archivos.some((a) => a.estado === "leyendo"));
      await s.reiniciar();
      s.control.antes = undefined as never;
      soltar();
      const v = await hasta(n, id, quieta);
      expect([v.pendientes.map((p) => p.campo), v.archivos.length > 5]).toEqual([[RECIBO.campo], true]);
    });

    test("volver a subir lo mismo en la solicitud no lo duplica", async () => {
      const { correo } = await s.notaria();
      const n = await adentro(correo);
      const id = await crear(n, []);
      for (const _ of [1, 2]) await cargar(n, id, 55, (t) => t === "predial");
      expect((await hasta(n, id, quieta)).archivos).toHaveLength(1);
    });

    test("volver a subir un archivo que falló lo lee otra vez", async () => {
      const { correo } = await s.notaria();
      const n = await adentro(correo);
      const id = await crear(n, []);
      s.control.antes = () => {
        throw Object.assign(new Error("no se pudo"), { status: 400 });
      };
      await cargar(n, id, 55, (t) => t === "predial");
      expect((await hasta(n, id, quieta)).archivos.map((a) => a.estado)).toEqual(["fallo"]);
      s.control.antes = undefined as never;
      await cargar(n, id, 55, (t) => t === "predial");
      const v = await hasta(n, id, quieta);
      expect(v.archivos.map((a) => [a.estado, a.documentos.length])).toEqual([["leido", 1]]);
    });

    test("lo que no es una foto ni un PDF se rechaza al subirlo, con qué hacer", async () => {
      const { correo } = await s.notaria();
      const n = await adentro(correo);
      const id = await crear(n, []);
      const subir = (contenido: string) =>
        n.subir(`/api/solicitudes/${id}/archivos`, [{ nombre: "x", contenido: Buffer.from(contenido) }]);
      const [heic, pdf] = [await subir("ftypheic"), await subir("%PDF-1.7 dañado")];
      expect([heic.statusCode, heic.json().codigo]).toEqual([422, "archivo-formato"]);
      expect([pdf.statusCode, pdf.json().codigo]).toEqual([422, "archivo-danado"]);
      expect((await n.pedir("POST", `/api/solicitudes/${id}/archivos`, {})).statusCode).toBeLessThan(500);
    });
  });

  describe("aislamiento y roles", () => {
    test("ninguna ruta sirve a otra notaría ni a un rol que no le toca", async () => {
      const a = await s.notaria();
      const n = await adentro(a.correo);
      const id = await crear(n, ["compraventa"]);
      await cargar(n, id, 55, (t) => t === "identidad");
      const { archivos } = await hasta(n, id, quieta);

      const b = await s.notaria();
      await s.usuario("notario", b.id, "notario-otro@notum.test");
      await s.usuario("desarrollador", null, "dev@notum.test");
      const quienes: [Rol, Navegador][] = [
        ["trabajador", await adentro(b.correo)],
        ["notario", await adentro("notario-otro@notum.test")],
        ["desarrollador", await adentro("dev@notum.test")],
      ];
      const ids: Record<string, string> = {
        "/api/solicitudes/:id": id,
        "/api/notaria/trabajadores/:id": a.trabajador,
        "/api/notarias/:id": "00000000-0000-7000-8000-000000000000",
        "/api/actos/:id": "no-es-un-acto",
      };
      let probadas = 0;
      for (const { method, url, config } of s.servicios.rutas) {
        const { roles } = config;
        if (roles === "nadie") continue;
        const patron = Object.keys(ids).find((p) => url.startsWith(p));
        const destino = url
          .replace(":id", ids[patron ?? ""] ?? "")
          .replace(":archivo", archivos[0]?.id ?? "")
          .replace(":n", "1");
        expect((await navegador().pedir(method as Metodo, destino)).statusCode, `${method} ${url}`).toBe(401);
        for (const [rol, quien] of quienes) {
          const r = await quien.pedir(method as Metodo, destino, method === "GET" ? undefined : {});
          const donde = `${rol} ${method} ${url}`;
          if (!roles.includes(rol)) expect(r.statusCode, donde).toBe(404);
          // De lo ajeno, ni siquiera se sabe que existe.
          else if (patron) expect([400, 404, 406], donde).toContain(r.statusCode);
          expect(r.statusCode, donde).toBeLessThan(500);
          // El Desarrollador sí administra todas las notarías.
          if (rol !== "desarrollador") expect(r.body, donde).not.toContain(a.id);
          probadas++;
        }
      }
      expect(probadas).toBeGreaterThan(60);
      expect((await n.pedir("GET", `/api/solicitudes/${id}`)).statusCode).toBe(200);
    });

    test("suspender corta las sesiones y la lectura en curso", async () => {
      const { correo, id: notaria } = await s.notaria();
      const n = await adentro(correo);
      const dev = await adentro("dev@notum.test");
      const estado = (e: string) => dev.pedir("PUT", `/api/notarias/${notaria}/estado`, { estado: e });
      const id = await crear(n, ["compraventa"]);
      expect((await estado("suspendida")).statusCode).toBe(204);
      expect((await n.pedir("GET", `/api/solicitudes/${id}`)).statusCode).toBe(403);
      expect((await navegador().entrar(correo)).statusCode).toBe(403);
      expect((await estado("activa")).statusCode).toBe(204);
      expect((await n.pedir("GET", `/api/solicitudes/${id}`)).statusCode).toBe(200);
    });

    test("eliminar una notaría no deja filas ni archivos", async () => {
      const { correo, id: notaria } = await s.notaria("Notaría por Borrar");
      const n = await adentro(correo);
      const dev = await adentro("dev@notum.test");
      const id = await crear(n, ["compraventa"]);
      await cargar(n, id, 55, (t) => t === "identidad");
      await hasta(n, id, quieta);
      const borrar = (nombre: string) => dev.pedir("DELETE", `/api/notarias/${notaria}`, { nombre });
      expect((await borrar("otra")).statusCode).toBe(422);
      expect((await borrar("Notaría por Borrar")).statusCode).toBe(204);
      expect((await s.servicios.copias.listar(`eliminados/${notaria}/`)).join()).toContain("/notaria/");
      const { bd, almacen } = s.servicios;
      const quedan = await bd.transaction(async (tx) => {
        await tx.execute(sql`select set_config('notum.notaria', ${notaria}, true)`);
        return tx.execute(sql`select (select count(*) from solicitudes) + (select count(*) from documentos)
          + (select count(*) from eventos) + (select count(*) from consumo) + (select count(*) from usuarios where notaria_id = ${notaria}) as n`);
      });
      expect(Number(quedan.rows[0]?.n)).toBe(0);
      expect(await almacen.listar(`${notaria}/`)).toEqual([]);
    });

    test("la clave de IA se prueba al guardarla y no se vuelve a ver", async () => {
      const { id } = await s.notaria();
      const dev = await adentro("dev@notum.test");
      const poner = (clave: string) => dev.pedir("PUT", `/api/notarias/${id}/clave-ia`, { clave });
      expect((await poner("sk-ant-mala-clave")).statusCode).toBe(422);
      expect((await poner("sk-ant-buena-clave")).statusCode).toBe(204);
      const { body } = await dev.pedir("GET", "/api/notarias");
      expect(body).toContain('"tieneClave":true');
      expect(body).not.toContain("buena-clave");
    });
  });

  test("un fallo con una cédula dentro no la deja en registros, respuesta ni cola", async () => {
    const { correo } = await s.notaria();
    const n = await adentro(correo);
    const id = await crear(n, ["compraventa"]);
    const cedula = "CC 98.765.432";
    s.control.antes = () => {
      throw new Error(`Failed query: params: ${cedula}`, { cause: { code: "ECONNRESET", detalle: cedula } });
    };
    await cargar(n, id, 55, (t) => t === "identidad");
    await hasta(n, id, () => s.registros.some((l) => l.includes("ECONNRESET")));
    const { bd } = s.servicios;
    const cola = await bd.execute(sql`select output::text from pgboss.job where output is not null`);
    expect(cola.rows.length).toBeGreaterThan(0);
    const vista = await n.pedir("GET", `/api/solicitudes/${id}`);
    for (const x of [s.registros.join(), JSON.stringify(cola.rows), vista.body])
      expect(x).not.toContain("98.765");
    s.control.antes = undefined as never;
    expect((await n.pedir("DELETE", `/api/solicitudes/${id}`)).statusCode).toBe(204);
  });

  test("un trabajo se descarta si su transacción se revierte", async () => {
    const { id: notaria } = await s.notaria();
    const { bd, trabajos } = s.servicios;
    const encolar = (solicitud: string, falla: boolean) =>
      withNotaria(bd, notaria, async (tx) => {
        await trabajos.encolar(tx, "repasar", { notaria, solicitud });
        if (falla) throw new Error("se revierte");
      });
    const [no, si] = [randomUUID(), randomUUID()];
    await expect(encolar(no, true)).rejects.toThrow("se revierte");
    await encolar(si, false);
    const { rows } = await bd.execute(
      sql`select singleton_key from pgboss.job where singleton_key in (${no}, ${si})`,
    );
    expect(rows).toEqual([{ singleton_key: si }]);
  });

  test("la purga borra lo vencido y nada más, y tras restaurar una copia lo eliminado no vuelve", async () => {
    const { bd, almacen, copias } = s.servicios;
    const { correo, id: notaria } = await s.notaria();
    const n = await adentro(correo);
    const [vieja, nueva, quitada] = [
      await crear(n, ["compraventa"]),
      await crear(n, ["compraventa"]),
      await crear(n, ["compraventa"]),
    ];
    for (const id of [vieja, nueva]) await cargar(n, id, 55, (t) => t === "identidad");
    await hasta(n, vieja, quieta);
    await hasta(n, nueva, quieta);
    const pasaron = (id: string, dias: number) =>
      withNotaria(bd, notaria, (tx) =>
        tx
          .update(solicitudes)
          .set({ actualizada: sql`now() - make_interval(days => ${dias})` })
          .where(eq(solicitudes.id, id)),
      );
    await pasaron(vieja, 91);
    await pasaron(nueva, 89);
    const filas = () => withNotaria(bd, notaria, (tx) => tx.select().from(solicitudes));
    const ids = async () => (await filas()).map((f) => f.id).sort();

    // La copia nocturna tiene las tres; después se purga una y alguien borra otra.
    const copia = await filas();
    await purgar(s.servicios);
    expect(await ids()).toEqual([nueva, quitada].sort());
    expect(await almacen.listar(`${notaria}/${vieja}/`)).toEqual([]);
    expect(await almacen.listar(`${notaria}/${nueva}/`)).not.toEqual([]);
    expect((await n.pedir("DELETE", `/api/solicitudes/${quitada}`)).statusCode).toBe(204);

    await withNotaria(bd, notaria, (tx) => tx.insert(solicitudes).values(copia).onConflictDoNothing());
    expect(await ids()).toHaveLength(3);
    await repetirEliminaciones(s.servicios);
    expect(await ids()).toEqual([nueva]);
    // Lo anotado no dice de quién era.
    expect((await copias.listar(`eliminados/${notaria}/`)).join("/")).not.toMatch(/[^\w/-]/);
  });

  test("si se borra la solicitud mientras sube un archivo, no queda nada guardado", async () => {
    const { correo, id: notaria } = await s.notaria();
    const n = await adentro(correo);
    const id = await crear(n, ["compraventa"]);
    const { almacen } = s.servicios;
    const { guardar } = almacen;
    almacen.guardar = async (...a) => {
      almacen.guardar = guardar;
      expect((await n.pedir("DELETE", `/api/solicitudes/${id}`)).statusCode).toBe(204);
      await guardar(...a);
    };
    const contenido = await foto("CÉDULA", []);
    const r = await n.subir(`/api/solicitudes/${id}/archivos`, [{ nombre: "cedula.jpg", contenido }]);
    expect(r.statusCode).toBe(404);
    expect(await almacen.listar(`${notaria}/`)).toEqual([]);
  });

  test("los archivos de una subida no pasan juntos del tope", async () => {
    const { correo } = await s.notaria();
    const n = await adentro(correo);
    const id = await crear(n, ["compraventa"]);
    const contenido = Buffer.alloc(30 * 1024 * 1024);
    const r = await n.subir(`/api/solicitudes/${id}/archivos`, [
      { nombre: "a.jpg", contenido },
      { nombre: "b.jpg", contenido },
    ]);
    expect([r.statusCode, r.json().mensaje]).toEqual([422, expect.stringContaining("50 MB")]);
  });

  test("quien falla la contraseña desde otra dirección no bloquea a la persona", async () => {
    const { correo } = await s.notaria();
    const entrar = (clave: string, remoteAddress: string) =>
      s.app.inject({
        method: "POST",
        url: "/api/entrar",
        headers: ORIGEN,
        remoteAddress,
        payload: { correo, clave },
      });
    for (let i = 0; i < 6; i++) expect((await entrar("clave equivocada", "10.9.9.9")).statusCode).toBe(401);
    expect((await entrar(CLAVE, "10.9.9.9")).statusCode).toBe(429);
    expect((await entrar(CLAVE, "10.8.8.8")).statusCode).toBe(200);
  });

  test("restablecer el acceso anula la contraseña, cierra las sesiones abiertas y deja constancia", async () => {
    const { id: notaria, correoNotario } = await s.notaria();
    await s.usuario("desarrollador", null, "dev-enlaces@notum.test");
    const dev = await adentro("dev-enlaces@notum.test");
    const enlace = async () =>
      (await dev.pedir("POST", `/api/notarias/${notaria}/enlace`)).json<{ token: string }>();
    const activar = { token: (await enlace()).token, clave: CLAVE };
    expect((await navegador().pedir("POST", "/api/activar", activar)).statusCode).toBeLessThan(300);
    const notario = await adentro(correoNotario);
    expect((await notario.pedir("GET", "/api/notaria")).statusCode).toBe(200);
    await enlace();
    expect((await notario.pedir("GET", "/api/notaria")).statusCode).toBe(401);
    expect((await navegador().entrar(correoNotario)).statusCode).toBe(401);
    const hechos = await withNotaria(s.servicios.bd, notaria, (tx) => tx.select().from(eventos));
    expect(hechos.map((e) => e.tipo)).toEqual(["dio enlace al notario", "dio enlace al notario"]);
  });

  test("los registros no llevan direcciones con datos ni cuerpos", async () => {
    const { correo } = await s.notaria();
    const n = await adentro(correo);
    await n.pedir("POST", "/api/solicitudes/buscar", { texto: "Zacarías Buscado" });
    await n.pedir("GET", "/api/catalogo?x=Zacarías");
    expect(s.registros.join()).not.toMatch(/Zacar|notum\.test/);
    expect(await s.servicios.bd.select().from(sesiones).where(eq(sesiones.tipo, "enlace"))).not.toEqual([]);
  });
});
