# NOTUM — Datos personales

Estudio de impacto previo al desarrollo (Circular SIC 002 de 2024, instrucción IV) y procedimiento de incidentes. Se actualiza antes de tratar el primer documento real y cuando cambie un proveedor, un tipo de documento o la conservación.

## 1. Tratamiento

- **Responsable:** el notario. **Encargado:** quien opera NOTUM. **Subencargados,** en Estados Unidos: server4you (base de datos, documentos y, por ahora, copias) y Anthropic (lectura). Antes del primer documento real se suma el proveedor de las copias fuera del servidor, que también las borra a los 31 días: hoy nada las borra.
- **Titulares:** compradores, vendedores, deudores, cónyuges, apoderados y otras personas citadas en los documentos, incluidos menores.
- **Datos:** identificación, estado civil, domicilio, dirección, teléfono, correo, ocupación, bienes, precios y deudas. **Sensibles o de menores:** la foto, la firma y la huella de la cédula, el registro civil y lo que cite un poder o una sentencia. No se extraen rasgos biométricos ni el resultado de la consulta REDAM.
- **Finalidad:** preparar la minuta que pidió el titular. No se usan para otra cosa ni para entrenar modelos.
- **Recorrido:** el trabajador sube el documento → Claude lo lee → el código lo comprueba y lo cruza → la persona resuelve excepciones → se descarga la minuta.
- **Conservación:** 90 días desde la última actividad, configurable por notaría; 31 días más en copias cifradas. Es una política de NOTUM: la ley no fija un plazo, sino que limita la conservación al tiempo razonable y necesario para la finalidad y ordena suprimir después, salvo que otra norma obligue a conservar ([Decreto 1377 de 2013, art. 11](https://www.funcionpublica.gov.co/eva/gestornormativo/norma.php?i=53646), hoy [Decreto 1074 de 2015, art. 2.2.2.25.2.8](https://www.funcionpublica.gov.co/eva/gestornormativo/norma.php?i=76608)). Lo que la notaría deba conservar por ley queda en su archivo, no en NOTUM. Anthropic guarda lo enviado 30 días, o nada con retención cero, salvo lo que marquen sus filtros: hasta 2 años, y su puntuación, hasta 7 ([política](https://privacy.claude.com/en/articles/7996866-how-long-do-you-store-my-organization-s-data), 25-dic-2026).

## 2. Riesgos y medidas

| Riesgo | Nivel | Medida |
|---|---|---|
| Un dato mal leído llega a la minuta | Alto | Respaldo independiente por dato, activación solo con medición previa y control de legalidad del notario |
| Una notaría ve datos de otra | Alto | Filtro en la aplicación y seguridad por filas en PostgreSQL, con prueba de todas las rutas |
| Acceso indebido al servidor o a los archivos | Alto | Llave SSH, archivos privados, HTTPS, API key cifrada, copias cifradas y segundo factor del Desarrollador |
| Datos personales en registros, errores o repositorio | Medio | Los registros solo llevan nombre del error, código e identificadores; las pruebas usan datos sintéticos |
| Un documento trae órdenes para la IA | Medio | El modelo no tiene herramientas y solo puede devolver datos con un esquema fijo |
| Se conserva más de lo necesario | Medio | Purga diaria y registro de eliminaciones, que se repite al restaurar una copia |
| Transferencia fuera de Colombia | Medio | País que la SIC lista con protección adecuada y contrato que nombra a los subencargados |

**Proporcionalidad:** la notaría ya recibe estos documentos para la escritura. NOTUM guarda solo lo que usa la minuta y lo borra; una lectura manual evitaría el envío a Anthropic, pero no reduce los datos que se tratan.

**Antes del primer documento real:** contrato de transmisión firmado con el notario, copias fuera del servidor, aviso a los titulares por parte de la notaría y respuesta de Anthropic sobre la retención cero.

## 3. Derechos de los titulares

Las consultas y reclamos los atiende el notario. NOTUM le permite corregir los datos de una solicitud o eliminarla, y el encargado le entrega lo que pida para responder.

## 4. Incidentes

1. **Contener:** suspender la notaría o el acceso afectado, revocar sesiones y cambiar las claves expuestas.
2. **Conservar pruebas:** eventos, registros y hora, sin copiar documentos.
3. **Medir:** qué datos, cuántas personas, desde cuándo y si salieron del sistema.
4. **Avisar al notario** el mismo día en que se detecte.
5. **Reportar a la SIC** dentro de los 15 días hábiles siguientes a la detección, y a los titulares si hay riesgo para ellos.
6. **Corregir** la causa, con una prueba que la reproduzca, y anotar aquí lo aprendido sin datos personales.
