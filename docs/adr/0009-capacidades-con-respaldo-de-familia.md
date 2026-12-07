# 0009. Capacidades con respaldo de familia

- Estado: Aceptado
- Fecha: 2026-12-07

## Contexto

Las funcionalidades no deben saber qué juego hay debajo, y algunas lecturas (p. ej. buscar el equipo de Gen 4 recorriendo la memoria) sirven para muchos juegos sin datos de versión.

## Decisión

Las funcionalidades piden **capacidades** (claves tipadas definidas por la familia, p. ej. `pokemon.party`). Las ofrecen los motores y, como respaldo genérico, las familias; si hay varias, gana la del motor. Si falta una capacidad, la funcionalidad queda no disponible con un motivo legible.

## Alternativas consideradas

- **Funcionalidades que conocen los juegos**: acoplamiento total.
- **Solo motores ofrecen capacidades**: cada motor repetiría las búsquedas genéricas.

## Consecuencias

Una funcionalidad sirve para todo juego que ofrezca lo que necesita. Las claves de capacidad son contratos: cambiarlas necesita ADR y revisión.
