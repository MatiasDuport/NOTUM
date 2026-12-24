# 0003 — Respaldo automático

- **Contexto:** la IA puede leer mal sin avisar, y confirmar a mano cada documento quita la ventaja de usar NOTUM.
- **Decisión:** un dato se acepta sin preguntar solo con una segunda evidencia: cálculo del código, cruce entre documentos o cinco relecturas iguales. Sin ella, se pregunta. Cada respaldo se activa por tipo de documento en `catalogo/fiabilidad.yaml`, con la medición que lo demuestra, y se retira si falla.
- **Descartado:** una confirmación obligatoria por documento, confiar en una sola lectura y usar otro modelo como segunda opinión, que encarece y complica cada lectura.
- **Consecuencias:** más llamadas a la IA en datos sin cruce. Lo no demostrado sigue en modo asistido, con un clic por documento.
