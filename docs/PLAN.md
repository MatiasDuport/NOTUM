# NOTUM — Plan de desarrollo

**Meta:** que un trabajador de notaría elija el tipo de minuta y sus actos, suba fotos o PDF y descargue una minuta correcta en Word o PDF, respondiendo solo lo que el sistema no pueda resolver con certeza.

La **parte A** es lo que apruebas. La **parte B** es la especificación para quien ejecute.

---

# A. Para decidir

## 1. Contexto

Hoy existen cuatro documentos y ningún código, repositorio Git ni marca. El SDD pide cubrir todos los actos que requieran minuta: cientos de códigos oficiales en unas 13 familias. El riesgo principal no es la web: es leer mal un documento sin que nadie lo note, o repetir una cláusula equivocada en todas las minutas. Por eso cada dato necesita un respaldo independiente, la lectura se demuestra antes de construir pantallas y agregar un acto es agregar datos, no código.

**Tus decisiones (23-dic-2026)**
- **Tipo de minuta:** el trabajador elige el trámite y marca los actos que lleva, entre los que esa minuta admite. Todas las notarías ven el catálogo disponible completo, sin configurarlo.
- **Autonomía:** ninguna confirmación obligatoria por documento. El sistema comprueba, cruza y relee solo; una persona atiende excepciones. Se activa cuando esté demostrado.
- **Cédulas:** solo en foto o PDF, leídas con la visión de Claude. Sin MRZ ni códigos de barras.
- **Formato:** las minutas salen con el formato oficial de la escritura pública (§2).
- **Modelo:** Claude Haiku 5.5 en todo.
- Se elimina la validación jurídica especializada previa (cambio exacto en §11).
- Tema oscuro neutro por ahora; la marca se incorpora después en un solo archivo.
- Producción en un servidor de server4you.
- Busqué documentos de prueba en internet, como pediste: los que circulan traen datos reales de personas o no permiten su uso. Las pruebas usarán muestras sintéticas propias, con el diseño tomado de guías oficiales.

## 2. Cómo funcionará

1. **Seleccionar** el tipo de minuta, como una compraventa, y marcar los actos que lleva. NOTUM ofrece solo los que se pueden combinar con ella, como cancelar una hipoteca o constituir otra, y muestra los documentos iniciales. Las variantes, como propiedad horizontal o apoderado, no se eligen: salen de los documentos o, si faltan, se preguntan.
2. **Cargar** fotos o PDF sin clasificarlos. Claude lee cada archivo; el código comprueba lo leído y lo cruza con los demás. Lo que quede sin respaldo se vuelve a leer varias veces, cada una sobre una versión distinta de la imagen.
3. **Verificar** solo excepciones: una duda con su imagen y las opciones leídas, una contradicción real o algo que ningún documento trae, como el estado civil si no hay promesa. Sin excepciones, el paso se salta. Todo dato se puede consultar y corregir.
4. **Revisión con IA:** una llamada, una única vez, cuando el caso ya cumple todas las reglas.
5. **Descargar.** El código arma la minuta por cláusulas, el trabajador la edita y la baja en Word o PDF, ya con el formato notarial y sin IA.

**Formato de la minuta.** Ninguna norma fija la letra ni los márgenes de la minuta; sí los de la escritura que se imprime en papel notarial (Resolución 15912 de 2018 de la Superintendencia de Notariado). NOTUM usa ese formato, para que el texto pase al papel sin rehacerlo:

| Aspecto | Cómo sale | De dónde viene |
|---|---|---|
| Letra e interlineado | Arial 12, a 1,5 | Resolución 15912 |
| Texto | Justificado, sin renglones en blanco y con al menos 32 por página | Resolución 15912 |
| Hoja y márgenes | Carta: 3 cm arriba, 3 a la izquierda, 2 a la derecha y 0,9 abajo; en el reverso se invierten izquierda y derecha | Resolución 15912 |
| Espacios sobrantes | Guiones hasta el margen, que se ajustan solos al editar en Word | Decreto 960, art. 18 |
| Números | Todos en letras y la cifra entre paréntesis, también cédulas, NIT, matrículas y direcciones; si difieren, valen las letras. Un nombre propio o un texto que se copia tal cual queda como viene | Decreto 960, art. 19, que no exceptúa identificadores |
| Sangría | Ninguna | No hay norma, y los modelos de notarías que medí no la usan |
| Títulos, cláusulas y nombres | Mayúscula y negrilla: PRIMERA, SEGUNDA… | Costumbre |
| Inicio | Datos del inmueble, actos con su valor y personas | Costumbre: lo traen 4 de 5 modelos |

El número y la fecha de la escritura, las hojas usadas, los derechos y las firmas quedan por llenar en la notaría. En papel notarial se imprime el Word: el PDF sale con una letra equivalente a Arial, del mismo ancho.

**Cuándo acepta un dato sin preguntar.** Una lectura nunca vale sola, tampoco para decir que algo no consta. Necesita uno de estos respaldos:

| Respaldo | Ejemplo |
|---|---|
| Cálculo del código | Los dueños, hipotecas y embargos vigentes salen de las anotaciones del certificado, que siempre se releen |
| Cruce entre documentos | La cédula y la promesa traen el mismo nombre con el mismo número |
| Relectura | Cuatro lecturas iguales de hasta seis, cada una sobre una versión distinta de la imagen y sin ver las anteriores. Lo que no se distingue se marca; no se adivina |

Además, el código descarta toda lectura que no cuadre: un precio en letras distinto al de cifras, un dígito del NIT equivocado o anotaciones que faltan.

**Cómo se demuestra antes de activarlo**
1. **Fase 1:** 300 expedientes sintéticos en foto y PDF, también fotocopiados y escaneados.
2. **Antes del piloto:** 300 expedientes que la notaría ya firmó. El sistema los procesa solo, se compara con la escritura firmada y una persona revisa únicamente las diferencias. Cuesta unos US$15 de Claude. Lo que una escritura no dice, como un embargo ya levantado, solo lo cubren los sintéticos.
3. **Activación** por tipo de documento, donde no falle; el resto pide un clic de confirmación. Cero errores en 300 equivale a menos de 1 % de expedientes con algún error sin aviso, con 95 % de confianza.

Simulé la regla con tasas de error supuestas: entre 0,04 % y 1,2 % de expedientes con un error sin aviso (13–33 % con una sola lectura) y entre 58 % y 94 % sin preguntas. Si la IA nunca reconociera lo que no alcanza a leer, el error llegaría al 8 %. Esto justifica el diseño, pero no demuestra nada sobre documentos reales ni asegura las metas de §5: eso lo decide la fase 1.

**Costo de operación estimado:** cerca de US$0,05 de Claude por expediente típico (de 0,02 a 0,12) y US$13,94 al mes de servidor, sin impuestos, más dominio y almacenamiento (menos de US$2 al mes por 100 GB). Los plazos se estiman al cerrar la fase 1, con mediciones.

## 3. Simplificaciones y mejoras

| En lugar de | Se hace |
|---|---|
| Editor visual y tabla de versiones del catálogo | Archivos en `catalogo/`: Git guarda las versiones, se validan solos y se despliegan con la aplicación. La pantalla del Desarrollador lista y retira actos |
| Una plantilla por combinación de actos | Cláusulas reutilizables con condiciones y un solo DOCX base |
| Redacción libre con IA desde el inicio | Cláusulas armadas por código; la IA redacta cuando llegue el primer acto que lo necesite (poder especial, fase 6) |
| Un editor tipo Word dentro de la web | Edición por cláusula (párrafos y negrita); la letra, los márgenes y los guiones los pone la plantilla |
| Varios servicios, Redis y WebSockets | Una sola imagen con web y API, la cola dentro de PostgreSQL y consulta periódica desde la web |
| Guardar cada DOCX y PDF | Se generan al descargar |
| Servicio de correo | Enlaces de activación de un solo uso que se copian y envían |

**Mejoras sobre el SDD y el DESIGN**
1. La IA no interpreta el estado del inmueble: transcribe las anotaciones del certificado, y el código calcula dueños, hipotecas y embargos vigentes.
2. Cada requisito declara su efecto: bloquea, se subsana con constancia o advierte. Evita bloqueos que la ley no exige.
3. El sistema propone los actos que faltan: una hipoteca vigente en el certificado sugiere marcar su cancelación, y una afectación a vivienda familiar la exige.
4. Los textos que imponen bancos o abogados se insertan literales.
5. Se puede descargar un BORRADOR con los pendientes marcados.

## 4. Fases

| Fase | Qué obtienes | Depende de |
|---|---|---|
| 0. Base | Documentos al día, repositorio, formatos de datos y verificación automática | — |
| 1. Lectura demostrada | Una lectura que se comprueba sola, con sus errores, preguntas, costo y tiempo medidos en 300 expedientes sintéticos | 0 |
| 2. Motor y minuta | Tres tipos de minuta (cancelación de hipoteca, compraventa urbana e hipoteca abierta), que se combinan entre sí, y el patrimonio de familia dentro de la compraventa; con muestras en Word y PDF, en el formato de la escritura | 0 |
| 3. Flujo del trabajador | La aplicación, usable de principio a fin | 1 y 2 |
| 4. Desarrollador y Notario | Administración, límites, consumo y supervisión | 3 |
| 5. Producción y piloto | NOTUM en server4you, la automatización demostrada con 300 expedientes firmados, y 50 trámites reales sin errores críticos y en menos tiempo que hoy | 4 |
| 6. Cobertura | Los tipos de minuta de las 13 familias | 1 y 2 |

Las fases 1 y 2 avanzan en paralelo. La 6 puede avanzar junto a la 3, la 4 y la 5. La prueba con expedientes firmados puede adelantarse: solo necesita las fases 1 y 2 y el contrato de datos.

## 5. Supuestos, riesgos y exclusiones

**Supuestos que apruebas con este plan**
1. El texto de las cláusulas es central e igual para todas las notarías; cada una aporta sus datos.
2. Todos los trabajadores de una notaría ven sus solicitudes. El Notario ve cifras y estados; el Desarrollador, configuración y consumo: ninguno de los dos ve expedientes en la aplicación. Quien administra el servidor y guarda la llave de las copias (tú) sí podría abrirlos.
3. Cada notaría usa su propia API key, en un workspace separado de tu organización de Anthropic y con tope de gasto también allí. La factura de todas te llega a ti.
4. Los datos quedan en Estados Unidos, país que la SIC lista con protección adecuada, en manos de tres proveedores: server4you (base de datos), Cloudflare (documentos y copias) y Anthropic (lectura).
5. NOTUM no es archivo. Un expediente se borra 90 días después de su última actividad (configurable) y sale de las copias 31 días más tarde; los documentos subidos no tienen respaldo aparte. Anthropic conserva lo enviado 30 días, o nada si aprueba la retención cero, salvo lo que marquen sus filtros: hasta 2 años.
6. Umbrales que propongo: menos de 1 % de expedientes con algún error sin aviso, 9 de cada 10 sin preguntas por dudas de lectura y una revisión con IA que halle el 90 % de las contradicciones sembradas sin inventar ninguna.
7. La minuta no lleva el lugar de expedición de la cédula: la ley pide decir con qué documento se identifica cada persona (Decreto 960, art. 24), y ese dato, que solo consta en la cédula, casi duplica las relecturas. Los modelos de notarías que revisé sí lo traen, por costumbre: si la notaría piloto lo pide, se agrega.
8. Hay un solo formato para todas las notarías, el oficial. Si una usa otro papel, se agrega.

