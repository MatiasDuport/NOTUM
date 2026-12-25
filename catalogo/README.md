# Cómo agregar un acto

Un acto es solo datos: no se toca `src/`. El esquema está en [`catalogo.ts`](../src/sdk/catalogo.ts); los modelos por seguir son [`cancelacion-hipoteca`](actos/cancelacion-hipoteca/acto.yaml) (simple) y [`compraventa`](actos/compraventa/acto.yaml) (completo).

1. **Fuente oficial primero.** Cada requisito y cláusula cita la norma, el artículo y la fecha de consulta: `"Ley 258 de 1996, art. 4 (2026-12-23)"`. Lo que no se pueda sostener en una norma leída no se exige ni se afirma.
2. **`actos/<acto>/acto.yaml`.** Al crearlo se quita de `no-disponibles.yaml`. El `nombre` cabe en 50 caracteres. `codigo` solo si está en `codigos-registrales.yaml`. `orden` es su lugar en una escritura con varios actos: cancelar 10–19, transferir 20–29, gravar 30–39, proteger o limitar 40–49, lo demás 50 o más.
3. **Papeles.** `origen` dice de dónde sale cada uno: otro papel, un documento, `acto.papel` o un campo `negocio.*` de tipo persona o inmueble. Si ningún documento lo trae, se pregunta quién es. `menores` nombra los papeles en que un menor de edad puede actuar por medio de sus padres; en los demás se bloquea. Las cláusulas nombran a cada parte por su `etiqueta` en mayúsculas: LA PARTE VENDEDORA.
   **Tarifa.** `tarifa` nombra una regla de [`tarifas.yaml`](tarifas.yaml), y puede cambiar su `norma` o agregar una `nota`. Es la notarial, que no siempre coincide con la de registro.
4. **Datos.** Se reutilizan los de `campos.yaml`. Uno nuevo va en su grupo, con `opciones` si la respuesta es cerrada. Lo que las partes redactan a su gusto (facultades, estatutos, un reglamento) es un campo `literal`: se pega y se imprime igual; con `redacta` y una guía, además se puede pedir a la IA. Lo que ningún documento trae lo escribe una persona, así que se pide solo lo que la minuta usa.
5. **Requisitos.** `bloquea` solo si la ley impide autorizar sin eso; `constancia` si basta con dejarlo escrito; `advierte` si hay que mirarlo; `apoya` si solo evita preguntas. `incluye: [disposicion]` sirve al vender o gravar un inmueble, y `enajenacion` al transferirlo. Un caso que la minuta no cubre se bloquea y se dice.
6. **`clausulas/*.liquid`.** Una cláusula por tema, en un solo párrafo si se puede, en tercera persona y con forma neutra. Se reutilizan las que sirvan igual. Los filtros están en [`filtros.ts`](../src/sdk/filtros.ts): `pesos`, `numero`, `fecha`, `documento`, `mayusculas`, `area`, `titulo`, `alguno`, `ninguno`, `dice`, `no_dice`, `despues_de`, `edad`. Un dato desconocido nunca vale como "no".
7. **`admite`.** Un acto se combina con otro solo si una norma o una práctica notarial publicada lo respalda.
8. **`casos.yaml`.** Al menos cuatro: simple (sin nada que bloquee), con variantes, con faltantes y con contradicción. `pnpm vitest run evals/casos -u` escribe lo esperado en `casos/*.txt`: se lee completo, como lo leería un notario.
9. **Comprobar.** `pnpm vitest run src/sdk evals/casos evals/recorrido` y `pnpm check`.

Un acto que no se pueda redactar bien con estas piezas se queda en `no-disponibles.yaml` con su `motivo`.
