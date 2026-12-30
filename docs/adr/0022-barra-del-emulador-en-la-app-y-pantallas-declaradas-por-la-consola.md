# 0022. Barra del emulador en la app y pantallas declaradas por la consola

- Fecha: 2026-12-12

## Contexto

La app tenía una sola colocación: la imagen del emulador, entera, en un lienzo. El usuario quiere una barra para elegir velocidad, sonido, disposición y tamaño de las pantallas.

Para colocar las pantallas por separado hay que saber dónde está cada una dentro de la imagen y cuál es táctil. Eso depende de la consola, y la ventana no debe saber de consolas concretas (ADR 0001).

## Decisión

- **Los controles del emulador (lo que en otros ADR es «la barra») son de la app**, como la sala (ADR 0013): existen sin ROM, valen para cualquier juego y mandan sobre el bucle del emulador, que ninguna funcionalidad ve. Lo que el jugador elige se guarda en la ventana (`localStorage`), para todos los juegos.
- **Son cinco iconos encima de la columna** (`Toolbar.tsx`): volver a los juegos, estados, sonido, pantalla completa y opciones. Lo demás (velocidad, hora, volumen, pantallas, Ajustes, ocultar la columna) va en el panel de opciones. **Una hora fija o una velocidad distinta de 1× se leen junto a su icono**, sin abrirlo: nadie debe quedarse de noche o acelerado sin darse cuenta. Con la columna oculta, los iconos quedan en una tira vertical junto al juego.
- **La portada es el último juego a toda la ventana** (`Selector.tsx`): la pantalla, el sitio, cuándo se guardó y el equipo, y debajo las carátulas de los demás; al pulsar una, pasa a ser la de la portada. La sala se abre desde arriba a la derecha y es la misma tarjeta que en la columna.
- **Lo que enseña se apunta en cada guardado de la partida, no al cerrar** (`last-game.ts`): es desde donde se sigue jugando. La imagen es la última con el mapa libre, porque al guardar el juego tiene su menú encima. Va en la ventana (`localStorage`), por ROM de la biblioteca, y solo vale si la fecha del `.sav` es la de entonces: si se cambia por fuera, sale la carátula. La fecha la da siempre el archivo.
- **La información va en una sola columna, a la derecha, y el resto es para el juego.** Lo primero es «Dónde estás» (`Here.tsx`, `IN_HERE`): los salvajes, los objetos y el repelente constante (ADR 0065) o, en combate, solo el rival. Debajo, la sala. Nada va sobre el juego ni a su alrededor, salvo en una pantalla táctil o en una ventana pequeña:
- **Donde se toca con el dedo, los botones de la consola salen junto a las pantallas**, debajo o a los lados, y nunca encima: la de abajo también se toca. Un ajuste los quita o los pone siempre.
- **En una ventana del tamaño de un móvil, la columna se abre encima del juego** con su icono, porque los dos no caben. **Con los botones en pantalla, también**, aunque la ventana sea grande: en una tableta, la columna al lado alejaría A, B, X e Y del pulgar. Es de ese momento: lo elegido para una ventana grande no cambia.
- **En la sala, cada persona sale una vez**, tú la primera: su cara, dónde está y su equipo en miniatura; al pulsarla, su equipo entero y todo lo que se puede hacer con ella. Con más de cuatro, cada una en una línea: caben las ocho. Quién hay lo dice la app, que es la dueña de la sala (ADR 0013), y cada funcionalidad pone lo suyo de esa persona (`IN_ROOM`).
- **El chat va al final de la sala, con su campo siempre a la vista.** Si no cabe todo, lo que se desplaza es «Dónde estás».
- **Lo importante, a la vista y entero; lo demás se abre en su sitio**, debajo de lo que se pulsa. Ningún texto se corta para que quepa: pasa a otra línea.
- **Cada funcionalidad pinta lo suyo y la app decide qué se ve junto.** Cada una dice con `shows` (de la familia) si tiene algo que enseñar o si se queda sola, como el rival en combate o los resultados de una búsqueda. Ni la app sabe qué hay dentro ni una funcionalidad sabe de las otras.
- **Cada sistema declara sus pantallas** en `SystemPlugin.screens`: su rectángulo en la imagen y si es táctil. El motor las manda a la ventana en el mensaje `session`.
- **La ventana las coloca.** Cada pantalla es un lienzo; una función pura (`screen-layout.ts`) calcula dónde va. El emulador sigue dando siempre la misma imagen y no se entera.
- **El táctil solo escucha en su lienzo** y traduce a coordenadas de la imagen completa, que es lo que espera el puerto `Emulator`.
- **`Storage` gana `savedAt`**, la fecha de la última escritura, para decir cuándo se guardó la partida aunque fuera en otra sesión.
- **El orden de la columna es fijo; en Ajustes solo se elige qué se ve.** Ajustes tiene sus secciones a un lado, por lo que se quiere cambiar (la partida, el aspecto, el vídeo, los controles) y no por qué pieza lo hace.

## Alternativas consideradas

- **La barra de lado a lado, arriba:** era lo que había. Quitaba alto al juego, enseñaba siempre una decena de controles que casi no se tocan, y por eso se podían quitar uno a uno en Ajustes.
- **Reordenar los paneles arrastrándolos:** era lo que había. Con dos paneles no aporta nada, y complicaba los ajustes.
- **La captura al cerrar la ventana:** enseñaría un sitio al que no se vuelve si no se había guardado.
- **Los iconos flotando sobre el juego con la columna oculta:** taparían la imagen o la pantalla táctil.
- **Las disposiciones del propio núcleo** (melonDS DS tiene ocho): no dejan un reparto libre, cambiarlas pasa por el emulador y mezclan la colocación con el táctil.
- **La barra como funcionalidad:** solo existiría con un juego cargado y necesitaría puertos nuevos para mandar sobre el motor.
- **Un panel de la columna para cada cosa** (salvajes, objetos, rival): era lo que había. Alargaban la columna, mezclados con la sala y los amigos, y cada uno repetía el sitio.
- **Un panel para los jugadores de la sala, otro para los amigos, otro para seguirlos y otro para tu equipo:** era lo que había. Cada amigo salía tres veces, y para hacer algo con él había que saber en cuál.
- **Una tira bajo el juego con una tarjeta flotante para los detalles:** se llegó a hacer. En una línea casi todo salía cortado, la misma información estaba en dos sitios y el jugador no sabía dónde mirar.
- **Los detalles en otra columna:** con las pantallas en fila dejaría muy poco sitio al juego.
- **Escribir las medidas de DS en la ventana:** era lo que había; cada consola nueva obligaría a tocarla.
- **Guardar la fecha del guardado en los ajustes de la ventana:** mentiría si el `.sav` se cambia por fuera.

## Consecuencias

- Una consola de una pantalla funciona sin tocar la ventana: los controles de disposición no aparecen.
- Un sistema nuevo tiene que declarar `screens`.
- Las medidas son las de la imagen original. Subir la resolución interna (el bloque siguiente del diseño) obligará a escalar los rectángulos.
- Los atajos (`,` `.` `E`) son acciones de la app, separadas de los botones de la consola: el bloque de teclas configurables podrá cambiarlos sin tocar `input.ts`.