| Riesgo | Mitigación |
|---|---|
| Sin validación jurídica previa, un error en una cláusula se repite en todas las minutas | Fuente oficial obligatoria, casos de prueba por acto, contraste de cada cláusula con su fuente por una segunda IA, registro de la versión usada y control de legalidad del notario. Ninguna persona revisa las cláusulas antes del piloto: recomiendo, sin exigirlo, que alguien de la notaría lea las cuatro minutas tipo |
| Varias lecturas repiten el mismo error y nadie lo ve | Es más probable con un solo modelo: por eso cada relectura cambia la imagen, se exigen cuatro iguales y se cruzan documentos. La fase 1 mide cuánto ocurre. Anthropic desaconseja usar la visión de Claude sin supervisión humana cuando se exige precisión perfecta: por eso solo se activa lo demostrado y el notario conserva el control de legalidad |
| La notaría no puede entregar 300 expedientes firmados | Los trámites del piloto suman para la misma cuenta, con un clic por documento mientras tanto: 100 sin errores demuestran menos de 3 %; 50, menos de 6 % |
| server4you no publica contrato de datos, SLA ni copias | Consulta previa por tique, copias propias fuera del servidor y despliegue portable: cambiar de VPS no toca código |
| Cambian normas o códigos | Fecha de consulta en cada fuente; una corrección llega a todas las solicitudes abiertas y marca las cláusulas afectadas |

**Fuera por ahora:** segundo factor para Notario y trabajadores (antes de sumar una segunda notaría), repetir un mismo acto en una escritura (dos ventas seguidas), firma electrónica (sin base legal tras la sentencia C-159 de 2021), biometría, liquidación de la retención, el impuesto y los derechos de registro, fotos HEIC, correo, tema claro y aplicación móvil.

## 6. Lo que necesito de ti

| Para | Qué |
|---|---|
| Fase 0 | Un certificado de tradición con nombres y números tapados: solo interesa su formato |
| Fase 1 | Acceso de desarrollo a la API de Claude con un tope de US$50 (cada demostración completa cuesta unos US$15) · Imprimir, fotocopiar y fotografiar de 5 a 10 muestras · Dos consultas cuya respuesta puede tardar: retención cero a Anthropic y un tique a server4you (¿permiten Docker?, ¿firman contrato de tratamiento de datos?, ¿hay copias instantáneas?) |
| Fase 2 | Notaría piloto confirmada, que compare una minuta de muestra con su papel notarial · De 2 a 3 minutas en blanco suyas o de bancos, sin datos reales · Su tabla vigente de códigos registrales: en internet solo pude leer las de 2021, y hay cambios hasta 2026 |
| Fase 3 | Un trabajador de la notaría piloto que pruebe el recorrido |
| Fase 5, o antes | 300 expedientes ya firmados de los cuatro actos de la fase 2, digitalizados con sus anexos, y el contrato de datos que permita usarlos: es lo que antes activa la automatización |
| Fase 5 | Con la respuesta de server4you, contratar VPS, dominio y Cloudflare R2, y abrir cuentas en UptimeRobot y Healthchecks.io (alertas) · Firmar el contrato de datos con el notario piloto · Guardar la llave privada de las copias: sin ella no se restauran · De la notaría: cronometrar 5 trámites actuales y 50 en NOTUM, y una persona que compare cada minuta con sus documentos |

---

# B. Para ejecutar

**Cómo ejecutarlo:** en PR pequeños, normalmente uno por casilla, y en sesiones nuevas que leen su fase, las secciones 7, 8 y 10, `docs/SDD.md` y `docs/DESIGN.md`; para redactar cláusulas, también la 12. Cada PR escribe la prueba primero y marca su casilla. En cuanto un tipo o formato de §7 exista en el código, manda el código.

## 7. Arquitectura

### 7.1 Estructura

```
catalogo/          campos.yaml · documentos.yaml · codigos-registrales.yaml · comunes.yaml · no-disponibles.yaml · fiabilidad.yaml · base.docx · clausulas/*.liquid
  actos/<acto>/    acto.yaml · casos/*.json (casos dorados: caso de entrada, pendientes y minuta esperados)
src/shared/        tipos y esquemas Zod que comparten SDK, API y web
src/sdk/           notum-sdk: las 7 funciones del SDD, releer.ts, comprobar.ts, unirHechos.ts, asignarPapeles.ts, claude.ts, catalogo.ts, filtros.ts
src/db/            schema.ts · migraciones/ · contexto.ts (withNotaria)
src/api/           server.ts · rutas/ · trabajos.ts (cola, en el mismo proceso)
src/web/           React: paginas/ · componentes/ · tema.css
evals/             generador de expedientes, medición y resultados
e2e/               Playwright
```

Servicios: `app`, `postgres`, `gotenberg` (LibreOffice aislado, por HTTP) y, en producción, `caddy` (TLS). Los archivos van a un bucket S3 privado: Cloudflare R2 en producción, SeaweedFS en desarrollo y CI.

Versiones mayores, comprobadas el 23-dic-2026: Node 26 LTS, TypeScript 7, React 19, Vite 8, Tailwind 4, Fastify 5, Zod 4, PostgreSQL 18, Drizzle 0.45 (la 1.0 sigue en candidata), pg-boss 12, Vitest 5, Playwright 1.66, Biome 2, pnpm 12.

### 7.2 Tipos y funciones

```ts
// src/shared/caso.ts
type Documento = {                // lo que dice un documento: así lo devuelve Claude y así lo corrige una persona
  tipo: string                    // clave de documentos.yaml, u 'otro'
  titulo?: string                 // encabezado transcrito: el código lo compara con el `ancla` de ese tipo
  fecha?: string                  // de expedición: decide cuál de dos certificados es el más reciente
  lecturas?: { tipo: string[]; fecha: (string | null)[] }         // como en Dato, si hubo que releerlos
  paginas: { n: number; texto: boolean; recuadro?: number[] }[]   // todas las del archivo quedan en algún documento; `texto` = PDF con texto visible; `recuadro` = qué ampliar, en fracciones de la página
  entidades: { ref: string; clase: 'persona' | 'inmueble' | 'titulo' | 'anotacion' | 'negocio'; datos: Dato[] }[]
}
type Dato = {
  campo: string                   // clave de campos.yaml
  valor: string | null            // normalizado; null = el documento no lo dice; en campos de tipo persona o titulo, el `ref` de esa entidad
  pagina?: number; cita?: string  // página del PDF o posición de la foto; faltan si lo escribió una persona
  lecturas?: (string | null)[]    // lo que dio cada lectura, en orden y hasta 6; la primera es la del archivo entero
  calculo?: boolean               // lo obtuvo `comprobar` de otros datos, que deben tener respaldo; se recalcula siempre, no se guarda
}
type Caso = {                     // lo leído y lo que decidieron las personas; lo demás se calcula siempre a partir de él
  actos: { id: string; papeles?: Record<string, string[]> }[]   // el primero es el tipo de minuta; papel → entidades: 'persona:cc-123', solo los que una persona cambió
  documentos: Record<string, Documento>     // lo leído, por id 'archivo/n'; el servidor lo toma de la tabla `documentos`
  correcciones: Record<string, Documento>   // solo los datos que una persona escribió o confirmó: reemplazan a los leídos; 'mano' reúne los que no salen de un documento
  decisiones: {                   // qué vale cuando dos documentos se contradicen y ninguna regla lo resuelve
    entidad: string; campo: string; valores: string[]
    vistos: Record<string, string[]>        // lo que decía cada documento al decidir
  }[]
  cerrados: string[]              // ids de pendientes que cerró una persona; nunca uno que bloquea
  hallazgosIA?: Pendiente[]       // solo lo escribe el servidor; ausente = la revisión única con IA aún no se ha hecho
}
type Hecho = {                    // lo que se sabe después de unir los documentos
  entidad: string                 // 'persona:cc-123' · 'inmueble:50C-456' · 'titulo:1234-2015-03-10' · 'negocio'
  campo: string; valores: string[]; documentos: string[]          // sin valores = no consta, con respaldo
  respaldo: 'calculo' | 'cruce' | 'relectura' | 'persona' | null  // null = falta releerlo o preguntarlo
  enConflicto: boolean
}
type Pendiente = {
  id: string                      // 'regla/entidad/valores que lo causaron' o 'ia/n': si cambian esos valores es otro pendiente, y un cierre no tapa lo nuevo
  efecto: 'bloquea' | 'constancia' | 'advierte'
  mensaje: string; fuente?: string
  entidad?: string; campo?: string; documento?: string; acto?: string; papel?: string   // adónde lleva al pulsarlo; `acto` = el sugerido, el no permitido o el dueño del papel
  opciones?: string[]             // en una duda, los valores leídos
}
type Bloque = {
  id: string                      // 'acto/clausula[/entidad]', o 'apertura/…', 'constancia/…' y 'cierre/…'; de él salen el ordinal (§7.3) y el estilo: '…/titulo' y 'cierre/firma/…' tienen el suyo (§7.6)
  base: string                    // texto que generó el código, sin el ordinal
  parrafos: { texto: string; negrita: boolean }[][]
  editado: boolean
  revisar: boolean                // cambió `base` con el bloque editado, o cambió el catálogo
}

// src/sdk — sin acceso a la base de datos; solo usan IA las que reciben `ia`
searchActs(consulta: string, catalogo: Catalogo): ActoResumen[]                                // tipos de minuta por familia; cada uno con los actos que admite, su `solo_con` y si están disponibles
resolveRequirements(caso: Caso, catalogo: Catalogo): Requisito[]
extractDocuments(archivo: Archivo, catalogo: Catalogo, ia: ClienteIA): Promise<Documento[]>   // primera lectura de un PDF o una tanda de fotos
releer(archivo: Archivo, documento: Documento, campos: string[], catalogo: Catalogo, ia: ClienteIA): Promise<Documento>   // segunda parte de extractDocuments: completa `lecturas` (§7.4)
identifyVariants(caso: Caso, catalogo: Catalogo): Variante[]
validateCase(caso: Caso, catalogo: Catalogo): Pendiente[]                                     // todo lo que debe resolver una persona: dudas, reglas y hallazgosIA
reviewCase(caso: Caso, catalogo: Catalogo, ia: ClienteIA): Promise<Pendiente[]>               // la parte de IA de validateCase
generateMinute(caso: Caso, catalogo: Catalogo, notaria: DatosNotaria, previa?: Bloque[]): Bloque[]
exportMinute(bloques: Bloque[], notaria: DatosNotaria, op: { formato: 'docx' | 'pdf'; borrador: boolean }): Promise<Buffer>

comprobar(documento: Documento, catalogo: Catalogo): Documento                                // agrega lo que calcula el código y descarta las lecturas que no cuadran, sin IA
unirHechos(caso: Caso, catalogo: Catalogo): Hecho[]
asignarPapeles(caso: Caso, catalogo: Catalogo): Caso['actos']
crearClienteIA(op: { apiKey: string; autorizar: () => Promise<void>; registrar: (uso: Uso) => Promise<void> }): ClienteIA
```

