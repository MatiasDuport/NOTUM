# NOTUM — Instrucciones para agentes

- Optimiza tiempo, tokens y costo sin sacrificar precisión, seguridad ni calidad.
- Cada documento tiene una sola responsabilidad: `docs/SDD.md`, qué hace el sistema y con qué; `docs/DESIGN.md`, pantallas e interacción; `docs/adr/`, por qué se decidió; `docs/PLAN.md`, qué sigue; `docs/PRIVACIDAD.md`, datos personales e incidentes; `docs/CONTRATO.md`, modelo de contrato con el notario; `docs/PRODUCCION.md`, instalar, desplegar, copiar y restaurar; este archivo, cómo trabajar. No dupliques contenido entre ellos: enlázalo.
- Busca primero por símbolo o palabra clave. Lee solo las secciones relevantes del código y de los documentos. Amplía el contexto si hay dudas o dependencias.
- Antes de cambiar arquitectura, datos, seguridad, IA o dependencias principales, consulta el índice `docs/adr/README.md` y abre solo el ADR aplicable. Crea uno nuevo solo si cumple sus reglas.
- Reutiliza resultados vigentes. Evita releer archivos sin cambios, repetir consultas y volcar registros completos.
- Haz el cambio más sencillo que cumpla el objetivo. Reutiliza código y evita dependencias innecesarias; las necesarias, en versiones estables compatibles y fijadas en el lockfile.
- Verifica requisitos jurídicos, modelos e integraciones en fuentes oficiales. Indica cualquier incertidumbre.
- Protege datos y secretos. Cumple las reglas de acceso y aislamiento del SDD en todo cambio.
- Prueba lo afectado y amplía las pruebas según el riesgo: `pnpm check` siempre, `pnpm e2e` si cambia la aplicación y `pnpm eval` si cambian el modelo, sus instrucciones o el diccionario. Afirma solo lo comprobado.
- Responde con la mínima extensión que permita entender el resultado. Resume qué cambió, qué verificaste y qué queda pendiente, si aplica. Omite repeticiones y conserva los límites o riesgos relevantes.
