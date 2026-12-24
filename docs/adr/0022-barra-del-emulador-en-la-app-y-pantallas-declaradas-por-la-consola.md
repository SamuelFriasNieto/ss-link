# 0022. Barra del emulador en la app y pantallas declaradas por la consola

- Fecha: 2026-12-12

## Contexto

La app tenía una sola colocación: la imagen del emulador, entera, en un lienzo. El usuario quiere una barra como la de LinkCable para elegir velocidad, sonido, disposición y tamaño de las pantallas.

Para colocar las pantallas por separado hay que saber dónde está cada una dentro de la imagen y cuál es táctil. Eso depende de la consola, y la ventana no debe saber de consolas concretas (ADR 0001).

## Decisión

- **La barra es de la app**, como la sala (ADR 0013): existe sin ROM, vale para cualquier juego y manda sobre el bucle del emulador, que ninguna funcionalidad ve. Lo que el jugador elige se guarda en la ventana (`localStorage`), para todos los juegos.
- **Una funcionalidad puede tener un control en la barra** (`IN_TOOLBAR`, en `features.ts`), si es algo que se cambia mientras se juega, como el repelente constante (ADR 0065). Solo sale con un juego cargado que la tenga, y su estado es de su lógica, no de los ajustes de la barra. La barra le hace el sitio y devuelve el teclado al juego; no sabe qué hay dentro.
- **Cada sistema declara sus pantallas** en `SystemPlugin.screens`: su rectángulo en la imagen y si es táctil. El motor las manda a la ventana en el mensaje `session`.
- **La ventana las coloca.** Cada pantalla es un lienzo; una función pura (`screen-layout.ts`) calcula dónde va. El emulador sigue dando siempre la misma imagen y no se entera.
- **El táctil solo escucha en su lienzo** y traduce a coordenadas de la imagen completa, que es lo que espera el puerto `Emulator`.
- **`Storage` gana `savedAt`**, la fecha de la última escritura, para decir cuándo se guardó la partida aunque fuera en otra sesión.

## Alternativas consideradas

- **Las disposiciones del propio núcleo** (melonDS DS tiene ocho): no dejan un reparto libre, cambiarlas pasa por el emulador y mezclan la colocación con el táctil.
- **La barra como funcionalidad:** solo existiría con un juego cargado y necesitaría puertos nuevos para mandar sobre el motor.
- **Escribir las medidas de DS en la ventana:** era lo que había; cada consola nueva obligaría a tocarla.
- **Guardar la fecha del guardado en los ajustes de la ventana:** mentiría si el `.sav` se cambia por fuera.

## Consecuencias

- Una consola de una pantalla funciona sin tocar la ventana: los controles de disposición no aparecen.
- Un sistema nuevo tiene que declarar `screens`.
- Las medidas son las de la imagen original. Subir la resolución interna (el bloque siguiente del diseño) obligará a escalar los rectángulos.
- Los atajos (`,` `.` `E`) son acciones de la app, separadas de los botones de la consola: el bloque de teclas configurables podrá cambiarlos sin tocar `input.ts`.