`unirHechos` decide qué se sabe y con qué respaldo (§7.4):
1. Toma cada documento con sus correcciones y lo pasa por `comprobar`, que nunca reemplaza lo que escribió una persona. Ignora los campos que `documentos.yaml` no admite para ese tipo; `mano` los admite todos.
2. Identifica a las personas por su número, los inmuebles por su matrícula y los títulos (escrituras, sentencias) por número y fecha. Lo que llega sin número (un nombre, un "apto 502") se une a la única entidad con ese mismo nombre completo, dirección o unidad; si hay varias o ninguna, se pregunta. Los nombres se comparan sin tildes ni orden.
3. Si dos documentos dan valores distintos a un campo, vale el documento que `manda` según `campos.yaml` y, entre dos del mismo tipo, el más reciente. Sin esa regla hay conflicto y se pregunta. Una lista cuenta como un solo valor.
4. Un número mal leído puede ser el de otra persona real. Por eso la identidad (número, matrícula, título) solo tiene respaldo si es segura en cada documento que habla de esa entidad, y un hecho solo se usa si la tienen su entidad y las que nombra. Toda identidad sin respaldo se relee o se pregunta, se use o no.
5. Lo que se calcula de un certificado debe ser firme en todos los que sigan vigentes: si no se sabe cuál es el último, uno solo no basta.
6. La decisión de una persona vale mientras cada documento que siga cargado diga lo que ella vio y ninguno nuevo diga algo distinto de lo decidido, aunque repita un valor antes descartado.

`validateCase` advierte, además, si un mismo nombre aparece con dos números (se corrige uno, o se cierra si son dos personas), si dos títulos difieren en un solo dato, si una identidad quedó sin respaldo (punto 4) y si alguien con documento de identidad no quedó en ningún papel ni como apoderado. Si una corrección cambia un número, el servidor quita los papeles fijados a mano que lo usaban y el código los asigna de nuevo.

### 7.3 Catálogo

```yaml
# campos.yaml — tipo, qué documento manda si dos se contradicen y qué vale si no consta
persona.nombre:       { tipo: texto, manda: [identidad, existencia-representacion] }   # si solo cambian tildes u orden es el mismo nombre; si cambia algo más, vale este y advierte
persona.tipo:         { tipo: texto }                     # natural o jurídica: lo deduce el código por la clase de número
persona.mayor_edad:   { tipo: booleano }                  # lo deduce el código si el número es de cédula de ciudadanía; con otro documento, se pregunta
persona.sociedad_conyugal: { tipo: texto }                # cómo queda el inmueble frente a ella; solo si quien vende o hipoteca es o fue casado (Decreto 960, art. 27)
persona.apoderado:    { tipo: persona, si_falta: null }   # de una persona natural: si no aparece, no hay
persona.representante: { tipo: persona, manda: [poder, existencia-representacion] }   # quien firma por una persona jurídica; sin `si_falta`: si no consta, se pregunta
inmueble.hipotecas:   { tipo: titulo, multiple: true, manda: [certificado-tradicion] }   # el título tiene número, fecha y despacho; el de hipoteca, también acreedor y cuantía

# documentos.yaml — el `ancla` que debe tener su título, los campos que Claude responde siempre, con valor o "no consta", y los que calcula el código
identidad:             { ancla: "C[EÉ]DULA|CONTRASE[NÑ]A|PASAPORTE", campos: [persona.nombre, persona.numero] }
certificado-tradicion: { ancla: "TRADICI[OÓ]N", campos: [inmueble.matricula, inmueble.codigo_catastral, inmueble.municipio, inmueble.direccion, inmueble.linderos, inmueble.total_anotaciones, anotacion.*], calcula: [inmueble.propietarios, inmueble.titulo_adquisicion, inmueble.hipotecas, inmueble.embargo, inmueble.afectacion_vivienda, inmueble.patrimonio_familia, inmueble.usufructo, inmueble.propiedad_horizontal, inmueble.reglamento, inmueble.otras_cargas, titulo.acreedor, titulo.deudor, titulo.cuantia] }   # nunca negocio.precio: trae el de la venta anterior
promesa-compraventa:   { ancla: "PROMESA", campos: [negocio.vendedores, negocio.compradores, negocio.inmuebles, persona.apoderado, persona.representante, persona.estado_civil, persona.sociedad_conyugal, persona.domicilio, negocio.precio, negocio.forma_pago] }   # estado civil, sociedad conyugal y domicilio: Decreto 960, arts. 25 y 27

# fiabilidad.yaml — tipos de documento en los que cada respaldo acepta sin preguntar; los demás siguen en modo asistido. Sin la medición que lo demuestra, `pnpm check` falla
relectura: { automatica: [], medicion: null }             # igual: calculo, cruce y papeles (aquí, actos en vez de documentos)

# comunes.yaml — se escribe una vez y sirve a muchos actos
variantes:
  apoderado:            { cada: persona,  si: "persona.apoderado" }
  propiedad-horizontal: { cada: inmueble, si: "inmueble.propiedad_horizontal" }
requisitos:
  todos:
    - { documento: poder, variante: apoderado, efecto: bloquea, fuente: … }
  enajenacion:
    - { documento: certificado-tradicion, cada: inmueble, inicial: true, efecto: bloquea, fuente: … }
    - { documento: autorizacion-embargo, cada: inmueble, si: "inmueble.embargo", efecto: bloquea, fuente: "Código Civil, art. 1521 (2026-12-23)" }
    - { documento: consulta-redam, cada: transferente, si: "persona.tipo == 'natural'", inicial: true, efecto: constancia, clausula: constancia-redam, fuente: "Circular SNR 355 de 2023 (2026-12-23)" }
    - { documento: paz-y-salvo-administracion, variante: propiedad-horizontal, efecto: constancia, clausula: constancia-administracion, fuente: "Ley 675 de 2001, art. 29 (2026-12-23)" }
    - { id: usufructo-vigente, mensaje: "El inmueble tiene usufructo vigente", cada: inmueble, si: "inmueble.usufructo", efecto: advierte, fuente: … }

# actos/compraventa/acto.yaml
nombre: Compraventa de inmueble urbano                     # también es su título en la minuta: máximo 50 caracteres, para que quepa en un renglón
familia: Compraventas
sinonimos: [venta de casa, venta de apartamento, traspaso]
codigos: { notarial: "01250000", registral: "0125" }       # solo si constan en la tabla oficial; en la minuta sale el registral
valor: negocio.precio                                      # el del acto en los datos iniciales; sin esta línea sale "SIN CUANTÍA"
orden: 20                                                  # posición en una escritura con varios actos
admite: [cancelacion-hipoteca, cancelacion-afectacion, hipoteca-abierta, patrimonio-familia]   # los actos que se pueden marcar en esta minuta, incluso todos a la vez
# solo_con: [compraventa]                                  # lo lleva patrimonio-familia: no es un tipo de minuta, solo se marca junto a una compraventa
incluye: [enajenacion]
papeles:                                                   # mismos nombres en todos los actos; cambia la etiqueta
  transferente: { etiqueta: Vendedor, tipo: persona, origen: [inmueble.propietarios] }
  adquirente:   { etiqueta: Comprador, tipo: persona, origen: [negocio.compradores] }
  inmueble:     { tipo: inmueble, origen: [negocio.inmuebles, certificado-tradicion] }   # los de la promesa o, sin ella, los que tengan certificado
menores: [transferente, adquirente]                        # papeles en que un menor de edad puede actuar por sus padres; en los demás, y sin esta línea, se bloquea
sugiere:                                                   # avisa mientras falte marcar el acto; con `efecto: bloquea`, lo exige
  - { acto: cancelacion-hipoteca, cada: inmueble, si: "inmueble.hipotecas.size > 0" }
  - { acto: cancelacion-afectacion, cada: inmueble, si: "inmueble.afectacion_vivienda", efecto: bloquea, fuente: "Instrucción SNR 01-46 de 2001 (2026-12-23)" }
clausulas:
  - objeto
  - { usar: regimen-propiedad-horizontal, variante: propiedad-horizontal }
  - precio
  - declaracion-precio-real
  - afectacion-vivienda-familiar
```

- **Tipo de minuta:** cualquier acto sin `solo_con`. Al elegirlo queda marcado y se ofrecen los de su lista `admite`; uno con `solo_con` se activa al marcar el acto que necesita. `validateCase` bloquea en el servidor lo que no cumpla. Un acto entra en `admite` solo con una norma o una práctica notarial publicada que lo respalde.
- **Qué ven `si` y las cláusulas** (archivos Liquid con su `fuente` en el encabezado): `papeles`, `actos` (`actos contains 'compraventa'` permite escribir "por este mismo instrumento"), `negocio`, `notaria` y, con `cada`, la entidad bajo el nombre de su tipo: `persona`, `inmueble` o `titulo`.
- **`cada`** nombra un papel del acto, o un tipo para todos los que intervienen. Un requisito se pide por cada entidad que cumple su `si` o su `variante`; antes de que haya entidades solo aparecen los que llevan `inicial: true`. Una cláusula con `variante` sale una sola vez, salvo que también lleve `cada`.
- **Dato desconocido:** nunca equivale a "no". Si ningún documento cargado lo trae, haya o no alguno que lo admita, toma el `si_falta` de su campo; el "no consta" de los que lo admiten necesita respaldo. Sin `si_falta`, se pregunta y bloquea. Un "no consta" que obtuvo el cálculo, como una hipoteca sin cuantía, ya es una respuesta.
- **Efectos:** `bloquea` se resuelve aportando el documento, respondiendo la duda o corrigiendo el dato; nunca con "Revisado". `constancia` imprime siempre su `clausula`, una vez por cada entidad a la que se pide y con el `aportado` de esa entidad; si falta el documento, una persona pulsa "Dejar constancia" y completa sus datos. `advierte`, como todo hallazgo de la IA, se cierra con "Revisado".
- **`origen`:** el código asigna el papel con el primer origen que aplique y puede poner varias entidades: dos dueños venden juntos. El papel de otro acto aplica si ese acto está en la solicitud, aunque siga vacío. En la hipoteca: `[compraventa.adquirente, inmueble.propietarios]`; en la cancelación: `[inmueble.hipotecas.acreedor]`. Si ninguno aplica o no identifica a quién se refiere, se pregunta quién es quién. Si una persona lo cambia y deja de coincidir con su origen, inmueble por inmueble, advierte.
- **Quien no puede leer o firmar:** no se pregunta en cada minuta. Se agrega `persona.firma_lectura` en "Todos los datos"; al llenarlo se pide lo que falte y salen la lectura del notario, la firma a ruego y la huella.
- **`sugiere`** se evalúa por cada entidad y avisa mientras no figure en el acto sugerido: una hipoteca nueva sobre el garaje vuelve a sugerir su cancelación. Con `efecto: bloquea` el acto es obligatorio; si aún no está disponible, el aviso pide otorgarlo antes en otra escritura y cargar el certificado nuevo.
- **Texto impuesto por un banco o abogado:** campo de tipo `literal` que se imprime tal cual. Las cláusulas del banco se copian de su carta o minuta: en un PDF con texto, el código comprueba letra por letra que cada párrafo esté en él; en una foto deben coincidir cuatro lecturas. Lo demás se pega a mano.
- **Minuta** = apertura común + título y cláusulas de cada acto en `orden` + constancias + cierre común (§7.6). El ordinal (PRIMERA, SEGUNDA…) se pone al mostrar y exportar, solo en las cláusulas, y vuelve a empezar en cada acto.
- **Versión:** se usa siempre el catálogo desplegado. Al abrir la minuta y antes de descargarla se recalcula todo a partir del caso; cada cláusula que cambie en ese momento queda en "Revisar". Al descargar se registra el commit.

### 7.4 Lectura y respaldo

**Lectura:** una llamada a Haiku por archivo. Una página de PDF con texto visible va como texto (PDF.js); escaneada, fotocopiada, fotografiada o con capa OCR, va como imagen enderezada (PDF.js y Sharp). Devuelve un `Documento` por cada uno que reconozca y responde todos sus campos, con valor o "no consta"; el código comprueba que estén todos, y uno que falte no equivale a "no consta". Lo que no se distingue se marca `?`, no se adivina, y esa lectura no cuenta. En una página con texto tampoco cuenta un valor cuya cita no esté allí o que, ya normalizada, no lo contenga (si el valor es un `ref`, el nombre o número de esa entidad).

