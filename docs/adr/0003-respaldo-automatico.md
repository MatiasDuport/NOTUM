# 0003 — Respaldo automático

- **Contexto:** la IA puede leer mal sin avisar, y confirmar a mano cada documento quita la ventaja de usar NOTUM.
- **Decisión:** un dato se acepta sin preguntar solo con una segunda evidencia: cálculo del código, cruce entre documentos o cuatro lecturas iguales. Sin ella, se pregunta. Cada respaldo se activa por tipo de documento en `catalogo/fiabilidad.yaml`, con la medición que lo demuestra, y se retira si falla.
- **Descartado:** una confirmación obligatoria por documento, confiar en una sola lectura y usar otro modelo como segunda opinión, que encarece y complica cada lectura.
- **Cuatro y no cinco (2026-12-24):** repitiendo lo ya leído de 308 expedientes ficticios, la quinta costaba un 23 % más de relecturas y solo evitaba dos errores, en números largos de foto que ahora cubre el recorte ampliado. Con tres aparecían errores en vendedores y compradores.
- **El cruce no basta para un número largo en dos imágenes (2026-12-24):** en la medición de 300, un código catastral de 30 cifras se leyó igual de mal en un escaneo y en una foto. Ahora solo se cruza con un PDF con texto; si no hay, se relee y se confirma en el recorte ampliado, primero solo en el certificado para gastar menos.
- **Consecuencias:** más llamadas a la IA en datos sin cruce. Lo no demostrado sigue en modo asistido, con un clic por documento.
