# 0068. Capacidad INSTANT_TEXT: el propio juego pinta los textos de golpe

- Fecha: 2026-12-25

## Contexto

Se quiere que los mensajes salgan enteros, sin escribirse letra a letra, y que se pueda elegir (issue #339). La velocidad «rápida» de los juegos de la 4.ª generación sigue pintando una letra por fotograma: no basta con forzarla.

## Decisión

**Capacidad nueva de la familia, `INSTANT_TEXT`** (`pokemon.instant-text`): `apply(on)`, que se llama en cada `frame`, también apagado, y dice si en este juego se puede. La ofrece cada motor, sin respaldo de familia.

**En la 4.ª generación se cambia una sola llamada del juego.** `RunTextPrinter` pide pintar a `RenderFont` una vez por fotograma. Esa llamada salta a un bloque nuestro en la memoria libre, que la repite sin la espera entre letras hasta que el texto termina o pide esperar. La última respuesta vuelve al juego, que sigue como siempre: el botón, las pausas y los avisos que lanzan sonidos a mitad de mensaje son suyos.

Ahí, **apagar es poner a cero el dato que lee el bloque**, como en el reparto de experiencia (ADR 0044).

**En la 5.ª generación no hace falta bloque.** La tarea del texto ya sabe pintar varias letras por fotograma, y dentro de esa vuelta respeta el botón, las pausas y los avisos. Se cambian tres órdenes suyas: las dos que leen cuántas letras tocan (ahora, 255) y la que apunta la espera tras cada letra (ahora, nada). Apagar es devolver las del juego. No gasta memoria libre, así que tampoco dice cuál lo está en esos juegos.

**En la 6.ª generación tampoco.** X e Y ya saben repetir letras en un mismo fotograma, y esa vuelta se para con el botón y las pausas. Se cambian dos órdenes: la que mira si ha pasado la espera (ahora, siempre) y la que lee cuántas letras tocan (ahora, 255). Los carteles ya salían de golpe.

**En la 3.ª generación** (Esmeralda) es como en la 4.ª, con un bloque que repite la función, pero va en la ROM: hay 1,7 MB libres al final, y así no gasta memoria. Salta el principio de `RenderFont`, y apagar es devolverlo; el bloque se queda. Sus direcciones son datos de la versión, y antes de tocar nada se mira que sean esas funciones.

**Se pone con `writeCode`** (ADR 0037), porque es código fijo que el juego ya ha ejecutado: una pausa al encenderlo, o al cargar un estado que no lo traiga. En cada fotograma solo se mira que siga ahí.

**Salvo en la 3.ª generación, la función se busca por su huella en la ROM**, sin datos de la versión; en la 6.ª generación, en la memoria, porque en la ROM el programa va comprimido. En la 4.ª generación hay dos, porque la estructura del texto cambia en Diamante y Perla.

## Alternativas consideradas

- **Poner la velocidad del texto en las opciones de la partida:** sigue siendo letra a letra, y acabaría en el `.sav`.
- **Quitar solo la espera entre letras:** es la velocidad «rápida».
- **Usar el modo del juego que pinta de golpe** (`TEXT_SPEED_INSTANT`): no crea la tarea del texto, así que no espera al botón ni respeta las pausas.
- **Cambiar los saltos de `RunTextPrinter` sin bloque propio** en la 4.ª generación: no necesita memoria libre, pero por cómo quedan los saltos se perderían los avisos que lanzan sonidos, y copia la ventana a la pantalla con cada letra.

## Consecuencias

- También salen de golpe los mensajes de los combates.
- Los estados de guardado llevan el cambio (en la 4.ª generación, nuestro bloque y el salto). Se reconocen y se ponen al día, también con la opción apagada. Abierto en una versión de la app anterior a esta, un estado así se queda como se guardó.
- En la 3.ª generación los estados no llevan el cambio, porque no incluyen la ROM.
- En la 4.ª generación es otro bloque en la memoria libre del juego: su sitio está apuntado en `instant-text.ts` y en el `CLAUDE.md` del motor.