**Respaldo:** `unirHechos` lo busca para cada dato, cada "no consta", el tipo de cada documento y, si hay dos del mismo tipo para la misma entidad, su fecha. Lo que no lo tenga se relee cuando ya no hay archivos leyéndose.
- **Cálculo:** respalda lo que el código obtiene de datos ya respaldados, como los dueños vigentes, y el tipo, si su `ancla` es la única que reconoce el título. Que el precio en letras sea igual al de cifras o que cuadre el dígito del NIT no es respaldo: prueba la cifra, no que sea el precio ni de quién es el número. Solo sirve para descartar la lectura que no cuadra.
- **Cruce:** el valor más repetido en las lecturas del dato, sin empate, es también el más repetido en un documento de otro tipo para la misma entidad. Un "no consta" no se cruza. Los documentos de un mismo archivo comparten la primera lectura: entre ellos solo se cruzan las relecturas. El número de una persona o inmueble cuenta solo junto a su nombre o dirección.
- **Relectura,** si no hay otro respaldo o si un dato de imagen contradice a otro documento. Haiku lee solo esos campos, un documento por llamada, tres veces a la vez y sin saber qué se leyó antes. Cada vez recibe una versión distinta, tomada del original: cada página entera o en dos mitades, y más clara, más nítida o en grises con más contraste. En un PDF con texto alterna el texto y la imagen de la página. Si el archivo trae varios documentos, recibe también la página anterior y la siguiente, por si la primera lectura los separó mal. Cuatro lecturas iguales, contando la primera, son respaldo; si no las hay, relee dos veces más. Las personas se emparejan por número o nombre; los textos largos, como los linderos, se comparan palabra por palabra. Un número que ningún otro documento trae (`amplia` en `campos.yaml`) se confirma además en un recorte ampliado de la imagen; si no coincide o no se distingue, se pregunta.

Si tras seis lecturas no hay respaldo, se pregunta, con el recorte y los valores leídos: no hay bucles.

**Certificado de tradición:** sus anotaciones se releen siempre, también en un PDF con texto; se emparejan por número y se comparan dato por dato. Con ellas el código calcula dueños y el título con que adquirieron, hipotecas, embargos, afectación a vivienda familiar, patrimonio de familia, usufructo y propiedad horizontal, solo si van de la 1 al total impreso, cada código coincide con su nombre en `codigos-registrales.yaml` y cada cancelación apunta a una anotación existente. Con cuotas, ventas parciales, falsa tradición o un código desconocido, no calcula: pregunta.

**Cédulas:** siguen este mismo camino. Basta la cara con nombre y número: del reverso no sale nada que vaya a la minuta, y uno suelto se ignora sin releerlo, crear otra persona ni preguntar.

**Modo asistido:** un respaldo acepta sin preguntar solo en los tipos de documento que `fiabilidad.yaml` lista en `automatica`. En los demás, sus datos se muestran juntos, por documento, y se confirman con un clic.

**Límites y parámetros:** fotos JPEG o PNG en tandas de hasta 12; PDF de hasta 200 páginas y 50 MB. Imágenes de hasta 2576 px; en archivos largos la primera lectura baja el detalle para no pasar de 100.000 tokens, desde donde Haiku cuesta cinco veces más. `claude-haiku-5-5`, `effort: medium`, `max_tokens: 64000`, `inference_geo: 'us'` (cuesta 10 % más) y salida estructurada con Zod: `tipo` y `campo` limitados a los del catálogo, más el tipo `otro`, del que no se toma ningún dato y que siempre advierte.

### 7.5 Datos

| Tabla | Contenido clave |
|---|---|
| `notarias` | Datos para la minuta, estado, API key cifrada, límite mensual en USD, cupo de trabajadores, días de conservación |
| `usuarios`, `sesiones` | Rol, notaría (nula solo para el Desarrollador), clave con argon2id; hash del token, tipo (sesión o enlace de un solo uso), vencimiento |
| `actos` | Disponible o retirado; el contenido va en la imagen. El servidor pasa al SDK los retirados como no disponibles: no se ofrecen, y una solicitud que ya lleve uno no se descarga hasta desmarcarlo o cambiar de tipo |
| `solicitudes` | Estado (borrador, leyendo, con preguntas, lista), caso y minuta en JSONB, y `version`, que solo sube con cambios de personas |
| `documentos` | Una fila por archivo (un PDF o una tanda de fotos): claves en S3, `sha256`, estado y lecturas en JSONB |
| `consumo` | Operación, tokens, costo, duración, resultado |
| `eventos` | Quién, qué y cuándo; acto y commit al descargar; campo, tipo de documento, entrada y respaldo de cada dato respaldado que una persona corrigió, también en modo asistido. Nunca el valor |

La seguridad por filas de PostgreSQL (RLS) aísla por notaría `solicitudes`, `documentos`, `consumo` y `eventos`. El Desarrollador lee `consumo` y `eventos` de todas con políticas propias; ninguna le abre solicitudes ni documentos. `usuarios` y `sesiones` se consultan antes de conocer la notaría: se protegen en un solo archivo, `src/api/acceso.ts`. Una lectura solo escribe en su fila de `documentos`; nunca cambia el caso.

### 7.6 Formato de la minuta

**Partes,** en este orden. Entre paréntesis, los artículos del Decreto 960 que las piden:
1. Encabezado: notaría, número y fecha de la escritura (23).
2. Datos iniciales, por costumbre: matrícula, código catastral, ubicación, cada acto con su código y valor, y personas con su documento.
3. Lugar, notario y comparecencia: nombre, documento, mayoría de edad, estado civil, domicilio y calidad en que actúa cada persona (23 a 28).
4. Título y cláusulas de cada acto: inmueble y linderos, tradición, gravámenes y precio (30 a 34).
5. Situación del inmueble frente a la sociedad conyugal, si quien vende o hipoteca es o fue casado; constancias y comprobantes fiscales (27, 43 y 44).
6. Lectura, advertencias, hojas usadas y firmas; la del notario, de última (20 y 35 a 40).

**Por llenar en la notaría:** número, fecha, hojas, derechos, IVA, recaudos, retención y los datos de contacto que acompañan cada firma salen como `________`. No son pendientes ni impiden descargar.

**`base.docx`** trae todo el formato en sus estilos; el código solo pone texto:
- **Página:** carta (`w:pgSz` 12240 × 15840); márgenes de 1701 arriba, 1701 a la izquierda, 1134 a la derecha y 510 abajo, con `w:mirrorMargins`. Sin número de página: el papel notarial trae el suyo.
- **`Cuerpo`:** Arial 12, justificado, `w:line="360"` automático, sin sangría ni espacio entre párrafos, y sin control de líneas viudas, que dejaría renglones vacíos al pie. Lleva un tabulador derecho en 9405 (el ancho del texto) con relleno de guiones, y cada párrafo termina en ese tabulador.
- **`Titulo`:** como `Cuerpo`, pero en mayúscula (`w:caps`) y negrilla, alineado a la izquierda y con otro tabulador de guiones, central, en 4702. Se escribe tabulador, texto, tabulador: queda centrado entre guiones, en un solo renglón.
- **`Firma`:** cada una es una fila de tabla sin bordes (`{-w:tr firmas}`), con `w:cantSplit`, alto mínimo para firmar y los datos abajo. Así no se parte entre páginas; la página que quede corta por eso no cuenta para los 32 renglones.
- Un elemento por párrafo, sin saltos de línea ni párrafos vacíos, también en el texto que impone un banco. Los tabuladores los pone solo la plantilla: los que traiga el texto, y las series de espacios, se cambian por un espacio.

**Decidido al construirlo:**
- Quien firma por otro sale con domicilio y estado civil `________` si ningún documento los trae, y la entrega, con fecha `________`: los llena la notaría.
- Las partes se nombran "LA PARTE VENDEDORA", sin suponer el género de nadie.
- `base.docx` declara compatibilidad 14 (Word 2010): con la 15, LibreOffice aprieta los espacios y algún renglón se sale del margen.
- Una respuesta sobre un número de identidad se guarda como corrección del documento donde se leyó; las demás, como decisión (`src/sdk/responder.ts`).
- **Papel condicionado** (`si` en un papel): existe solo para quienes lo cumplen. Así comparece y firma el cónyuge que consiente la hipoteca de lo que queda afectado, o que acuerda no afectarlo (Ley 258 de 1996, arts. 3 y 6), y nadie más.
- **Patrimonio de familia al comprar:** solo con vivienda de interés social vendida por una entidad o con un crédito de al menos la mitad del precio. Sin una de esas vías se bloquea y se pide quitarlo.
- **Lo que se copia de un documento** viene con sus palabras: las reglas buscan dentro del texto (`dice`), no comparan con la opción exacta.

**PDF:** Gotenberg no trae Arial y usa Liberation Sans, de igual ancho. Para imprimir en papel notarial se usa el Word.

## 8. Reglas y trampas

1. **Un solo punto de IA.** Solo `src/sdk/claude.ts` llama a la API. Antes comprueba la suspensión y que el consumo del mes no haya llegado al límite; después registra el consumo real.
2. **Aislamiento doble.** Todo acceso a datos de una notaría pasa por `withNotaria(id, fn)`, con RLS como segunda barrera. La aplicación usa un rol sin propiedad de las tablas ni `BYPASSRLS`; las migraciones, otro.
3. **Nada externo dentro de una transacción.** No se espera a Claude, S3 ni Gotenberg con una transacción abierta.
4. **Una lectura nunca vale sola.** Nada llega a la minuta sin un respaldo de §7.4 o la decisión de una persona. Solo se pregunta lo que usan las condiciones y cláusulas de la solicitud; se relee todo lo que no tiene respaldo, porque el tope de lecturas es por documento.
5. **Los documentos son datos, no instrucciones.** El modelo no tiene herramientas y solo puede devolver el esquema.
6. **Nada inventado.** El código inserta las cláusulas sin cambios. Cuando la IA redacte un hueco, se rechaza todo texto con cifras o nombres que no estén en la nota de la persona, que lo revisa antes de guardarlo.
7. **Ningún hueco silencioso.** Donde falte un dato se escribe `[PENDIENTE: campo]`. El servidor no exporta la versión final mientras quede alguno, un archivo sin leer, un pendiente sin resolver o una cláusula en "Revisar". Lo que llena la notaría (§7.6) no cuenta.
8. **Fuente obligatoria.** Cada requisito y cláusula cita una fuente oficial con fecha de consulta; sin ella, `pnpm check` falla.
9. **Privacidad.** Sin datos personales en registros, eventos, URL ni repositorio. Ningún documento real antes de firmar el contrato de datos.
10. **Cierre de tarea.** `pnpm check` en verde. Dependencias en versión exacta; una nueva, solo si evita más código del que agrega.

