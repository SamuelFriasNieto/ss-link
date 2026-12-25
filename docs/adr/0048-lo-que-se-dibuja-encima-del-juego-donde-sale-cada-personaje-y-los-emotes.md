# 0048. Lo que se dibuja encima del juego: dónde sale cada personaje y los emotes

- Fecha: 2026-12-19

## Contexto

En #56 se decidió que, como en LinkCable, los emotes (8, con las teclas 1 a 8 o el stick derecho) y la flecha hacia un amigo seguido **los dibuja la app encima de la imagen del juego**, no el juego. Así no se llama a ninguna función del juego, varios jugadores pueden tener un emote a la vez y sirve igual para otros juegos (issue #76).

Para eso la app tiene que saber dónde sale cada personaje en la pantalla. HeartGold y SoulSilver dibujan el mapa en 3D, con una cámara inclinada que cambia según el mapa. Las funcionalidades solo pintaban en la columna.

## Decisión

**Capacidad nueva y opcional de la familia Pokémon, `ON_SCREEN`** (`pokemon.on-screen`, `OnScreen`), sin respaldo de familia:

- `where()` da, encima de la cabeza de cada personaje de tu mapa, un `ScreenSpot` (índice de la pantalla de la consola y sus píxeles). Lo da para ti (`self`) y para los amigos que se pasaron a `Overworld.show` y se ven ahora (`friends`, por id de jugador).
- Un punto fuera de la pantalla dice hacia dónde está. Sin mapa en marcha, nadie.
- Sin `ON_SCREEN`, la app no ofrece emotes ni flechas, y nada falla.

**En la 4.ª generación se proyecta con la cámara del propio juego.**

- `FieldSystem + 0x24` es la `Camera` (perspectiva, posición, objetivo y «arriba»), y cada personaje tiene su posición 3D en `+0x70`.
- `camera.ts`, de `system-nds`, hace lo que `G3_LookAt` y `G3_Perspective` de la DS. No hay constantes por versión ni por mapa.
- «Encima de la cabeza» es casilla y media por encima de los pies.
- El mapa sale en la pantalla de arriba, salvo en el Subsuelo (Platino y Diamante), que sale en la de abajo (`undergroundMaps` en los datos de su programa).

En la 5.ª generación es igual, con la cámara del mapa en marcha (`+0xA4`) y la posición de cada personaje (`+0x44`).

**La app gana una zona encima del juego, `OVER_GAME`** (`apps/desktop/src/renderer/features.ts`), como `IN_ROOM` en la sala.

- `GameView` monta ahí las interfaces que dibujan encima, dentro de `#game` (también a pantalla completa).
- Les da dónde se ve cada pantalla (`PlacedScreen`, tipo nuevo de `core`) y el tamaño del hueco.
- `friends-on-map` dibuja en un lienzo transparente que no recibe el ratón, así que el táctil sigue llegando al juego.

**Los emotes:**

- Teclas: acciones `emote1` a `emote8` en Controles, con las teclas 1 a 8 de fábrica.
- Mando: el stick derecho, empujado hacia una de sus 8 direcciones (arriba el 1, en el sentido de las agujas del reloj; mantenerlo no repite).
- La app manda `{ emote: n }` al canal de interfaz de `friends-on-map`.
- La lógica lo manda a la sala por un **canal propio, `friends-on-map.emote`**: `{ v: 1, emote }`, con una palabra (`exclamation`, `question`, `heart`, `smile`, `cross`, `check`, `dots`, `zzz`). Como mucho 4 por segundo.
- Dura 2 s desde que llega, y uno nuevo sustituye al anterior.

**Seguir a un amigo** es solo de la interfaz: a quién sigues no viaja ni se guarda.

- La etiqueta dice a cuántas casillas está, si está en otro mapa o a qué otro juego juega. Lo calcula la lógica con `Overworld.self()` y el `WireActor` de cada uno.
- La flecha va sobre su cabeza si se le ve, o en el borde de la pantalla.

**Ya no hay interruptor «Ver a mis amigos en el juego»** (#56). El motivo por el que no se ve a los demás pasa al aviso de arriba de la columna (`gameWarnings`, con lo que dice ahora la funcionalidad).

## Alternativas consideradas

- **Los bocadillos del propio juego** (las órdenes 75 y 103, el efecto 18): solo uno a la vez en todo el mapa, llaman a código del juego, no hay 8 y no valdrían para otros juegos.
- **Calcular la posición en pantalla con la diferencia de casillas y unas constantes:** la cámara cambia según el mapa, y en las escenas se mueve.
- **Leer las matrices de la DS (`NNS_G3dGlb`):** habría que encontrar otra estructura más. La `Camera` del mapa ya basta, y la proyección cae justo en los pies (comprobado con SoulSilver ES y EN).
- **Los emotes por el canal del personaje:** una app anterior tomaría cualquier mensaje de ese canal por «no me dibujes».
- **Un mensaje común para que cualquier funcionalidad diga «ahora no puedo» al aviso:** sería otro contrato, y hoy solo lo necesita esta.

## Consecuencias

- Cuesta leer la cámara y los personajes una vez más por fotograma, y la lógica manda a la ventana dónde sale cada uno en cada fotograma en el que cambia.
- `tools/overworld` marca en sus capturas, con una cruz, dónde dice `ON_SCREEN` que está cada cabeza.
- Un motor de otro juego que quiera emotes y flechas ofrece `ON_SCREEN`; la interfaz no cambia.
- `OVER_GAME` vale para otras funcionalidades que dibujen encima del juego. Lo que dibujan va encima de la imagen, también a pantalla completa.
- Los emotes de una app anterior no se ven en esta ni al revés, y nada falla: el canal es nuevo.
- Sin el interruptor, todos los de la sala se ven siempre. Se acepta porque a la sala solo se entra con el código.
