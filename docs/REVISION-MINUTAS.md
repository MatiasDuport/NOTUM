# Revisión jurídica de las minutas — 24 de diciembre de 2026

**Conclusión.** La base es sólida: estructura del Decreto 960 de 1970, lenguaje claro, una fuente por cláusula y bloqueos ante casi todo lo que anula una escritura. Todavía no tiene el nivel de un notarialista experto. El 25 de diciembre de 2026 se corrigieron los puntos 1 a 19 y la redacción. Siguen pendientes el 20, el 21 y los matices marcados por confirmar, que debe decidir el notario.

**Qué se revisó.** Las cláusulas y los requisitos de todos los actos del catálogo, por familias, y una parte de las 800 minutas de ejemplo: casi todas las simples y varias variantes. Cada hallazgo marcado **Confirmado** se comprobó en el catálogo y, si depende de una norma, en su texto publicado. **Por confirmar** significa que lo debe decidir el notario.

**Con qué se comparó.** No encontré escrituras otorgadas de texto completo y acceso público. Usé dos referencias reales, sin firmar:
- La [escritura modelo del proyecto Rivera del Valle](https://www.cajica.gov.co/docdown/archi/2022/Informe/ENAJENACION%20PROYECTO%20RIVERA%20DEL%20VALLE-%20AMARILO.pdf), que publica la Alcaldía de Cajicá: ocupación, cancelación parcial de hipoteca, compraventa e hipoteca.
- La [minuta de venta en propiedad horizontal de la Notaría 19 de Bogotá](https://www.notaria19bogota.com/wp-content/uploads/2016/07/VENTA-Inmueble-sometido-a-regimen-Propiedad-Horizontal.pdf).

## A. Corregir antes de usar con clientes

Los seis puntos, el 7 y el 8 se corrigieron el 24 de diciembre de 2026. «Hoy» describe lo que había antes. Límites de lo corregido:
- **Amparo (2):** solo se pregunta en la compraventa, si vende una persona jurídica o hay certificación de ocupación.
- **Defensor de Familia (3):** se exige cuando no hay hijos menores. Con hijos menores decide el juez, como ya estaba ([concepto 2151](https://www.funcionpublica.gov.co/eva/gestornormativo/norma.php?i=84541)). Si condicionó la cancelación, quien cancela declara que cumplió; que eso baste, por confirmar.
- **Título (7):** se deduce del despacho: notaría, juzgado, tribunal o agencia de tierras. En los demás sigue diciendo «el título».

### 1. Los miles se escriben como decimales — Confirmado
- **Hoy:** «VEINTE PUNTO CERO CERO CERO (20.000) M2». También «1.500 acciones» sale como «UNO PUNTO QUINIENTOS» y la escritura 4.120 como «CUATRO PUNTO CIENTO VEINTE».
- **Riesgo:** si letras y cifras difieren, prevalecen las letras (Decreto 960, art. 19). La escritura vendería 20 m².
- **Dónde:** `leer` y `area`, en `src/sdk/filtros.ts`. Es una decisión deliberada, fijada en `filtros.test.ts`. Visible en 7 minutas de ejemplo.
- **Propuesta:** un punto seguido de tres cifras son miles: «VEINTE MIL (20.000)». En áreas y medidas, donde «72.500 M2» puede ser 72,5, preguntar cuál es y bloquear hasta que alguien responda.

### 2. Vivienda nueva: falta el mecanismo de amparo — Confirmado
- **Norma:** la escritura debe indicar «entidad otorgante, valor y vigencia» y protocolizar la prueba; sin ella «no se realizará la inscripción» ([Decreto 1077 de 2015, art. 2.2.6.7.2.1](https://www.funcionpublica.gov.co/eva/gestornormativo/norma.php?i=90645)). Su aplicación por municipio y fecha de licencia está en el [Decreto 1617 de 2023](https://www.funcionpublica.gov.co/eva/gestornormativo/norma.php?i=222950). No comprobé cambios posteriores.
- **Dónde:** `actos/compraventa/acto.yaml`, que solo avisa de la certificación de ocupación.
- **Propuesta:** preguntar si es la primera venta de una vivienda nueva obligada al amparo. Si lo es, exigir el documento e incluir: «LA PARTE VENDEDORA constituyó con [entidad] el mecanismo de amparo de perjuicios patrimoniales de la Ley 1796 de 2016, por valor de [valor] y con vigencia [vigencia]. Se protocoliza el documento que acredita su constitución y pago.»

### 3. Cancelación del patrimonio de familia: falta el Defensor de Familia — Confirmado
- **Norma:** el Defensor se pronuncia «aceptando, negando o condicionando»; si calla, la escritura «dejará constancia de lo ocurrido» ([Decreto 19 de 2012, art. 87](https://www.funcionpublica.gov.co/eva/gestornormativo/norma.php?i=45322)).
- **Hoy:** solo hay un aviso. Si negó la cancelación, nada la bloquea.
- **Propuesta:** usar `negocio.defensor_familia`, que ya existe y ningún acto usa, y separar «La negó» de «La condicionó». Bloquear si la negó. En `patrimonio-consentimientos`, según el caso:
  - «El notario comunicó la solicitud al Defensor de Familia, que aceptó la cancelación.»
  - «…que la condicionó; las condiciones se cumplieron, según los documentos que se protocolizan.»
  - «…que no se pronunció dentro de los quince (15) días hábiles que fija la ley, de lo cual se deja constancia.»

### 4. Venta de mejoras: no protege la vivienda familiar — Confirmado
- **Norma:** el notario debe indagar por el estado civil y la afectación; desconocerla produce nulidad absoluta ([Ley 258 de 1996, art. 6](https://www1.funcionpublica.gov.co/eva/gestornormativo/norma.php?i=10794)).
- **Hoy:** `venta-mejoras` no trae la indagación ni bloquea si hay afectación o patrimonio de familia.
- **Propuesta:** bloquear en ambos casos y añadir la indagación al vendedor y al comprador, como en la compraventa.

### 5. Compraventa que nunca se inscribió — Confirmado
- **Hoy:** la cancelación la bloquea y remite a la resciliación, que afirma: «Esa escritura está inscrita en ese folio». Sería falso.
- **Norma:** el dominio pasa con la inscripción (Código Civil, art. 756), y los otorgantes pueden dejar sin efecto su escritura (Decreto 960, art. 46).
- **Propuesta:** en `negocio.cancelacion_clase`, separar «Una transferencia de un inmueble ya inscrita» (bloquea) de «Una transferencia que nunca se inscribió» (permite), con aviso de verificarlo en el certificado.

### 6. Transferencia por restitución de tierras: declara una posesión que puede no existir — Confirmado
- **Hoy:** quien transfiere declara que el inmueble «lo posee materialmente» y que se entrega «real y materialmente».
- **Norma:** la compensación procede cuando la restitución material es imposible, por ejemplo, porque el bien ya se restituyó a otra persona ([Ley 1448 de 2011, art. 97](http://www.secretariasenado.gov.co/senado/basedoc/ley_1448_2011_pr002.html)).
- **Propuesta, solo en ese acto:** «…que no lo ha enajenado antes y que su situación material es la que describe la sentencia» y «El inmueble se entrega en el estado material que describe la sentencia.»

## B. Precisión jurídica

Los puntos 7 a 19 están corregidos; los textos de las normas se consultaron el 25 de diciembre de 2026. Límites de lo corregido:
- **Baldío (9) y predio priorizado (12):** son avisos. El certificado no siempre dice si el predio es rural, y la minuta no sabe qué municipios están priorizados.
- **Desembolso (10):** la hipoteca de cuantía indeterminada no lo menciona, porque su importe no se conoce al firmar.
- **Donación (18):** la minuta ya no afirma que no requiere insinuación, y se avisa que el valor es menor que el avalúo. No se bloquea.
- **Hijos (19):** se usan las palabras de la norma, «mayores incapaces».

| # | Defecto | Propuesta | Estado |
|---|---|---|---|
| 7 | **Título de adquisición impreciso.** «Por el título número 366… de NOTARIA 27». El Decreto 960, art. 32, pide indicar «precisamente» el título. Está en 28 cláusulas y 427 minutas de ejemplo. Las dos referencias reales dicen de qué título se trata, de quién se adquirió y en qué oficina se registró. | Un solo filtro que, si el despacho es una notaría, diga «la escritura pública número … del …, otorgada en la Notaría …». Para un juzgado, «la providencia…». Añadir «inscrita en el folio …». | Confirmado |
| 8 | **El vendedor no declara recibido lo pagado.** Si la escritura dice que el precio se pagó, no se admite prueba en contrario, salvo la nulidad o falsificación de la escritura (Código Civil, art. 1934). Sin eso, el título queda expuesto a la resolución por falta de pago (art. 1930). Ambas referencias lo incluyen. | Preguntar qué recibió ya el vendedor y añadir: «LA PARTE VENDEDORA declara recibida a satisfacción la suma de …». Nunca presumirlo. | Confirmado |
| 9 | **Hipoteca sobre un baldío adjudicado.** Durante cinco años solo garantiza créditos agropecuarios de entidades financieras ([Ley 160 de 1994, art. 73](https://www.funcionpublica.gov.co/eva/gestornormativo/norma.php?i=66789)). Ninguna hipoteca avisa. | Aviso en las hipotecas y la ampliación cuando el predio es o parece rural. | Confirmado |
| 10 | **Hipotecas especiales abiertas.** Falta la constancia del desembolso, base del impuesto de registro ([Ley 788 de 2002, art. 58](https://normograma.dian.gov.co/dian/compilacion/docs/ley_0788_2002.htm)). | «Para liquidar el impuesto de registro se deja constancia de que el desembolso efectivo del crédito es de [valor]. Este valor no limita la garantía.» | Confirmado |
| 11 | **Hipoteca abierta sin límite.** Falta la constancia de la base de los derechos notariales ([Decreto 1069 de 2015, art. 2.2.6.13.2.6.2](https://www.funcionpublica.gov.co/eva/gestornormativo/norma.php?i=74174)). | En `hipoteca-credito`: «Para liquidar los derechos notariales y el impuesto de registro se deja constancia…». | Confirmado; exigir la carta, por confirmar |
| 12 | **Predio rural en municipio priorizado.** Hay que informar a la Agencia Nacional de Tierras si pasa de dos UAF o si su primera adjudicación tiene más de quince años ([Decreto 33 de 2025, art. 2.14.6.4.15](https://www.funcionpublica.gov.co/eva/gestornormativo/norma.php?i=259621)). | Aviso en las ventas rurales. | Norma confirmada; vigencia y municipios, por confirmar |
| 13 | **Escritura con el inmueble equivocado.** Cancelarla es «un acto sin cuantía» (Decreto 1069, art. 2.2.6.1.3.2.1), pero la resciliación declara el valor de la venta. | Preguntar si ese fue el motivo. Si lo fue, «SIN CUANTÍA» y citar la norma. | Confirmado |
| 14 | **El dueño compra el usufructo.** Una cláusula lo obliga a restituirlo y otra dice que se extingue. | Omitir la restitución y pedir al registrador cancelar el usufructo e inscribir la consolidación. Lo segundo, también en la cancelación por muerte. | Confirmado |
| 15 | **Obras mayores en el usufructo.** Falta que el usufructuario paga el interés legal de lo invertido ([Código Civil, art. 856](http://www.secretariasenado.gov.co/senado/basedoc/codigo_civil_pr026.html)). | «…, a quien se le paga, mientras dure el usufructo, el interés legal del dinero invertido en ellas.» | Confirmado |
| 16 | **Leasing de vivienda familiar.** No menciona la devolución del canon inicial y los saldos si no se ejerce la opción ([Decreto 2555 de 2010, art. 2.28.1.2.4](https://www.funcionpublica.gov.co/eva/gestornormativo/norma.php?i=40032)). | Añadirla, remitiendo a ese artículo. | Confirmado |
| 17 | **Cesión de zonas con embargo.** Exige la autorización, pero la escritura no la menciona. | Añadir `cesion-obligatoria` y `cesion-anticipada` a la condición de `predio-libertad`. | Confirmado |
| 18 | **Donación con avalúo superior al tope.** Dice que «no requiere insinuación» aunque el avalúo catastral pase de cincuenta salarios mínimos. | No imprimir la frase en ese caso y pedir que se revise el valor. | Frase confirmada; bloquear, por confirmar |
| 19 | **Inventario de bienes de los hijos.** Dice «mayores con discapacidad»; el Decreto 1069, art. 2.2.6.15.2.3.1, dice «mayores incapaces», y la discapacidad no quita la capacidad (Ley 1996 de 2019, art. 6). | Limitarlo a menores bajo patria potestad y avisar si hay una interdicción anterior sin revisar. | Texto confirmado; solución, por confirmar |
| 20 | **Reserva de dominio en venta civil.** La Ley 45 de 1930 le quita ese efecto en inmuebles; el Código de Comercio, art. 952, la admite. | Aviso: si la venta es civil, usar el pacto comisorio. | Por confirmar |
| 21 | **Vivienda que recibe un adjudicatario o fideicomitente.** El sistema pide dejar constancia de la vivienda familiar, pero no hay cláusula; en la restitución de fiducia ni avisa. | Añadir la indagación. | Por confirmar |

## C. Redacción

- **Se indaga a una sociedad por su matrimonio** (23 minutas de ejemplo). Si ningún vendedor es persona natural: «LA PARTE VENDEDORA declaró bajo la gravedad de juramento que el inmueble… no está afectado a vivienda familiar.»
- **Frase rota con apoderado** (8 minutas; 7 cláusulas). Hoy: «declaró bajo la gravedad de juramento, quien comparece por apoderado(a) por medio de este(a) y según lo declarado en el poder, que…». Propuesta: «por medio de su apoderado(a) y según lo declarado en el poder, declaró bajo la gravedad de juramento que…».
- **Concordancia y puntuación.** «A y B constituyó hipoteca» → «constituyeron». Doble punto después de «S.A.» en 10 minutas. Usufructo de varios inmuebles, en singular.
- **Arrendamiento.** «El destino es: Otro uso» → pedir cuál es.
- **Hipoteca abierta de un inmueble afectado.** El mensaje debe explicar que la ley lo permite con la firma de ambos cónyuges, pero que esta minuta no lo cubre; la hipoteca cerrada ya lo dice.
- **Aviso de los 90 días hábiles.** Se repite en la cláusula de registro y en el otorgamiento. Basta uno.
- **Extinción por destrucción.** Decir que el terreno sigue gravado solo si la destrucción fue total (Ley 675 de 2001, art. 9).

## D. Qué no conviene agregar

Las referencias reales traen reparto de gastos, origen de fondos, servicios públicos y renuncias extensas. Son costumbre o acuerdos de cada negocio, no requisitos de validez. Agregarlos siempre volvería rígida la minuta. Si la notaría piloto los usa, conviene ofrecerlos como cláusula opcional.

## E. Límites de esta revisión

- La hizo una IA. No reemplaza la lectura de un notario, que sigue pendiente en el [plan](PLAN.md).
- No se leyó la Resolución SNR RES-2026-001726-6 ni se cotejaron los códigos registrales con la tabla oficial vigente.
- Los actos sin hallazgos se apoyan en parte en criterio propio. En especial: sociedades por acciones simplificadas, fundaciones, minas, aeronaves y servidumbres de servicios públicos.
- No se probaron lecturas de documentos reales, solo expedientes ficticios.