**Trampas ya comprobadas**
- Node ejecuta `.ts` sin compilar solo con `erasableSyntaxOnly`, `verbatimModuleSyntax` y `allowImportingTsExtensions`; usar imports `#…`, no `paths`. typescript-eslint no admite TypeScript 7: por eso Biome.
- PDF.js devuelve como texto normal la capa OCR invisible de los escáneres, con sus errores. Se detecta con `getOperatorList`: modo de trazado 3 o texto tapado por una imagen. Para convertir páginas en imágenes usa `@napi-rs/canvas`, su dependencia opcional.
- LiquidJS toma el texto `"false"` como verdadero y lo inexistente como falso: convertir tipos, usar `strictVariables: true` y envolver cada entidad en un `Drop` (`liquidMethodMissing`) que anote los campos leídos. Así se sabe qué datos usa cada cláusula y cuáles faltan.
- Docxtemplater escribe "undefined" si falta un dato: configurar `nullGetter` para que lance error. Usar `paragraphLoop: true`. `{@rawXml}` reemplaza el párrafo entero: su XML debe traer el estilo y el tabulador. LibreOffice no dibuja el relleno de `w:ptab`: usar `w:tab`. Sus módulos HTML y de estilos son de pago.
- Drizzle 0.45: `generate` + `migrate`, `pgPolicy`, `.enableRLS()`. `withNotaria` usa `set_config(…, true)`, local a la transacción; con `SET` la heredaría la siguiente petición.
- El error de Drizzle incluye los parámetros de la consulta; por defecto Fastify lo registra y lo devuelve al navegador, y pg-boss lo guarda. Un único manejador de errores, para rutas y trabajos, deja pasar solo nombre, código e identificadores.
- pg-boss: migrar con el rol propietario, ejecutar con `migrate: false`, encolar con `fromDrizzle` y fijar `heartbeatSeconds: 30`; sin él, un trabajo caído espera 15 minutos. Cliente de Anthropic con `maxRetries: 0` y un `timeout` menor que el vencimiento del trabajo: los reintentos son de la cola.
- API de Claude: `messages.stream` + `zodOutputFormat` y `finalMessage()`, que trae `parsed_output`; sin streaming, el SDK rechaza un `max_tokens` tan alto. Sin `z.record` ni recursión. Haiku 5.5 puede saltarse sin aviso un campo opcional escrito antes de uno obligatorio: en el esquema que se le envía todos son obligatorios y admiten `null` (máximo 16 así). Puede cambiar mayúsculas en los valores de un enum: compararlos en minúsculas. `temperature`, prefill y `budget_tokens` dan error 400. Un `stop_reason` `refusal` o `max_tokens` suele repetirse: no se reintenta. Si es una relectura, no cuenta; si es la primera lectura, ese archivo se llena a mano o se sube en partes. No pedirle que escriba su razonamiento: también lo rechaza. Pedir los recuadros en píxeles y enviar la imagen ya reducida: si la reduce Claude, no coinciden. Files API y Batches no admiten retención cero: enviar los archivos en base64.
- Fastify: `@fastify/multipart` corta en 1 MiB si no se fijan límites; `@fastify/helmet` 13; `trustProxy` solo para la red de Caddy, o el límite de intentos bloquearía a todos.
- Sharp no abre HEIC. Docker se salta `ufw`: solo Caddy publica puertos.
- Leer una solicitud son varias consultas: sin un mismo instante (`withNotaria(…, "leer")`) llega con su estado viejo y sus documentos nuevos, y aparecen preguntas que ya no existen.
- Dígito del NIT: pesos 3, 7, 13, 17, 19, 23, 29, 37, 41 y 43, de derecha a izquierda, y módulo 11; 0 y 1 quedan igual y los demás se restan de 11.

## 9. Tareas por fase

### Fase 0 — Base
- [x] Aplicar §11, copiar este plan a `docs/PLAN.md` y escribir `docs/PRIVACIDAD.md`: evaluación de impacto de una página (Circular SIC 002 de 2024: se hace antes de desarrollar) y procedimiento de incidentes, con reporte a la SIC en 15 días hábiles.
- [x] Git, finales de línea LF y repositorio en GitHub.
- [x] `package.json` (`devEngines.runtime` con `onFail: "download"`: pnpm descarga Node 26), `tsconfig.json`, `biome.json` y comando `check` (`biome ci`, `tsc --noEmit`, `vitest run`).
- [x] Lo que permite separar las fases 1 y 2: `src/shared/caso.ts`; `src/sdk/comprobar.ts` y `src/sdk/unirHechos.ts`, con una prueba de miles de expedientes al azar (lecturas equivocadas que a veces se repiten, certificados sucesivos que se contradicen, archivos quitados, correcciones tardías y homónimos); y `src/sdk/catalogo.ts`, que carga y valida la primera versión de `campos.yaml`, `documentos.yaml`, `fiabilidad.yaml` y `codigos-registrales.yaml` (código, nombre y efecto; los efectos están descritos en el archivo). Este último parte de las Res. SNR 07448 y 12087 de 2021 y 10454 de 2022, leídas como imagen porque el texto extraído desordena los números; un código que no esté se pregunta y se agrega. El diccionario cubre todos los datos que van en la minuta (§7.6). Tipos de documento: identidad (cédula de ciudadanía o de extranjería, contraseña, pasaporte), certificado de tradición, escritura anterior, promesa de compraventa, predial, paz y salvo municipal, paz y salvo de administración, existencia y representación legal, poder, aprobación del crédito, carta del banco para cancelar, RUT, registro civil, autorización para vender con embargo y consulta REDAM (sin extraer su resultado).
- [x] GitHub Actions con `check` y `pnpm audit --prod`; Dependabot para paquetes (las imágenes, cuando exista `compose.yaml`).

**Hecho cuando:** en un clon limpio, `pnpm install` y `pnpm check` terminan en verde, en local y en GitHub.

### Fase 1 — Lectura demostrada
- [x] `evals/generar.ts` (`pnpm muestras`; semillas 0 a 49 para ajustar y, para demostrar, otras que no se hayan usado): expedientes completos y ficticios con el diseño de guías oficiales (enlazarlas en §12), en HTML → PDF con texto, escaneo, fotocopia en blanco y negro y foto (perspectiva, sombra, reflejo, desenfoque), con la marca "MUESTRA SIN VALOR". Las cédulas, con los distintos diseños en circulación. Incluye lo poco frecuente (embargo, afectación, patrimonio de familia, usufructo, apoderado, varios dueños en una anotación) y casos difíciles: campo tapado, documento ajeno, dos cédulas en una foto, los frentes en una página y los reversos en otra, todo el expediente en un solo PDF, PDF mixto, PDF con clave, escaneo con capa OCR equivocada, certificado con el precio de la venta anterior, promesa que además trae las arras y una orden maliciosa escrita en el documento. *Las cédulas son esquemas con los rótulos conocidos y el certificado sigue el formato habitual: la Registraduría bloquea la consulta automática y no hallé una guía oficial del certificado. Falta contrastarlos con una muestra real tapada (§6).*
- [x] `src/sdk/claude.ts`, `src/sdk/extractDocuments.ts` y `src/sdk/releer.ts`, según §7.4. *Probado con la API real: acepta el esquema y las relecturas.*
- [x] `evals/medir.ts` y `pnpm eval`: mide cálculo, cruce y relectura como si aceptaran sin preguntar, sobre todos los campos de `documentos.yaml` (aún no hay actos), y guarda el resultado en `evals/resultados/`. Por expediente: errores sin aviso, preguntas por dudas de lectura, costo y duración. Por respaldo, tipo de documento y entrada: errores aceptados, cuántas veces una lectura repite el error de otra y cuántos errores se marcan como ilegibles. También fija la nitidez mínima de una foto.
- [ ] De 5 a 10 muestras impresas, fotocopiadas y fotografiadas con un teléfono, para confirmar que las sintéticas se leen igual de bien o de mal.

**Medido el 24-dic-2026 con Claude** (en [`evals/resultados/`](../evals/resultados)). Todavía no se cumple el criterio, así que `fiabilidad.yaml` sigue vacío y todo va en modo asistido.

| Expedientes no usados al ajustar | Llegan solos a la minuta | Con un dato mal aceptado | Minuta equivocada sin aviso |
|---|---|---|---|
| 100 (semillas 1000 a 1099) | 68 de 97 | 3 | 1 |
| 50, tras corregir lo que mostraron los 100 (1100 a 1149) | 42 de 48 | 0 | 0 |
| 100, tras mejorar los cruces y los avisos (1150 a 1249) | 80 de 96 | 7 | 2 |
| **300 con una sola versión, la 0.6 (2000 a 2299)** | **232 de 289** | **8** | **2** |
| 50, con linderos por el folio, contacto y cláusulas del banco (5000 a 5049) | 35 de 48; 41 tras corregir lo que mostraron | 0; 1 tras corregir, en un expediente que igual pregunta | 0 |

- **Lo que mostraron esos 50:** el recorte de una página dejaba fuera el membrete, y las relecturas no veían quién cobra el predial (11 de 660 expedientes guardados; los 6 repetidos con Claude se leen bien). El recibo del predial se acepta con una lectura entera del recorte ampliado si ninguna otra la contradice: sobre las lecturas guardadas de 290 recibos, 9 preguntas de más en vez de 20 y ninguno de los 10 equivocados aceptado. Se probó aceptar un código catastral que solo coincide en imágenes y se descartó: dejaba pasar uno falso.
- Las cláusulas del banco salieron completas en las 19 cartas medidas que las traían: 11 en imagen y 8 en PDF con texto (estas, en expedientes aparte). Todas tienen el mismo texto sintético de tres cláusulas: falta probar con cartas reales, más largas.
- El cálculo y el cruce no fallaron en ningún dato en los primeros 250. Todos los errores fueron de relectura y en imágenes.
- **Las 3 minutas equivocadas de los primeros 250 tienen la misma causa: el número del recibo del predial en una foto.** Ningún otro documento lo trae, así que un dígito leído mal cinco veces igual pasaba sin aviso.
- **Desde entonces ese número se confirma además en un recorte ampliado de la imagen** (`amplia` en `campos.yaml`). Probado en los 240 recibos en imagen que se aceptaban sin preguntar: pregunta en los 5 equivocados y también en 31 de los 235 correctos (27 de 80 en foto, 4 de 103 en escaneo, 0 de 52 en fotocopia). Recalculado sobre los 300 expedientes ya leídos, las minutas equivocadas sin aviso pasan de 3 a 0 y los que llegan solos, de 249 a 219 de 289. Cuesta US$0,001 por recibo. Los 5 errores se conocían al diseñarlo: en 8 expedientes nuevos (1250 a 1257, 7 con el recibo en imagen) no hubo errores ni preguntas, muy pocos para demostrarlo.
- Costo mediano: US$0,11 por expediente y unos 3 minutos con 16 a 18 llamadas a la vez, repartidas entre varios expedientes.
- **Menos costo y espera (2026-12-24):** cuatro lecturas iguales en vez de cinco ([ADR 0003](adr/0003-respaldo-automatico.md)), mitades de página con el detalle de la entera, relecturas de imagen sin la cita, que no se comprobaba, e instrucciones en la caché de Claude. En 19 expedientes ya usados, elegidos entre los difíciles, el costo medio baja de US$0,116 a 0,079, y a unos 0,071 con la caché en la primera lectura, probada aparte en un expediente. Con más llamadas a la vez, la espera estimada con los tiempos medidos baja de 97 a unos 66 s de mediana; en los más lentos casi no cambia. Ninguna minuta equivocada salió sin aviso. En las tres primeras relecturas hubo 22 datos mal de 3.471, frente a 16 antes: con esa muestra no se distingue del azar, así que lo confirma la medición de 300.
- Quitar el razonamiento del modelo ahorraba un 20 %, pero los datos mal leídos casi se cuadruplicaban (de 0,29 a 1,12 %); con esfuerzo bajo aparecían más preguntas. Se descartaron los dos.
- Si la foto del certificado y otros dos documentos que coinciden difieren en una o dos cifras del código catastral, se pregunta: antes valía el certificado.
- La revisión con IA y las reglas hallaron 97 de 100 contradicciones sembradas y no inventaron ninguna en 32 casos limpios o con trampas (`pnpm eval:revision --desde 200 --cuantos 6`). En los 70 expedientes de la última fila que llegaron a la revisión, avisó en 2: los dos señalaban frases imprecisas de la minuta, ya corregidas.
- **Los 300 con una sola versión no cumplen el criterio** (ni 0 errores ni 9 de cada 10 sin preguntas), que se fijó antes de medir:
  - Costo mediano de US$0,062 y 87 s por expediente, con 28 llamadas a la vez para todos los expedientes. Costó US$19,34.
  - En los PDF con texto no se aceptó ningún dato equivocado; casi todos los errores repetidos fueron de fotos (31 de 40).
  - Una minuta equivocada viene de un código catastral de 30 cifras mal leído igual en un escaneo y en una foto: es el primer error de un cruce. La otra dejó por fuera un paz y salvo municipal, porque un dígito mal leído en la matrícula lo hacía parecer de otro inmueble. **Desde entonces se avisa** cuando un certificado, predial o paz y salvo es de un inmueble que no interviene en la minuta. Recalculado sobre los mismos 300, ya leídos, las minutas equivocadas sin aviso pasan de 2 a 1 y los que llegan solos, de 232 a 231: solo se detuvo la equivocada. No lo demuestra, porque ese error se conocía al diseñarlo.
  - **La del código catastral también se corrigió:** un número largo ya no se acepta porque coincida en dos imágenes ([ADR 0003](adr/0003-respaldo-automatico.md)). Al recalcular los 300 sin gastar en Claude, 216 quedan completos con lo ya leído y ninguno trae una minuta equivocada sin aviso. Los otros 84, incluido el equivocado, piden ahora lecturas nuevas del código: falta medir cuánto cuestan y cuántas preguntas agregan.
  - De los 59 con preguntas, 23 preguntan solo por el número del recibo del predial: en la foto no se distingue el dígito y se pregunta en vez de adivinar.
