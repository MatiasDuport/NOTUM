CREATE TABLE "actos" (
	"id" text PRIMARY KEY NOT NULL,
	"retirado" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "consumo" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "consumo_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"notaria_id" uuid NOT NULL,
	"solicitud_id" uuid,
	"operacion" text NOT NULL,
	"entrada" integer NOT NULL,
	"salida" integer NOT NULL,
	"costo" numeric(12, 6) NOT NULL,
	"ms" integer NOT NULL,
	"resultado" text NOT NULL,
	"creado" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "consumo" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "documentos" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"notaria_id" uuid NOT NULL,
	"solicitud_id" uuid NOT NULL,
	"nombre" text NOT NULL,
	"clase" text NOT NULL,
	"claves" text[] NOT NULL,
	"sha256" text NOT NULL,
	"paginas" integer NOT NULL,
	"estado" text DEFAULT 'en cola' NOT NULL,
	"motivo" text,
	"leidos" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"creado" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "documentos" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "eventos" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "eventos_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"notaria_id" uuid NOT NULL,
	"usuario_id" uuid,
	"solicitud_id" uuid,
	"tipo" text NOT NULL,
	"detalle" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"creado" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "eventos" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "notarias" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"datos" jsonb NOT NULL,
	"estado" text DEFAULT 'activa' NOT NULL,
	"clave_ia" text,
	"limite_usd" numeric(10, 2) DEFAULT 20 NOT NULL,
	"cupo" integer DEFAULT 5 NOT NULL,
	"conservacion_dias" integer DEFAULT 90 NOT NULL,
	"creada" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "sesiones" (
	"hash" text PRIMARY KEY NOT NULL,
	"usuario_id" uuid NOT NULL,
	"tipo" text NOT NULL,
	"vence" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "solicitudes" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"notaria_id" uuid NOT NULL,
	"creada_por" uuid,
	"titulo" text DEFAULT '' NOT NULL,
	"estado" text DEFAULT 'borrador' NOT NULL,
	"version" integer DEFAULT 0 NOT NULL,
	"caso" jsonb NOT NULL,
	"minuta" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"catalogo" text DEFAULT '' NOT NULL,
	"repasando" boolean DEFAULT false NOT NULL,
	"aviso" text,
	"creada" timestamp with time zone DEFAULT now() NOT NULL,
	"actualizada" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "solicitudes" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "usuarios" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"notaria_id" uuid,
	"rol" text NOT NULL,
	"nombre" text NOT NULL,
	"correo" text NOT NULL,
	"clave" text,
	"totp" text,
	"activo" boolean DEFAULT true NOT NULL,
	"creado" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "consumo" ADD CONSTRAINT "consumo_notaria_id_notarias_id_fk" FOREIGN KEY ("notaria_id") REFERENCES "public"."notarias"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "documentos" ADD CONSTRAINT "documentos_notaria_id_notarias_id_fk" FOREIGN KEY ("notaria_id") REFERENCES "public"."notarias"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "documentos" ADD CONSTRAINT "documentos_solicitud_id_solicitudes_id_fk" FOREIGN KEY ("solicitud_id") REFERENCES "public"."solicitudes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "eventos" ADD CONSTRAINT "eventos_notaria_id_notarias_id_fk" FOREIGN KEY ("notaria_id") REFERENCES "public"."notarias"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "eventos" ADD CONSTRAINT "eventos_usuario_id_usuarios_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "public"."usuarios"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sesiones" ADD CONSTRAINT "sesiones_usuario_id_usuarios_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "public"."usuarios"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "solicitudes" ADD CONSTRAINT "solicitudes_notaria_id_notarias_id_fk" FOREIGN KEY ("notaria_id") REFERENCES "public"."notarias"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "solicitudes" ADD CONSTRAINT "solicitudes_creada_por_usuarios_id_fk" FOREIGN KEY ("creada_por") REFERENCES "public"."usuarios"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "usuarios" ADD CONSTRAINT "usuarios_notaria_id_notarias_id_fk" FOREIGN KEY ("notaria_id") REFERENCES "public"."notarias"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "consumo_mes" ON "consumo" USING btree ("notaria_id","creado");--> statement-breakpoint
CREATE INDEX "documentos_solicitud" ON "documentos" USING btree ("solicitud_id");--> statement-breakpoint
CREATE INDEX "documentos_sha" ON "documentos" USING btree ("notaria_id","sha256");--> statement-breakpoint
CREATE INDEX "eventos_recientes" ON "eventos" USING btree ("notaria_id","creado");--> statement-breakpoint
CREATE INDEX "solicitudes_recientes" ON "solicitudes" USING btree ("notaria_id","actualizada");--> statement-breakpoint
CREATE UNIQUE INDEX "usuarios_correo" ON "usuarios" USING btree (lower("correo"));--> statement-breakpoint
CREATE POLICY "consumo_notaria" ON "consumo" AS PERMISSIVE FOR ALL TO public USING (notaria_id = nullif(current_setting('notum.notaria', true), '')::uuid) WITH CHECK (notaria_id = nullif(current_setting('notum.notaria', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "consumo_desarrollador" ON "consumo" AS PERMISSIVE FOR SELECT TO public USING (current_setting('notum.rol', true) = 'desarrollador');--> statement-breakpoint
CREATE POLICY "documentos_notaria" ON "documentos" AS PERMISSIVE FOR ALL TO public USING (notaria_id = nullif(current_setting('notum.notaria', true), '')::uuid) WITH CHECK (notaria_id = nullif(current_setting('notum.notaria', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "eventos_notaria" ON "eventos" AS PERMISSIVE FOR ALL TO public USING (notaria_id = nullif(current_setting('notum.notaria', true), '')::uuid) WITH CHECK (notaria_id = nullif(current_setting('notum.notaria', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "eventos_desarrollador" ON "eventos" AS PERMISSIVE FOR SELECT TO public USING (current_setting('notum.rol', true) = 'desarrollador');--> statement-breakpoint
CREATE POLICY "solicitudes_notaria" ON "solicitudes" AS PERMISSIVE FOR ALL TO public USING (notaria_id = nullif(current_setting('notum.notaria', true), '')::uuid) WITH CHECK (notaria_id = nullif(current_setting('notum.notaria', true), '')::uuid);