# 0076. El joystick de la consola entra en el estado de los mandos

- Fecha: 2026-12-26

## Contexto

`InputState`, lo que la ventana manda al emulador, solo llevaba botones y la táctil: la DS no tiene más. La 3DS (#403) tiene además un joystick que mide cuánto se empuja, y los juegos lo distinguen de la cruceta: en Pokémon X e Y la cruceta anda y el joystick patina.

En la ventana, el stick izquierdo del mando hacía de cruceta para todos los juegos, y las teclas solo sabían de botones.

## Decisión

**`InputState.stick` es el joystick de la consola**, de -0x7fff a 0x7fff en cada eje, con el mismo sentido que la táctil. Es opcional: sin él, está suelto. El adaptador lo da como el mando analógico izquierdo de libretro, el que pide Azahar.

**Cada consola dice si lo tiene** (`SystemPlugin.stick`), y llega a la ventana en el mensaje `session`. Con una consola que lo tiene, el stick izquierdo del mando es el joystick y la cruceta sigue siendo la cruceta. Sin él, el stick izquierdo hace de cruceta, como siempre, y el estado no lleva `stick`.

**La ventana no pone zona muerta.** Azahar ya tiene la suya, y dos seguidas quitarían recorrido.

**El joystick también va con teclas**: cuatro acciones más en Ajustes › Controles, de fábrica I, J, K y L, que lo empujan del todo. Van las últimas de la lista: a quien ya usaba una de esas teclas se le respeta, y esa dirección se queda sin tecla. Solo se ven, y solo hacen algo, con una consola que tenga joystick.

**Los controles son comunes a todas las consolas.** Los botones de la 3DS se llaman como los de la DS.

## Alternativas consideradas

- **Mandar siempre el stick y que cada núcleo lo use o no**: el de la DS también sabe de mandos analógicos y puede darles otro uso.
- **Que el stick izquierdo sea a la vez cruceta y joystick**: en X e Y las dos cosas mueven al personaje de distinta manera.
- **Controles aparte para cada consola**: habría que configurarlas una a una y convertir lo que ya tiene guardado cada jugador, para unos botones que son los mismos.
- **Solo con mando**: con teclado no se podría patinar.

## Consecuencias

- Una consola nueva con joystick solo tiene que declararlo.
- Al cambiar una tecla en un juego de DS se le puede quitar al joystick sin verlo, porque sus filas no salen. Se arregla en el mismo sitio con un juego de 3DS abierto.
- ZL, ZR y el segundo joystick, que solo tiene la New 3DS, no están. El stick derecho del mando sigue siendo para los emotes (ADR 0048).
