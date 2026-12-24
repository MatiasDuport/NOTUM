# 0001 — Monolito modular

- **Contexto:** pocas notarías, una sola persona a cargo y tareas largas de lectura y conversión de documentos.
- **Decisión:** una sola imagen con la web, la API y la cola (pg-boss sobre PostgreSQL). La lógica notarial vive en `src/sdk`, sin acceso a la base de datos.
- **Descartado:** microservicios, Redis y un servicio aparte para la cola. Más piezas que operar y copiar, sin ventaja a este tamaño.
- **Consecuencias:** se despliega y se restaura como una unidad. Si la lectura satura el servidor, la cola puede correr en otro proceso con la misma imagen.
