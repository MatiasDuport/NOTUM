# NOTUM — SDD

## Alcance

Software interno para notarías colombianas. Automatiza solicitudes, extracción documental y generación de minutas. Debe cubrir todos los actos que requieran minuta, sus subtipos, variantes y combinaciones jurídicamente compatibles.

## Arquitectura y tecnologías

- Lenguajes: TypeScript (modo estricto), SQL, HTML y CSS.
- Frontend: React, Vite, Tailwind CSS y shadcn/ui.
- Backend: Node.js LTS, Fastify y Zod para validación de entradas y salidas de IA.
- Datos: PostgreSQL, Drizzle ORM, cola de trabajos pg-boss sobre PostgreSQL y almacenamiento privado compatible con S3.
- Autenticación: sesiones seguras mediante cookies HttpOnly y control de acceso por rol y notaría.
- IA: SDK oficial de Anthropic (`@anthropic-ai/sdk`), Claude Haiku 5.5 (`claude-haiku-5-5`) como modelo objetivo.
- Documentos: PDF.js para extraer texto, Sharp para optimizar imágenes, LiquidJS para condiciones y cláusulas, TipTap para editarlas, Docxtemplater para Word y LibreOffice, mediante Gotenberg, para convertir a PDF.
- Pruebas: Vitest y Playwright. Gestión de dependencias: pnpm. Control de versiones: Git.
- Despliegue: Docker Compose en un VPS de server4you, con la web y la API en una sola imagen, y almacenamiento S3 externo y privado.

El SDK interno `notum-sdk` centraliza la lógica notarial como módulo TypeScript del backend. Sin microservicios, agentes múltiples ni RAG inicialmente.

## Roles

| Rol | Permisos |
|---|---|
| Desarrollador | Crear, suspender, reactivar y eliminar notarías; configurar API Key, límites de consumo y trabajadores por notaría; gestionar el catálogo central y supervisar consumo. |
| Notario | Consultar cifras, actividad y estado de trámites de su notaría; conceder y revocar accesos a trabajadores. |
| Trabajador | Registrar solicitudes, cargar documentos, corregir datos, generar y descargar minutas de su notaría. |

Ningún flujo operativo requiere aprobación del notario en NOTUM. El software no sustituye las formalidades legales de autorización notarial.

## Motor universal

Catálogo versionado de actos con código oficial cuando corresponda, categoría, sinónimos, documentos, campos, reglas condicionales, plantillas, cláusulas y fuentes jurídicas. Las variantes activan requisitos y componentes reutilizables, sin crear una plantilla por combinación. Permitir incorporar configuraciones sin modificar código y distinguir actos disponibles de los aún no disponibles. El tipo de minuta es el acto principal de la solicitud; los demás se marcan entre los que admite.

## SDK y flujo

1. `searchActs`: listar los tipos de minuta por categoría y los actos compatibles que se pueden marcar en cada uno.
2. `resolveRequirements`: determinar documentación inicial y adicional mediante reglas.
3. `extractDocuments`: clasificar fotografías y PDF, extraer datos estructurados y conservar su origen; comprobar lo extraído por cálculo y cruce, y releer solo lo que quede sin respaldo. Es parte de la extracción, no una segunda validación.
4. `identifyVariants`: reconocer circunstancias y activar reglas aplicables.
5. `validateCase`: detectar faltantes y contradicciones; exigir su resolución antes de generar el resultado final. Lo que bloquea se resuelve aportándolo, corrigiendo el dato o decidiendo qué valor vale; lo demás admite constancia o "Revisado", según su efecto. Las reglas de código se reevalúan con cada cambio. La IA valida una sola vez por solicitud: las correcciones y ediciones posteriores no repiten esa validación, y un intento fallido no cuenta.
6. `generateMinute`: ensamblar cláusulas y redactar a partir de datos verificados y cláusulas del catálogo. Un dato está verificado cuando tiene un respaldo independiente o lo decidió una persona.
7. `exportMinute`: producir DOCX y PDF sin IA adicional, con el formato oficial de la escritura pública (Resolución SNR 15912 de 2018) y los renglones rellenos.
8. `liquidar`: calcular los derechos notariales, el IVA y el recaudo de la escritura con la tarifa oficial del año, y citar la norma de cada valor. Si falta un dato lo pide y no da un total; nunca impide hacer la minuta. La minuta no se cobra (Ley 1 de 1962, art. 8).

Claude interpreta, extrae y redacta; el código controla las reglas, permisos y formatos. No inventar datos ni requisitos. Cada requisito y cláusula cita una fuente oficial.

## Datos y seguridad

Entidades: notarías, usuarios, sesiones, actos, versiones del catálogo (guardadas en Git), solicitudes, documentos, consumo y eventos. Aislamiento por notaría y permisos en servidor. API Keys cifradas, archivos privados y límites aplicados antes de llamar a Claude. Proteger datos sensibles y aplicar conservación y eliminación conforme a la normativa aplicable: conservación configurable, 90 días por defecto (política de producto, no plazo legal: [PRIVACIDAD.md](PRIVACIDAD.md)). NOTUM no es archivo notarial. Desarrollador y Notario no ven el contenido de los expedientes en la aplicación. La suspensión bloquea acceso y procesamiento.

## Calidad y eficiencia

Priorizar calidad jurídica, precisión, automatización, rapidez y costo por trámite. Aprovechar texto de PDF, visión cuando sea necesaria, procesamiento paralelo limitado y reutilización de extracciones. Medir errores, correcciones, latencia y costo. Validar cobertura, minutas, variantes, datos faltantes y aislamiento mediante pruebas; permitir reintentos sin perder solicitudes.