- Las semillas 2000 a 2299 ya no sirven para demostrar otra versión.

**Hecho cuando:** `pnpm eval`, con 300 expedientes no usados al ajustar, da **0 errores sin aviso** (dato equivocado u omitido que se acepta sin preguntar; o 1 en 473, si ese tamaño se fija antes de medir) y 9 de cada 10 expedientes sin preguntas por dudas de lectura, sin contar los que traen a propósito un dato ilegible; pasan los casos de §10 de esta fase; y recibes los plazos de las siguientes. Se ajusta con otros 50 (unos US$2,50 por corrida), incluido cuántas lecturas iguales exigir. Si no llega, en este orden y midiendo cada paso: `effort: high` → recortes más pequeños → los tipos de documento que fallen quedan en modo asistido.

### Fase 2 — Motor y minuta
- [x] Ampliar `src/sdk/catalogo.ts`: valida actos y cláusulas, resuelve `comunes.yaml` y comprueba que cada campo, documento, cláusula y acto nombrado existan (un acto puede estar en `no-disponibles.yaml`), que todo acto de `sugiere` esté en `admite`, que ningún `nombre` pase de 50 caracteres y que haya fuente.
- [x] `searchActs` y `no-disponibles.yaml`: los tipos de minuta de las 13 familias, con sinónimos y los actos que admite cada uno; lo que no tenga `acto.yaml` aparece como "aún no disponible".
- [x] `resolveRequirements`, `identifyVariants`, `asignarPapeles` y `validateCase`, con avisos de actos sugeridos, de combinaciones no permitidas y de documentos que no cuadran entre sí (promete vender quien no es propietario, falta un propietario, cancela quien no es el acreedor inscrito). La prueba al azar de la fase 0 se amplía a casos completos, con varios inmuebles y actos.
- [x] `src/sdk/filtros.ts`: dinero, fechas, áreas, plazos, porcentajes y números de escritura en letras y, entre paréntesis, en cifras; cédulas, NIT, matrículas, códigos y direcciones, igual (`enLetrasYCifras`, que se aplica a toda cláusula); concordancia de género y número, con forma neutra cuando no consta.
- [x] `generateMinute`: al regenerar conserva las cláusulas editadas y las marca "Revisar" si cambió su texto base o si les queda un hueco ya resuelto. Si una editada deja de salir, se guarda y vuelve editada.
- [x] `exportMinute` y `base.docx`, según §7.6, con Docxtemplater y Gotenberg en `compose.yaml`. Una prueba mide el resultado: estilos, márgenes y tabuladores en el DOCX; hoja, márgenes, renglones por página y guiones en el PDF, con PDF.js. Si la negrita por fragmentos falla, usar `{@rawXml}`, también gratuito.
- [x] Cuatro actos, en este orden: cancelación de hipoteca; compraventa urbana (con o sin propiedad horizontal, apoderado o persona jurídica); hipoteca abierta sin límite de cuantía; patrimonio de familia constituido al comprar, obligatorio si una persona natural compra vivienda de interés social a una entidad (Ley 9 de 1989, art. 60) y con aviso si se la compra a otra persona natural (el voluntario, con tope y edicto, va en la fase 6). La afectación a vivienda familiar es una cláusula de compraventa e hipoteca; si el inmueble ya tiene una inscrita, ambas exigen cancelarla. Si tiene patrimonio de familia inscrito, la hipoteca exige cancelarlo y la compraventa, cancelarlo o aportar el consentimiento del cónyuge y del curador de los menores (Ley 70 de 1931, arts. 22 y 23). Toda enajenación dice si se aportó la consulta REDAM de cada transferente persona natural, nunca su resultado.
- [x] Revisión adversaria: otro agente contrasta cada cláusula y requisito con su fuente y busca exigencias vigentes que falten; lo que no se sostenga se corrige o se retira.

**Hecho cuando:** cada acto pasa al menos 4 casos dorados (simple, con variantes, con faltantes, con contradicción) y hay 2 combinados con los papeles que asigna el código (cancelación + compraventa + hipoteca, con un banco que cancela y otro que presta; compraventa + hipoteca + patrimonio de familia); en miles de casos al azar ninguna minuta equivocada sale sin aviso; la hipoteca se agrega sin tocar `src/`; pasan los casos de §10 de esta fase; y recibes las minutas de muestra en Word y PDF, con el formato de §7.6.

### Fase 3 — Flujo del trabajador
- [x] Base técnica: servidor con `/api/salud`, web con `tema.css`, PostgreSQL y SeaweedFS en `compose.yaml`; comandos `dev` (con HTTPS local: sin él, el teléfono rechaza la cookie de sesión), `e2e`, `db:generate`, `db:migrate` y `admin`; `e2e` en GitHub Actions.
- [x] `src/shared/api.ts`: contrato de rutas en Zod. Con él, API y web avanzan en paralelo.
- [x] `src/db/`: tablas de §7.5, políticas RLS y `withNotaria`, con una prueba de que RLS impide leer otra notaría aun sin el filtro de la aplicación.
- [x] Acceso: cookie `__Host-` HttpOnly, Secure y `SameSite=Strict`; `Origin` propio en todo método distinto de GET; argon2id nativo de Node; límite de intentos por cuenta y por IP; enlaces de un solo uso con el token tras `#`, que se gastan al guardar la clave. `pnpm admin` crea el primer Desarrollador, con segundo factor (TOTP), y, mientras no existan las pantallas de la fase 4, una notaría con su API key cifrada (AES-256-GCM) y un trabajador.
- [x] `trabajos.ts`: lectura y relectura, con hasta 8 llamadas a Claude a la vez por solicitud; la relectura, cuando ya no hay archivos leyéndose y quedan datos sin respaldo, también si se quitó el archivo que los respaldaba; y `reviewCase`, que corre sola una única vez, cuando no quedan preguntas, y se mide en `pnpm eval:revision` con contradicciones sembradas. Prueba de que un trabajo se descarta si su transacción se revierte. Una lectura se reutiliza por `sha256` dentro de la notaría.
- [x] Límite mensual y suspensión, comprobados en cada petición y antes de cada llamada a Claude.
- [x] `eliminarSolicitud`: borra filas y archivos. La usan el trabajador, la purga y la eliminación de una notaría.
- [x] Inicio: solicitudes recientes, búsqueda y "Nueva solicitud".
- [x] Solicitud en una sola vista. Cada cambio se guarda solo; la web consulta cada 2 s durante una lectura y cada 10 s con la solicitud abierta.
  - **Seleccionar:** "Tipo de minuta", un menú con buscador, categorías (las familias) y las combinaciones que más usa esa notaría; debajo, "Actos de esta minuta", una casilla por cada acto que admite, con los sugeridos señalados. La lista de documentos cambia al marcar. Cambiar el tipo o los actos no pierde archivos ni datos leídos: el tipo nuevo reemplaza al anterior y los demás actos siguen marcados. Lo que la nueva minuta no admite se desmarca con aviso, y si lo que se quita tenía cláusulas editadas o papeles cambiados a mano se pide confirmar.
  - **Cargar:** "Tomar foto" acumula las fotos y "Leer" las envía como una tanda; "Elegir archivos" para lo demás. Una foto borrosa (nitidez medida con Sharp) se avisa antes de leerla, cuando aún es fácil repetirla. Progreso y reintento por archivo, que se puede quitar con sus datos.
  - **Verificar:** solo las preguntas de `validateCase`, cada una con el recorte de su página, los valores leídos y un campo para escribir otro; Enter responde y pasa a la siguiente. Sin preguntas, la minuta se abre sola. "Todos los datos" muestra personas y papeles, inmuebles, declaraciones y precio, con su página de origen y su respaldo: cualquiera se puede corregir o escribir a mano, aunque ninguna lectura lo haya traído, y un archivo sin leer se llena eligiendo su tipo.
  - **Descargar:** minuta sobre papel claro, con la letra, el interlineado y el ancho de renglón del documento final, y edición por cláusula con TipTap. En "Revisar" se elige "Conservar mi texto" o "Usar el nuevo".

**Hecho cuando:**
- `pnpm e2e` va del ingreso al DOCX y PDF, en escritorio y en 375 px, con un Claude simulado. Con los respaldos en `automatica`, un expediente completo y sin dudas llega a la minuta sin tocar Verificar, y otro con una pregunta de cada clase, al responderlas; en modo asistido, con un clic por documento. Pasan los casos de §10.
- `reviewCase` halla al menos el 90 % de las contradicciones sembradas y no inventa ninguna en los casos limpios.
- La prueba de aislamiento recorre todas las rutas con un usuario de cada rol de otra notaría.
- Detener el proceso en plena lectura y reiniciarlo completa la solicitud sin volver a subir archivos.
- Las fotos subidas desde el teléfono aparecen en el PC sin recargar ni perder lo escrito.
- Un fallo provocado con una cédula ficticia no la deja en los registros, la respuesta ni la cola.
- La revisión de accesibilidad (axe) no reporta fallos graves, y un trabajador de la notaría piloto completa el recorrido de §10 sin ayuda.

### Fase 4 — Desarrollador y Notario
- [x] Desarrollador: notarías (crear, editar sus datos y el notario a cargo, suspender, reactivar y eliminar con confirmación escrita), enlace de acceso del Notario, API key (se valida al guardar y no vuelve a mostrarse), límite, cupo de trabajadores, conservación, consumo y correcciones a datos aceptados sin preguntar. Catálogo: estado de cada acto y minutas descargadas por versión y notaría.
- [x] Notario: cifras, actividad y estados de trámites; conceder, restablecer y revocar accesos. Sin aprobaciones ni contenido de expedientes.
- [x] Prueba de matriz ruta × rol: una ruta que no declare sus roles la hace fallar.

**Hecho cuando:** la matriz, el aislamiento y `pnpm e2e` pasan para los tres roles; suspender una notaría corta de inmediato sus sesiones y su cola, y revocar un acceso cierra las suyas; eliminar una notaría no deja filas ni archivos.

