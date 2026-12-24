# @ss-link/feature-repel

Funcionalidad «Repelente constante» (capa `feature`: depende de `core` y `family-pokemon`). Que al andar no salga ningún salvaje, o solo los que no son más débiles que el primero del equipo (ADR 0065).

- `src/logic` (`./logic`, corre en el motor): `repelLogic`. Pide el modo elegido al motor (`REPEL`) en **cada** `frame`, también apagado: un estado guardado puede traer el juego sin salvajes. Sin la capacidad, o si el motor dice que no, manda el motivo. No recuerda lo elegido: cada sesión empieza apagada, a propósito.
- `src/ui` (`./ui`, corre en la ventana): `Repel`, en la tira bajo el juego (`StripSlot` de la familia, ADR 0022). El desplegable va en la tarjeta de los detalles; en la tira solo sale mientras está puesto («Repelente: débiles»), y pulsarlo abre la tarjeta.
- `src/messages.ts`: el contrato entre ambas partes.
- Cada jugador elige el suyo: no viaja por la sala. En pareja, con él puesto no te unes a los salvajes del otro; de eso se encarga el motor (`wildReady`).
