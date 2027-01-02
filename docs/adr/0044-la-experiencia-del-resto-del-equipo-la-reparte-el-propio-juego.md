# 0044. La experiencia del resto del equipo la reparte el propio juego

- Fecha: 2026-12-14

## Contexto

Se quiere que los Pokémon que no combaten ganen una parte de la experiencia (issue #36). En los combates normales la reparte el juego, con código que se carga con cada combate. En los combates en pareja la repartimos nosotros (ADR 0038), solo a los tres que luchan.

## Decisión

**Capacidad nueva de la familia, `EXP_SHARE`** (`pokemon.exp-share`): `share(percent)`, que se llama en cada `frame` con la parte elegida (0, apagado) y dice si en este juego se puede. La ofrece cada motor, sin respaldo de familia. Cuándo y cómo se toca el juego lo decide el motor.

**En HeartGold, SoulSilver, Platino y Diamante se cambian tres puntos del código del combate**, que saltan a un bloque nuestro en la memoria libre. Se localizan por su huella en el trozo de la ROM que los lleva, sin datos de la versión: qué trozo es lo dicen los datos del programa, y el código es el mismo en todos. Dónde guarda el juego cada cosa en su pila va con la huella que se encuentra. Para leerlo, `system-nds` gana `openOverlay`.

**En Blanco y Negro es lo mismo, en otra función.** Calcula de una vez lo que gana cada uno del equipo, y los tres puntos están en ella: el objeto Repartir Experiencia, los que no lucharon y el tope de nivel (ADR 0056), con un solo bloque para las dos capacidades. La parte se pone **antes** del ajuste por nivel que hace el juego: uno de nivel bajo puede cobrar más que el que lucha, como con Repartir Experiencia en esa generación. Los huevos se descartan preguntando al juego.

**En X e Y el juego ya reparte**: con su Repartir Exp. encendido, los que no luchan ganan la mitad, y quien lucha cobra siempre entero. Con nuestra opción puesta manda ella, esté como esté el objeto, y nunca se suman; apagada, el objeto hace lo suyo. Es un solo punto, donde el juego decide esa mitad, y vale igual al capturar. El código va en `DllBattle`, idéntica en los dos juegos: en lo que sobra de la última página de su propio código, unos 3 KB a cero que llegan y se van con ella. En el final del programa solo quedan 92 bytes, y la memoria pedida a la consola (`OwnMemory`) haría depender esto de una llamada al juego. Lo mantiene `CodeHooks`, de `system-3ds`, sin esperas: la pieza aparece entera (ADR 0074).

**En Esmeralda son cuatro puntos de la función que la reparte,** que saltan a un bloque en el hueco del final de la ROM, el mismo para el tope de nivel. Con nuestra opción puesta, a quien lucha no se le quita nada por los que llevan Repartir Experiencia, y quien no lucha cobra lo que diga la opción; apagada, el objeto hace lo suyo. El juego ejecuta la ROM desde donde está: no hay que esperar a que la cargue en cada combate.

**Apagar no quita el código: pone a cero los datos que lee.** Con ellos a cero hace lo mismo que el original.

**El código recién cargado se cambia con `Memory.write`.** El juego lo acaba de escribir, y con eso el emulador ha tirado lo que tuviera traducido. Solo si ya estaba en marcha hace falta `writeCode` (ADR 0037).

**Antes de cambiarlo se espera a que esté entero.** El juego lo descomprime del final al principio, copiando trozos de lo que ya ha escrito, y puede acabarse el fotograma a medias: un salto escrito entonces aparecía copiado por todo el código, y el combate se colgaba. Se cambia cuando lo que hay por debajo de los puntos lleva un fotograma igual, y los fotogramas se cuentan con los refrescos que lleva la consola, no con las llamadas. Es `CodeHooks`, de `system-nds`, y lo usan los dos motores.

**En pareja, el mismo porcentaje se aplica en nuestro reparto**, que pasa de los tres que luchan a todo el equipo. Cada juego usa el de su jugador: no cambia el formato de red.

## Alternativas consideradas

- **Cambiar los números desde la app en cada fotograma:** con el juego acelerado se saltaría repartos (ADR 0021).
- **Sumar la experiencia al volver al mapa:** habría que rehacer niveles, movimientos y evoluciones.
- **Poner y quitar el código al cambiar la opción:** a mitad de un combate costaría una pausa, y un estado guardado podría traerlo puesto con la opción apagada.
- **Usar siempre `writeCode`:** unos 55 ms de parón al empezar cada combate, sin necesidad.

## Consecuencias

- La experiencia ganada es del juego y acaba en el `.sav` al guardar, como cualquier otra.
- Los estados de guardado llevan nuestro bloque. Se reconoce por su marca y se pone al día.
- Si una versión del núcleo dejara de tirar la traducción al cargar el combate, el caso `reparto` de `tools/duo-battle` fallaría: entonces, `writeCode`.