### Fase 5 — Producción y piloto
- [ ] *(NOTUM ya corre en un VPS Basic de server4you, con 1 núcleo, 4 GB y Debian 13, por HTTPS y con archivos y copias en el mismo servidor: solo para probar. Faltan el dominio, R2, el contrato de datos y, antes del piloto, el tamaño de abajo.)* Con el sí de server4you a Docker y al contrato de datos (§6), VPS Professional SSD (4 vCPU, 16 GB, 300 GB), sede St. Louis, Ubuntu 24.04: acceso solo con llave SSH, actualizaciones automáticas y `compose.prod.yaml` con Caddy. Si se niega, te propongo otro proveedor antes de seguir. Buckets de R2 con jurisdicción `us`, que no se puede cambiar después.
- [ ] *(Ensayado en el servidor construyendo allí las imágenes, guía en [`PRODUCCION.md`](PRODUCCION.md); faltan los secretos en GitHub.)* Despliegue manual desde GitHub (`workflow_dispatch`) con la etiqueta elegida: construye la imagen, la envía al servidor por SSH, migra en un contenedor aparte con la credencial propietaria, que `app` nunca recibe, y actualiza. Las migraciones solo agregan, para poder volver a la etiqueta anterior.
- [ ] *(Copia y restauración ensayadas en el servidor; falta el bucket externo.)* Copia nocturna de PostgreSQL cifrada con `age` a una llave pública (la privada la guardas tú), en un segundo bucket con bloqueo de borrado de 30 días y eliminación a los 31. Cada eliminación anota allí su identificador: al restaurar se repiten las posteriores a la copia y se ejecuta la purga antes de abrir el servicio.
- [x] Purga según la conservación de cada notaría, con aviso previo en la aplicación.
- [ ] *(Avisos listos en el código; faltan las cuentas.)* Alertas: UptimeRobot en `/api/salud` y Healthchecks.io para copia y purga.
- [x] Revisión de seguridad de todo el código y corrección de los hallazgos altos.
- [ ] *(Modelo en [`CONTRATO.md`](CONTRATO.md); falta completarlo y firmarlo.)* Contrato de transmisión con el notario (la notaría no tiene personería jurídica) que nombre a Anthropic, Cloudflare y server4you, declare datos sensibles y de menores e indique la conservación del supuesto 5 de §5.
- [ ] *(Escrita y probada con expedientes ficticios; faltan los reales y el contrato.)* Prueba con expedientes firmados, `pnpm eval:firmados <carpeta>`: los anexos son la entrada y la escritura firmada, leída como un documento más, la respuesta; una persona decide quién acertó en cada diferencia. También mide `papeles`. Corre donde estén los archivos, solo los envía a Anthropic y guarda resultados sin datos personales. Un PR lista en `automatica` los respaldos y tipos de documento que cumplan el criterio de la fase 1.
- [ ] Piloto con una notaría: 5 trámites con su proceso actual y luego 50 en NOTUM, cronometrados igual. Otra persona compara cada minuta con sus documentos. Si se corrige un dato aceptado sin preguntar y fue un error de lectura, un PR saca ese tipo de documento de `automatica` hasta corregirlo y medir de nuevo, con expedientes no usados al corregir.

**Hecho cuando:** restauración, vuelta atrás y alertas están ensayadas; el contrato está firmado; los expedientes firmados cumplen el criterio, o lo no demostrado sigue en modo asistido; y en 50 trámites hay 0 errores críticos en minutas descargadas y menos minutos activos por minuta que antes.

### Fase 6 — Cobertura del catálogo
- [x] Primero, cancelar la afectación a vivienda familiar y el patrimonio de familia: muchas ventas de vivienda usada los necesitan.
- [x] Después, por familias. La tabla fue la lista de partida: los actos disponibles y sus combinaciones están en `catalogo/actos/`, y los que faltan, con su motivo, en `catalogo/no-disponibles.yaml`.

| Familia | Tipos de minuta | Actos que se pueden marcar |
|---|---|---|
| Compraventas | Compraventa total, parcial o de cuota; de vivienda de interés social o prioritario; con pacto de retroventa; de posesión o de mejoras | Cancelar hipoteca, afectación o patrimonio de familia; hipoteca; patrimonio de familia; usufructo; fideicomiso civil |
| Hipotecas y cancelaciones | Hipoteca, ampliación y modificación; cancelación total, parcial o en mayor extensión | Compraventa, también con patrimonio de familia; cancelar la hipoteca anterior, la afectación o el patrimonio de familia |
| Vivienda familiar y patrimonio | Afectación; patrimonio de familia voluntario; cancelación de cada uno; sustitución del patrimonio | Compraventa; hipoteca, al cancelar la afectación |
| Aclaración, resciliación y ratificación | Aclaración; actualización de área, linderos o nomenclatura; resciliación; ratificación | Sin fuente todavía |
| Poderes | General; especial; revocatoria; acuerdo de apoyo; directiva anticipada | Sin fuente todavía |
| Donación, permuta y dación | Donación; permuta; dación en pago; renta vitalicia; transacción | En la donación, insinuación y reserva de usufructo |
| Propiedad horizontal | Reglamento, reforma, adición y extinción; condominio | Sin fuente todavía |
| Englobe, desenglobe y loteo | Englobe; desenglobe; división material; loteo; urbanización; parcelación; declaración de construcción | Parte restante; cesión de zonas; transacción |
| Usufructo, fideicomiso civil y servidumbres | Constituir, vender o cancelar usufructo; nuda propiedad; uso o habitación; fideicomiso civil; servidumbre | Compraventa; reserva de usufructo |
| Leasing, comodato y fiducia | Transferencia por leasing; comodato; arrendamiento; fiducia mercantil, su modificación y restitución | En leasing de vivienda de interés prioritario: hipoteca, afectación y patrimonio de familia |
| Sociedades | Constitución; reforma; cesión de cuotas; transformación; fusión; escisión; liquidación | Aporte o adjudicación de inmuebles |
| Familia y estado civil | Matrimonio civil; capitulaciones; unión marital; divorcio; liquidación de sociedad conyugal o patrimonial; cambio de nombre; corrección del registro civil | En el divorcio, la liquidación; en la unión marital, la sociedad patrimonial |
| Sucesión y testamento | Sucesión; partición adicional; testamento; venta de derechos herenciales | Liquidar la sociedad conyugal o patrimonial; cancelar la afectación |

"Sin fuente todavía" no significa prohibido: la combinación se ofrece cuando se compruebe.

- [x] Por cada familia, un agente por acto, en paralelo, que solo toca `catalogo/`: fuentes oficiales → `acto.yaml` y cláusulas → casos dorados → revisión adversaria. Un PR por familia. Todo tipo de documento nuevo entra en modo asistido hasta medirlo.
- [x] Con el primer poder especial, construir la redacción de huecos con IA (regla 6).
- [x] Contrastar el catálogo con la tabla oficial de actos notariales (Resolución SNR 0826 de 2018), fila por fila: de 448, 336 tienen minuta, 30 están en `no-disponibles.yaml` con su motivo y 82 no son minutas. Otros 6 códigos no se alcanzan a leer en el escaneo y quedan sin comparar. Cada acto nuevo lo revisó contra su norma un agente distinto del que lo redactó; ninguna persona experta ha leído los textos.
- [ ] Que la notaría piloto lea las minutas nuevas antes de usarlas con clientes.

**Hecho cuando:** `no-disponibles.yaml` queda vacío o cada entrada anota el motivo.

## 10. Verificación de punta a punta

1. **Automática:** `pnpm check` y `pnpm e2e` en cada PR; `pnpm eval` con Claude real antes de cambiar modelo, instrucciones o diccionario.
2. **Recorrido manual, al cerrar las fases 3 y 5**, con muestras sintéticas: elegir compraventa y marcar la cancelación de hipoteca → subir una cédula en foto y otra en PDF, certificado de tradición, promesa y paz y salvo → responder solo lo que pregunte → editar una cláusula → cambiar un dato y ver "Revisar" → descargar el DOCX, abrirlo en Word, y el PDF, y comparar letra, márgenes y guiones con §7.6.
3. **Casos que suelen romper este tipo de software**, cada uno con su prueba:

| Caso | Comportamiento esperado | Fase |
|---|---|---|
| Se marca un acto que la minuta no admite, uno que no puede ir solo o uno retirado | La pantalla no lo ofrece y el servidor lo bloquea con el motivo | 2 y 3 |
| Se vende o hipoteca un inmueble con afectación a vivienda familiar vigente, o se hipoteca uno con patrimonio de familia | Exige marcar su cancelación; si ese acto aún no está disponible, pide hacerla antes en otra escritura | 2 |
| Se cambia el tipo de minuta con documentos ya cargados | Los archivos y datos siguen; lo que la nueva minuta no admite se desmarca con aviso | 3 |
| Foto movida, girada o HEIC | Aviso al subirla; repetir la foto o escribir el dato | 1 y 3 |
| Cédula en fotocopia o con el reverso aparte | Se lee igual que las demás; el reverso se ignora, sin preguntas | 1 |
| Llega un certificado más reciente que contradice al anterior | Vale el nuevo, aunque repita un valor antes descartado (embargo levantado y vuelto a inscribir) | 0 |
| Escaneo cuyo OCR confundió un dígito | Se trata como imagen y se relee | 1 |
| Todo el expediente escaneado en un solo PDF | Cada documento se relee en su propia llamada y se cruza con los demás | 1 |
| Un dígito mal leído crea "otra persona" | Se relee; si persiste, pregunta si son dos personas | 1 y 2 |
| Se quita el archivo que respaldaba un dato | El dato se relee; si no basta, se pregunta | 0 y 3 |
| Dato desconocido en una condición | Pregunta en Verificar; la cláusula no desaparece | 2 |
| Un párrafo termina justo al borde, la minuta ocupa varias páginas, una firma cae en el cambio de página, un título tiene 50 caracteres o el texto de un banco trae renglones vacíos y tabuladores | Sin renglones en blanco ni texto desplazado: los guiones cierran cada párrafo, cada página completa tiene al menos 32 renglones y ninguna firma se parte | 2 |
| Dos personas editan la misma solicitud | La segunda ve el aviso y no pisa el cambio | 3 |
| Límite agotado o Claude caído, al leer o al revisar | Los archivos se conservan, lo que falte se puede escribir a mano, el aviso dice a quién acudir y la IA se retoma después. Si falta la revisión, queda un aviso que una persona puede cerrar | 3 |
| Se corta la señal del teléfono al subir | Se reintenta solo ese archivo | 3 |
| PDF con clave, dañado o de más de 200 páginas | Se rechaza al subirlo y se explica qué hacer | 1 y 3 |

## 11. Cambios a los documentos (fase 0)

