# NOTUM — Decisiones de arquitectura (ADR)

| ADR | Estado | Leer al tocar |
|---|---|---|
| [0001 — Monolito modular](0001-monolito-modular.md) | Aceptada | Servicios, despliegue |
| [0002 — Minuta por cláusulas](0002-minuta-por-clausulas.md) | Aceptada | Catálogo, redacción, formato de la minuta |
| [0003 — Respaldo automático](0003-respaldo-automatico.md) | Aceptada | Lectura, verificación, automatización |

## Reglas

- Crear un ADR solo si la decisión es costosa de revertir, se descartó una alternativa real y el SDD no basta para explicar el porqué. En caso de duda, no crearlo.
- Formato: el del [0001](0001-monolito-modular.md), con cuatro viñetas de una o dos frases. Número siguiente y fila en el índice.
- Estados: Propuesta, Aceptada, Rechazada o Sustituida por NNNN.
- Si una decisión aceptada cambia, crear otro ADR y actualizar solo el estado del anterior. Al aceptarlo, ajustar el SDD o el DESIGN.
