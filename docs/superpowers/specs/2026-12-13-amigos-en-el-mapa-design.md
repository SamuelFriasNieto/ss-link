# Amigos en el mapa (diseño)

- Fecha: 2026-12-13
- Estado: aprobado (2026-12-13)
- Parte de: `main` con el PR #17 integrado

## Intención

El usuario quiere ver a su compañero de sala dentro del juego, andando por su mapa, como en LinkCable. Los dos juegan a SoulSilver España, pero pidió que funcione **entre versiones** y que sigamos con melonDS DS.

Lo marcado como «propuesta» es decisión nuestra y se puede corregir.

## Lo que verá el usuario

Cada compañero es un personaje más del juego: camina con su animación y queda detrás de árboles y casas. En la columna lateral, debajo del panel de amigos, hay un panel nuevo:

```
Amigos en el mapa
[x] Ver a mis amigos en el juego
Ves a Ana.
```

- **Quién se ve:** cualquier jugador de la sala con HeartGold o SoulSilver que esté en tu mapa (a 256 casillas como mucho: más lejos sería un dato disparatado) o, si los dos estáis en exteriores, a 20 casillas como mucho.
- **Cómo se ve:** chico o chica, andando, corriendo o en bici, mirando hacia donde mira. Se le puede atravesar, y pulsar A delante no hace nada.
- **Cuándo se oculta:** si hace Surf o Vuelo, se aleja, carga otro juego o sale de la sala. Si abre un menú o entra en combate, se queda quieto donde estaba.
- **Mientras tú estás en un menú, un diálogo, una puerta o un combate, tus amigos desaparecen**, y vuelven al terminar (propuesta). Es lo que impide que se queden en tu partida: el juego solo guarda en esos momentos, también cuando guarda la propia historia.
- **El interruptor** viene encendido, se recuerda y solo cambia lo que ves tú: los demás te siguen viendo (propuesta).
- **Si la versión del juego no se reconoce**, el panel lo dice. Tú no ves a los demás, pero ellos a ti sí, solo cuando estáis en el mismo mapa y siempre con aspecto de chico.

## Fuera de esta versión

Nombres encima del personaje, el Pokémon que sigue a cada uno, ver el Surf y el Vuelo, los gestos y hablarle con A. Diamante, Perla y Platino tampoco: son otro mundo y otro motor.

**Sería un fracaso aunque funcionara** que un amigo se quedase en el `.sav`, que el juego se colgase o que bajase de 4×.

## Lo que se ha comprobado

Prueba desechable sin ventana, con el SoulSilver España del usuario y copias de su partida y de un estado:

- El juego crea, mueve y borra al personaje con sus propias funciones, sin tocar el emulador. Un paso andando son 16 fotogramas y corriendo, 8.
- Funciona tras cargar estados, tres veces seguidas, y tras un combate.
- Al entrar en una casa o cruzar a otra zona, el juego quita solo al personaje, y se puede volver a crear.
- En exteriores las coordenadas son las mismas a los dos lados de la frontera entre zonas.
- Con el personaje delante al guardar, **queda en el `.sav`** y al reabrir aparece plantado y sólido. Si se quita con el menú de guardar abierto, la partida sale limpia.
- Las funciones se encuentran por su huella, una sola vez cada una, en SoulSilver España y en SoulSilver Europa (inglés). En la inglesa también se creó y se movió al personaje.
- Leer los 4 MB de memoria cuesta 0,65 ms.

**Sin probar:** la app de verdad con sala, sonido y velocidad; HeartGold y los demás idiomas; varios amigos a la vez; la bici; los guardados de la historia; machacar A a 5× para guardar cuanto antes.

## Enfoques considerados

Cómo llamar a funciones del juego:

- **Un trocito de código en la memoria libre del juego (elegido).** No toca el emulador.
- **Pasar al DeSmuME modificado de LinkCable.** Descartado por el usuario: los estados de guardado actuales no valdrían y habría que mantener un emulador (ADR 0027).
- **Dibujar al amigo encima de la imagen.** No toca el juego, pero se vería por delante de casas y menús.

Cómo dar soporte entre versiones:

- **A. Buscar las funciones por su huella (elegido por el usuario).** Vale para idiomas que no tenemos, sin actualizar la app. Si una versión cambia demasiado, no se reconoce.
- **B. Una lista de direcciones por versión.** Directo, pero solo vale para las de la lista; no hay ROMs para comprobarlas y LinkCable no publica las del HeartGold europeo en inglés.
- **C. Cambiar la ROM en memoria al cargarla.** El código va comprimido: mucho más trabajo, y por versión.

## Cómo se construye

| Capa | Qué gana |
|---|---|
| `core` | `Memory.read` puede leer solo un trozo de una región, y `SessionContext.memory` también |
| `adapters/libretro-desktop` | La lectura por trozos |
| `families/pokemon` | La capacidad `OVERWORLD` y el formato de red `WireActor` |
| `engines/pokemon-hgss` | La implementación: huellas, llamadas al juego y personajes |
| `features/friends-on-map` | Funcionalidad nueva: sala, interruptor y panel |
| `tools/overworld` | La prueba con el juego real, para repetirla |