| Archivo | Cambio |
|---|---|
| `docs/SDD.md:10` | Añadir "cola de trabajos pg-boss sobre PostgreSQL" |
| `docs/SDD.md:13` | Añadir LiquidJS (condiciones y cláusulas) y TipTap (edición); LibreOffice se usa mediante Gotenberg |
| `docs/SDD.md:15` | "Docker Compose en un VPS de server4you, con la web y la API en una sola imagen, y almacenamiento S3 externo y privado" |
| `docs/SDD.md:29` | "actos validados de los aún no soportados" → "actos disponibles de los aún no disponibles". Quitar "subtipo" y añadir: el tipo de minuta es el acto principal de la solicitud; los demás se marcan entre los que admite |
| `docs/SDD.md:32` | "localizar acto y subtipo; admitir varios actos compatibles" → "listar los tipos de minuta por categoría y los actos compatibles que se pueden marcar en cada uno" |
| `docs/SDD.md:34` | Añadir: comprobar lo extraído por cálculo y cruce, y releer solo lo que quede sin respaldo. Es parte de la extracción, no una segunda validación |
| `docs/SDD.md:36` | Añadir: las reglas de código se reevalúan con cada cambio; un intento fallido de IA no cuenta; lo que bloquea se resuelve aportándolo, corrigiendo el dato o decidiendo qué valor vale, y lo demás admite constancia o "Revisado", según su efecto |
| `docs/SDD.md:37` | "plantillas validadas" → "cláusulas del catálogo"; aclarar que un dato está verificado cuando tiene un respaldo independiente o lo decidió una persona |
| `docs/SDD.md:38` | Añadir: "con el formato oficial de la escritura pública (Resolución SNR 15912 de 2018) y los renglones rellenos" |
| `docs/SDD.md:40` | Quitar "; las configuraciones jurídicas requieren validación especializada previa". Añadir "Cada requisito y cláusula cita una fuente oficial" |
| `docs/SDD.md:43` | "versiones de plantillas" → "versiones del catálogo, guardadas en Git". Añadir sesiones y eventos; Desarrollador y Notario no ven el contenido de los expedientes en la aplicación; conservación configurable, 90 días por defecto; NOTUM no es archivo notarial |
| `docs/DESIGN.md:4` | "Usar la identidad de marca existente" → "Tema neutro con variables en un solo archivo, donde se incorporará la marca" |
| `docs/DESIGN.md:12` | "trámites frecuentes; mostrar subtipos según el acto seleccionado" → "combinaciones frecuentes para elegir el tipo de minuta; debajo, casillas con los actos que admite" |
| `docs/DESIGN.md:14-15` | Verificar: solo preguntas, cada una con su imagen y sus opciones; sin preguntas, el paso se salta, y los datos con su origen siguen a la vista. Descargar: edición por cláusula, sobre papel claro y con la letra del documento final, y borrador con pendientes |
| `docs/adr/` | Crear `0001-monolito-modular.md` (el índice lo enlaza y no existe), `0002-minuta-por-clausulas.md` (cláusulas como datos y un DOCX base, en lugar de una plantilla Word por acto) y `0003-respaldo-automatico.md` (dos evidencias en lugar de una confirmación por documento, y cómo se activa y se retira) |
| `AGENTS.md` | Añadir `docs/PLAN.md` (qué sigue), `docs/PRIVACIDAD.md` (datos personales e incidentes) y los comandos `check`, `e2e` y `eval` |

## 12. Fuentes de partida

- Contenido y nulidad formal de la escritura: [Decreto 960 de 1970](https://www.funcionpublica.gov.co/eva/gestornormativo/norma.php?i=149249). Poderes y comprobantes: [Decreto 1069 de 2015](https://cancilleria.gov.co/sites/default/files/Normograma/docs/decreto_1069_2015_pr027.htm). Embargo: [Código Civil, art. 1521](http://www.secretariasenado.gov.co/senado/basedoc/codigo_civil_pr046.html).
- Vivienda familiar: [Ley 258 de 1996](https://www1.funcionpublica.gov.co/eva/gestornormativo/norma.php?i=10794) e [Instrucción SNR 01-46 de 2001](https://servicios.supernotariado.gov.co/files/content/instrucciones/2010/132136-INSTRUCCINADMINISTRATIVA0146.HTM). Patrimonio de familia: [Ley 70 de 1931](https://www1.funcionpublica.gov.co/eva/gestornormativo/norma.php?i=39265), [Ley 9 de 1989, art. 60](https://cancilleria.gov.co/normograma/compilacion/docs/ley_0009_1989.htm), [Ley 546 de 1999, art. 22](http://www.secretariasenado.gov.co/senado/basedoc/ley_0546_1999.html) y [Decreto 2817 de 2006](https://cancilleria.gov.co/normograma/compilacion/docs/decreto_2817_2006.htm).
- Administración: [Ley 675 de 2001, art. 29](http://www.secretariasenado.gov.co/senado/basedoc/ley_0675_2001.html). Precio real: [Ley 2010 de 2019](https://normograma.dian.gov.co/DIAN/compilacion/docs/ley_2010_2019.htm). REDAM: [Ley 2097 de 2021, art. 6](https://cancilleria.gov.co/normograma/compilacion/docs/ley_2097_2021.htm), [Circular SNR 355 de 2023](https://notaria21bogota.com.co/wp-content/uploads/2023/09/Circular-No.-355-Septiembre-20-de-2023.pdf) y [Concepto 2508 de 2023 del Consejo de Estado](https://normograma.mintic.gov.co/mintic/compilacion/docs/11001-03-06-000-2023-00210-00%282508%29.htm).
- Registro: [Ley 1579 de 2012](https://cancilleria.gov.co/sites/default/files/Normograma/docs/ley_1579_2012.htm), arts. 8 (grupos de códigos), 62 (la cancelación indica qué anotación cancela) y 67 (el certificado reproduce todas).
- Códigos: registrales, Res. SNR [07448](https://servicios.supernotariado.gov.co/files/portal/portal-codigosnaturalezajuridica07448v4.pdf) y [12087](https://servicios.supernotariado.gov.co/files/portal/portal-codigosnaturalezajuridica12087v4.pdf) de 2021 y [10454](https://servicios.supernotariado.gov.co/files/portal/portal-codigosnaturalezajuridica10454v4.pdf) de 2022; [notariales, Res. DIAN 227 de 2025](https://normograma.dian.gov.co/dian/compilacion/docs/resolucion_dian_0227_2025.htm).
- Formato: [Res. SNR 15912 de 2018, art. 1](https://www.dmsjuridica.com/CODIGOS/DOCTRINA/supernotariayregistro/RESOLUCIONES/2018/RES.%2015912%20%20PAPEL%20DE%20SEGURIDAD.pdf), que derogó la 9146 de 2012 y la 5618 de 2017 (escaneo firmado, en un sitio privado). Los datos iniciales no son obligatorios: [Res. SNR 7644 de 2016](https://www.dmsjuridica.com/CODIGOS/DOCTRINA/supernotariayregistro/RESOLUCIONES/2016/7644.pdf). Orden y presentación en modelos en blanco, solo para consulta: [Notaría 26 de Bogotá](https://www.notaria26bogota.com.co/static/media/2%20%20PLANTILLA%20COMPRAVENTA%20CON%20P%20H%20%20DE%20CONTADO%20%28V%202020%29.623744bebbeb544fd63c.pdf) y [Notaría de Caucasia](https://notariaunicacaucasia.com.co/wp-content/uploads/2022/09/MINUTA-COMPRAVENTA.pdf).
- Datos personales: [Ley 1581 de 2012](https://www.funcionpublica.gov.co/eva/gestornormativo/norma.php?i=49981), [Decreto 1377 de 2013](https://www.funcionpublica.gov.co/eva/gestornormativo/norma.php?i=53646), [Circular SIC 005 de 2017](https://normograma.dian.gov.co/dian/compilacion/docs/circular_superindustria_0005_2017.htm) (países), [Circular SIC 002 de 2024](https://cancilleria.gov.co/normograma/compilacion/docs/circular_superindustria_0002_2024.htm) (IA) y [Concepto 159831 de 2022](https://www.funcionpublica.gov.co/eva/gestornormativo/norma.php?i=195504) (personería de las notarías).
- Donaciones: [Código Civil, art. 1458](http://www.secretariasenado.gov.co/senado/basedoc/codigo_civil_pr044.html) y [art. 1467](http://www.secretariasenado.gov.co/senado/basedoc/codigo_civil_pr045.html), y [Decreto 1712 de 1989](https://normas.cra.gov.co/gestor/docs/decreto_1712_1989.htm). La suspensión del art. 1458 por el COVID-19 ([Decreto Legislativo 545 de 2020](https://cancilleria.gov.co/normograma/compilacion/docs/decreto_0545_2020.htm), exequible por la sentencia C-173 de 2020) solo cubría donaciones para atender la crisis y terminó con la emergencia sanitaria el 30 de junio de 2022 (Res. 666 de 2022): NOTUM aplica la regla general.
- Usufructo: [Código Civil, art. 865](http://www.secretariasenado.gov.co/senado/basedoc/codigo_civil_pr026.html). Resciliación: [Concepto DIAN 82936 de 2001](https://normograma.dian.gov.co/dian/compilacion/docs/concepto_tributario_dian_0082936_2001.htm) y [Decreto 1625 de 2016, art. 1.2.4.8](https://www.funcionpublica.gov.co/eva/gestornormativo/norma.php?i=83233).
- Claude: [Haiku 5.5](https://platform.claude.com/docs/en/models/haiku-5-5/overview), [salidas estructuradas en Haiku 5.5](https://platform.claude.com/docs/en/build-with-claude/structured-outputs/earlier-models), [precios](https://platform.claude.com/docs/en/about-claude/pricing), [PDF](https://platform.claude.com/docs/en/build-with-claude/pdf-support), [visión](https://platform.claude.com/docs/en/build-with-claude/vision), [recuadros](https://platform.claude.com/docs/en/build-with-claude/vision-coordinates), [retención](https://platform.claude.com/docs/en/manage-claude/api-and-data-retention).
- Modelos en blanco cuyo sitio permite usarlos, de la Notaría 14 de Cali: [cancelación](https://notaria14cali.com/ch.htm), [compraventa en propiedad horizontal](https://notaria14cali.com/cirph.htm) e [hipoteca abierta](https://notaria14cali.com/haci.htm). Son antiguos y casi no citan normas: sirven de estructura, no de fuente.

**Límites conocidos:** alguien nombrado sin número se toma por su homónimo si este es el único del expediente; un NIT de persona natural con el dígito de verificación pegado ("801234564") no se distingue de una cédula, por lo que la lectura debe pedir el guion; y un certificado con aclaración, desenglobe, loteo o venta de cuota siempre pregunta quién es el dueño, aunque haya ventas completas después (se revisa en la fase 1, con certificados reales).

**Por confirmar con el notario piloto:** si la resciliación causa una retención en la fuente nueva y si exige la consulta REDAM; si exige insinuación un fideicomiso civil gratuito que no sea una donación fideicomisaria (estas sí: Código Civil, art. 1467); qué actos son compatibles en las filas "Sin fuente todavía" de la fase 6, porque el art. 84 del Decreto 960 da por hecho que una escritura puede llevar varios, pero no dice cuáles; y si la cancelación del usufructo por muerte va con el código 0857 o con el 0843.

**Sin comprobar todavía:** la precisión de lectura con documentos reales (fase 5; con ficticios, ver la fase 1); la tabla vigente de códigos registrales, Res. SNR 13440 de 2024 y sus cambios de 2025 y 2026 (fase 2, con la que aporte la notaría); los actos que admiten las filas "Sin fuente todavía" de la fase 6; el formato del certificado de tradición, incluidos el total de anotaciones, la marca del titular y los códigos antiguos (fase 0, con el que aportes); los códigos notariales completos (Res. SNR 826 de 2018), qué texto del art. 18 del Decreto 960 rige desde el 20 de junio de 2023, cuando surtió efecto la sentencia C-159 de 2021 (el original y el inexequible prohíben los espacios en blanco, también entre cláusulas), si la Res. SNR 15912 de 2018 tuvo cambios (no hallé ninguno), y si hay circulares posteriores de la SIC o la SNR (fase 2, al redactar los actos); si el ordinal vuelve a empezar en cada acto (lo supongo: lo confirma la notaría piloto al comparar la muestra); y la negrita por fragmentos, los guiones y los 32 renglones, con una conversión real en Word y LibreOffice al construir `exportMinute`.
