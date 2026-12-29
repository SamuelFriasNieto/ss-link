# @ss-link/feature-rematch

Funcionalidad «Revancha» (capa `feature`: depende de `core` y `family-pokemon`). Al hablar con un entrenador o un líder ya vencido, pregunta si se vuelve a combatir (ADR 0071).

- `src/logic` (`./logic`, corre en el motor): `rematchLogic`. Recuerda si está puesta con el puerto `STORAGE` (`settings/rematch.json`, lo mismo para todas las partidas; de serie, apagada) y llama al motor (`REMATCH`) en **cada** `frame`, también apagada. Mientras el motor dice que alguien espera, lo manda a la ventana, y le devuelve la respuesta. Sin la capacidad, manda el motivo.
- `src/texts`: lo que lee el jugador, en cada idioma (ADR 0075). La lógica lo elige con `ctx.locale` y la interfaz con su propiedad `locale`.
- `src/ui` (`./ui`, corre en la ventana): `RematchSetting`, la casilla de Ajustes → Partida, y `RematchQuestion`, el diálogo, que la app monta encima del juego (`OVER_GAME`). Es el `Dialog` de la familia: Escape o B es que no, y A, combatir.
- `src/messages.ts`: el contrato entre ambas partes.
- Cada jugador elige la suya: no viaja por la sala. El combate se ofrece a la pareja como cualquier otro, y de eso se encarga `friend-panel`.
