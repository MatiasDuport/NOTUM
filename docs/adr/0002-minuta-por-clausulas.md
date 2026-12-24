# 0002 — Minuta por cláusulas

- **Contexto:** cientos de actos, con variantes y combinaciones. Una misma cláusula se repite en muchos.
- **Decisión:** cada acto es un conjunto de datos en `catalogo/`, con cláusulas reutilizables y condiciones. El código las arma sobre un único `base.docx`, que trae todo el formato.
- **Descartado:** una plantilla de Word por acto o combinación, que multiplica archivos y errores, y la redacción libre con IA, que no garantiza el texto.
- **Consecuencias:** agregar un acto no toca `src/` y una corrección llega a todas las minutas; un error también. Por eso cada cláusula cita su fuente y tiene casos de prueba.
