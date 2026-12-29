# @ss-link/feature-repel

Funcionalidad «Repelente constante» (capa `feature`: depende de `core` y `family-pokemon`). Que al andar no salga ningún salvaje, o solo los que no son más débiles que el primero del equipo (ADR 0065).

- `src/logic` (`./logic`, corre en el motor): `repelLogic`. Pide el modo elegido al motor (`REPEL`) en **cada** `frame`, también apagado: un estado guardado puede traer el juego sin salvajes. Sin la capacidad, o si el motor dice que no, manda el motivo. No recuerda lo elegido: cada sesión empieza apagada, a propósito.
- `src/texts`: lo que lee el jugador, en cada idioma (ADR 0075). La lógica lo elige con `ctx.locale` y la interfaz con su propiedad `locale`.
- `src/ui` (`./ui`, corre en la ventana): `Repel`, en «Dónde estás» (`shows`, ADR 0022): un desplegable, siempre a la vista, y marcado (`.repel.on`) mientras está puesto.
- `src/messages.ts`: el contrato entre ambas partes.
- Cada jugador elige el suyo: no viaja por la sala. En pareja, con él puesto no te unes a los salvajes del otro; de eso se encarga el motor (`wildReady`).
