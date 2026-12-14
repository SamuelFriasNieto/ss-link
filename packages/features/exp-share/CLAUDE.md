# @ss-link/feature-exp-share

Funcionalidad "Experiencia para el resto del equipo" (capa `feature`: depende de `core` y `family-pokemon`). Los Pokémon que no combaten ganan una parte de lo que ganan los que sí (ADR 0044).

- `src/logic` (`./logic`, corre en el motor): `expShareLogic`. Recuerda la parte elegida con el puerto `STORAGE` (`settings/exp-share.json`, la misma para todas las partidas) y se la pide al motor (`EXP_SHARE`) en **cada** `frame`, también apagada: un estado guardado puede traer el juego cambiado. Sin la capacidad, o si el motor dice que no, manda el motivo.
- `src/ui` (`./ui`, corre en la ventana): `ExpShare`, el desplegable. La app lo pone en Ajustes → Juego, que solo está montada mientras se ve: por eso lo elegido lo guarda la lógica.
- `src/messages.ts`: el contrato entre ambas partes, y `PERCENTS`, lo que se puede elegir.
- Cada jugador elige la suya: no viaja por la sala. En los combates en pareja la aplica el motor a los Pokémon de este jugador.