Lleva dos ADR, en el mismo cambio: uno para la capacidad, el código en memoria y la lectura por trozos, y otro para el formato de red.

### La capacidad `OVERWORLD`

- `self()`: tu personaje (mundo, mapa, casilla, si es exterior, hacia dónde mira, aspecto y paso), `hidden` si hace Surf o Vuelo, `away` si no hay mapa (un combate), o no disponible con su motivo.
- `show(friends)`: la lista completa de amigos que deben verse. Se llama en cada `frame`. El motor crea, mueve y quita lo que haga falta, y dice si en esta versión no se puede.

La funcionalidad decide **quién** (sala, interruptor). El motor decide **cuándo y cómo** (distancia, menús, limpieza), porque de eso depende la partida.

### El motor HG/SS

**Encontrar las funciones.** Una huella son las primeras instrucciones de una función, sin los saltos, que cambian entre versiones. Hacen falta tres: crear, borrar y una que nombra el puntero del mapa. Se buscan en el código fijo del juego cuando ya está en memoria. **Si alguna no aparece exactamente una vez, la capacidad no se ofrece.** Las huellas son del juego, no de una versión, como la forma del bloque de la partida (ADR 0018).

**Comprobar antes de escribir.** Solo se actúa si el mapa está en marcha, la lista de personajes tiene un tamaño lógico y tiene un único protagonista, en la casilla que dice el mapa.

**Llamar al juego.**
- El código y un buzón (función, datos, resultado y «hecho») van al final de la memoria que el juego declara libre (límites en `0x023FFDA0` y `0x023FFDC4`). Si no hay sitio o no está a cero, no se ofrece la capacidad.
- Para llamar, se rellena el buzón y se engancha el código a la tarea del protagonista. Se ejecuta una vez, deja la tarea como estaba y sigue con lo suyo.
- Una llamada cada vez. Si la tarea ya tiene nuestro código, **no se engancha otra vez**: se apuntaría a sí misma y el juego se colgaría. Si el juego deshace la tarea antes de ejecutarla, se da por perdida: al deshacerla borra también el enganche.

**Mover.**
- Cada amigo lleva un número propio (232 a 238, uno por jugador) y la marca de atravesable. No lleva la de permanente, así el juego lo quita solo al cambiar de mapa.
- En cada `frame`, si ha acabado su paso y no está donde debe, se le ordena otro. Con más de una casilla de retraso va más deprisa; con más de tres, se quita y se vuelve a crear.
- Solo se crea sin ninguna tarea del mapa en marcha. Si el juego no puede crearlo, se reintenta al segundo.

**Limpiar.**
- En cuanto empieza una tarea del mapa, se quitan todos.
- En cada `frame` se borra cualquier personaje con esos números que no sea de ahora: restos de un estado, de un combate o de una partida. Se hace siempre que la versión se reconozca, aunque el interruptor esté apagado o no haya sala.

### La red

Por el canal de la funcionalidad viaja `{ v: 1, actor: WireActor | null }`; `null` es «no me dibujes». `WireActor` lleva lo mismo que `self()`. Se valida entero o se descarta, como `WirePosition`.

- Se manda cuando cambia, y a quien entra en la sala.
- Si `OVERWORLD` no está disponible, la funcionalidad manda lo que sabe por `POSITION`: casilla y mapa, sin marcar exterior, mirando hacia el último paso y con aspecto de chico.
- **Como mucho 15 por segundo.** El servidor admite 40 por jugador para todos los canales, y en bici o a 5× se pasaría.
- Solo con jugadores cuyo anuncio incluya `friends-on-map`, de la misma familia y con el mismo `familyWire`. Con una app anterior no pasa nada: ni se ve ni se le ve.

## Cómo se prueba

- **Tests de cada pieza** con memoria de mentira: huellas repetidas o ausentes, doble enganche, limpieza, distancia, retrasos, validación de red y límite de envíos.
- **`tools/overworld`**, con el juego real y copias: crear, andar, correr, entrar y salir, cargar estado, y guardar lo más rápido posible a 5× y reabrir la partida. Falla si queda algún amigo en el `.sav`.
- **Dos apps en el mismo PC** con un servidor local, una con cada SoulSilver. Se mira que se vean la una a la otra y que la velocidad siga en 4×.

HeartGold queda por confirmar con quien tenga la ROM.

## Cómo lo hace LinkCable (referencia)

Igual en lo esencial: crea un personaje del juego y lo mueve escribiendo órdenes en su memoria. Cambia lo de alrededor:

- Llama al juego desde su DeSmuME modificado, y ese mismo emulador arranca un código parecido al nuestro.
- Lleva las direcciones apuntadas por versión.
- No quita a los amigos en los menús: borra los restos cada medio segundo.
- Incluye Surf, Vuelo, Pokémon detrás, gestos y nombres.

Fuentes: guía general, guía de Gen 4 y novedad del 27 de octubre de 2026 de linkcable.app; `play-DJs29mr9.js` y `stubs.cpp`, bajados el 13 de diciembre de 2026; `src/map_object.c`, `src/sys_task.c` e `include/field_system.h` de pret/pokeheartgold.
