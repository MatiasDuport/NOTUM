import type { FastifyInstance } from "fastify";
import { Activar, Entrar, type Rol, type Yo } from "#shared/api.ts";
import type { Usuario } from "../acceso.ts";
import type { Servicios } from "../server.ts";

const yo = ({ id, nombre, rol, notaria }: Usuario): Yo => ({ id, nombre, rol, notaria });

export function rutasSesion(app: FastifyInstance, { acceso }: Servicios): void {
  const nadie = { config: { roles: "nadie" as const } };
  const todos = { config: { roles: ["desarrollador", "notario", "trabajador"] satisfies Rol[] } };
  app.post("/api/entrar", nadie, async (req, res) =>
    yo(await acceso.entrar(req, res, Entrar.parse(req.body))),
  );
  app.post("/api/activar", nadie, async (req, res) => {
    await acceso.activar(req, Activar.parse(req.body));
    return res.status(204).send();
  });
  app.post("/api/salir", nadie, async (req, res) => {
    await acceso.salir(req, res);
    return res.status(204).send();
  });
  app.get("/api/yo", todos, async (req) => yo(req.usuario as Usuario));
}
