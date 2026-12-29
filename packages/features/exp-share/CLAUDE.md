# @ss-link/feature-exp-share

Funcionalidad "Experiencia para el resto del equipo" (capa `feature`: depende de `core` y `family-pokemon`). Los Pokémon que no combaten ganan una parte de lo que ganan los que sí (ADR 0044).

- `src/logic` (`./logic`, corre en el motor): `expShareLogic`. Recuerda la parte elegida con el puerto `STORAGE` (`settings/exp-share.json`, la misma para todas las partidas) y se la pide al motor (`EXP_SHARE`) en **cada** `frame`, también apagada: un estado guardado puede traer el juego cambiado. Sin la capacidad, o si el motor dice que no, manda el motivo.
- `src/texts`: lo que lee el jugador, en cada idioma (ADR 0075). La lógica lo elige con `ctx.locale` y la interfaz con su propiedad `locale`.
- `src/ui` (`./ui`, corre en la ventana): `ExpShare`, el desplegable. La app lo pone en Ajustes → Partida, que solo está montada mientras se ve: por eso lo elegido lo guarda la lógica.
- `src/messages.ts`: el contrato entre ambas partes, y `PERCENTS`, lo que se puede elegir.
- Cada jugador elige la suya: no viaja por la sala. En los combates en pareja la aplica el motor a los Pokémon de este jugador.

- El **tope de nivel** (ADR 0056) solo aparece con `LEVEL_CAP`. Se recuerda por ROM en `settings/level-cap-<sha1>.json` (null o desfase de −50 a +50), se aplica cada fotograma y se avisa (`notice`, que la app enseña como notificación sobre el juego) al alcanzar el tope por primera vez en la sesión y si no se puede aplicar.
