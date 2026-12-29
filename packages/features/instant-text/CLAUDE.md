# @ss-link/feature-instant-text

Funcionalidad "Texto instantáneo" (capa `feature`: depende de `core` y `family-pokemon`). Los mensajes del juego salen enteros, sin escribirse letra a letra (ADR 0068).

- `src/logic` (`./logic`, corre en el motor): `instantTextLogic`. Recuerda si está puesto con el puerto `STORAGE` (`settings/instant-text.json`, lo mismo para todas las partidas; de serie, apagado) y se lo pide al motor (`INSTANT_TEXT`) en **cada** `frame`, también apagado: un estado guardado puede traer el juego cambiado. Sin la capacidad, o si el motor dice que no, manda el motivo.
- `src/texts`: lo que lee el jugador, en cada idioma (ADR 0075). La lógica lo elige con `ctx.locale` y la interfaz con su propiedad `locale`.
- `src/ui` (`./ui`, corre en la ventana): `InstantText`, la casilla. La app la pone en Ajustes → Partida, que solo está montada mientras se ve: por eso lo elegido lo guarda la lógica.
- `src/messages.ts`: el contrato entre ambas partes.
- Cada jugador elige el suyo: no viaja por la sala.
