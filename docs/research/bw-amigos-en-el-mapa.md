# Blanco y Negro: el mapa en marcha y sus personajes

Investigación del issue #349, parte 1. Comprobado el 2026-12-25 con las ROMs de España, `IRAS` (Blanco) e `IRBS` (Negro), y partidas fabricadas. Solo hechos; lo no comprobado va marcado **[sin confirmar]**.

**Conclusión: se puede hacer como en la 4.ª generación, y guardar es más seguro.** El juego ya sabe enseñar a otros jugadores (Zona Nexo, `field_comm_actor.c`) y tiene una marca para que un personaje no entre en la partida.

Las direcciones son las mismas en los dos juegos. Se dan para seguir el rastro: en el motor cada función se busca por su huella. Los nombres de archivo salen del propio juego, que apunta en cada bloque de memoria qué archivo lo pidió.

## El mapa en marcha

Lo que señala `gamePointer` (`0x02146208`):

| Sitio | Qué es |
| --- | --- |
| `+0x18` | el evento en curso (menú, guion, puerta, combate). 0: el jugador está libre |
| `+0x1C` | los datos del juego; en `+0x1A8`, el gestor de personajes |
| `+0x20` | el mapa en marcha. 0 con la bolsa abierta o en combate |

En el mapa en marcha: `+0x94`, los efectos; `+0xA4`, la cámara; `+0x108`, el modo (abajo).

## Los personajes (`fldmmdl.c`, trozo 10)

Gestor: cuántos caben (u16, `+4`; son 64) y dónde están (`+0x18`). Cada uno ocupa `0x100`:

| Sitio | Qué es |
| --- | --- |
| `+0x00` | marcas: 1 existe, 4 escondido, `0x20` no se borra al cruzar de zona, `0x80` no choca, `0x2000` va por raíles |
| `+0x04` | marcas: `0x200` tiene orden, `0x400` orden acabada, `0x80000` no se para cuando hablas, **`0x100000` no se guarda** |
| `+0x08`, `+0x0A` | número (u16; el jugador es `0xFF`) y zona |
| `+0x0C`, `+0x0E` | dibujo y código de movimiento (0, quieto) |
| `+0x18` | hacia dónde mira: 0 arriba, 1 abajo, 2 izquierda, 3 derecha |
| `+0x26`, `+0x28` | orden y por qué paso va |
| `+0x2A` | cómo se anima: 0 quieto, 3 andando |
| `+0x3C`, `+0x3E`, `+0x40` | casilla X, altura y casilla Z (s16) |
| `+0x44` | posición X, altura y Z (`fx32`, 16 unidades por casilla) |
| `+0x84` | su tarea: los datos en `+0x10` y la función en `+0x14` |

| Función | Dirección |
| --- | --- |
| Crear (gestor, cabecera, zona) | `0x0216CE10` |
| Borrar (personaje) | `0x0216CEDC` |
| Crear como la Zona Nexo | `0x021943F4` |

Cabecera (`0x24` bytes): u16 número, dibujo, movimiento, tipo, marca, guion, dirección, tres datos y dos límites; u32 a 0 en `+0x18`; s16 X y Z en `+0x1C`; altura `fx32` en `+0x20`.

**Las órdenes son las mismas que en la 4.ª generación**: mirar 0, pasos de 16, 8, 4 y 2 fotogramas en 12, 16, 20 y 84, y correr 88, más la dirección.

**Dibujos** (tabla en `0x021D88D0`): chico a pie 1, en bici 2 y con Surf 3; chica 4, 5 y 6. Hay un tope de dibujos distintos cargados: al pasarlo sale solo la sombra. En la Ruta 1 caben los seis a la vez.

## Pedir algo al juego

`GameCaller` de `pokemon-gen4` funciona **sin cambios**: las tareas tienen la misma forma (función en `+0x14`, datos como segundo argumento). Se engancha a la tarea del jugador.

**Memoria libre:** `0x023B47B0`–`0x023E0000`, según los límites del sistema (`0x023FFDA0` y `0x023FFDC4`), unos 174 KiB. Llena de marcas, seguía intacta tras andar, cambiar de zona, entrar y salir de una casa, abrir el menú y la bolsa (Negro), y tras un combate salvaje (los dos). **[sin confirmar]** en la Zona Nexo y con la C-Gear encendida.

## Qué se guarda

El bloque `0x1E200` son los 64 personajes, a `0x50` bytes cada uno. `0x0200EE64` los copia y **se salta los que tienen la marca `0x100000`**, la que pone la Zona Nexo.

Guardando de verdad, en los dos juegos:

| | Personajes en las dos mitades | Bytes que cambian (Blanco / Negro) |
| --- | --- | --- |
| Sin amigo | 10 | 990 / 1006 |
| Amigo con la marca | 10 | 990 / 1006 |
| Amigo sin la marca | **11** | 1026 / 1042 |

Con la marca puesta, un amigo puede seguir en el mapa mientras se guarda. Hay que ponerla en la misma llamada que lo crea.

## Qué pasa con ellos

- Al cruzar de una zona a otra, el juego borra los que no llevan `0x20`; por una puerta, todos.
- La bolsa y los combates los conservan.
- Con guion 0, pulsar A ante uno no hace nada.

## Altura y raíles

- La matriz de una zona (u16 en `+0x04` de `a/0/1/2`) es 0 en los exteriores que se tocan: ahí las coordenadas siguen.
- El juego ajusta solo la altura de cada personaje al suelo de su casilla, escaleras incluidas. Qué piso elige donde hay dos, **[sin confirmar]**.
- **Hay mapas sin casillas**, por raíles: Ciudad Porcelana (28), Puente Saeta (249) y Calle Victoria (214), al menos. El modo sale de la clase (`[mapa+0x108]`) y la tabla de `0x021D356C`: 0 casillas, 1 raíles, 2 mixto (Puente Villa, 255). Allí la posición del jugador no es entera, y a un amigo se le mueve escribiendo su posición y su animación en cada fotograma.

## Cámara

`+0x04` y `+0x08` seno y coseno del campo de visión, `+0x0C` proporción, `+0x14` plano cercano, `+0x20` desde dónde, `+0x2C` arriba, `+0x38` hacia dónde. Los mismos datos que en la 4.ª generación.

## Surf

`0x021ACAF8(efectos, dirección, posición, personaje, 1)` pone el Pokémon de Surf debajo; se va solo con su personaje.

**Hay un único modelo para todos**: si hay dos, los dos se dibujan donde el último, también el del propio jugador. Se arregla sin tocar el código del juego: en cada efecto (`[[efectos+0x20]+8]`, de `0xD4` en `0xD4`) se cambia la función de dibujo (`+0xC8`, `0x021ACF99`) por una nuestra que antes llama a `0x021ACC71` con los mismos datos, que recoloca el modelo. Probado en los dos juegos, sobre tierra; **[sin confirmar]** en el agua y con el jugador haciendo Surf.

## Queda para las partes siguientes

Vuelo, hablar con un amigo, curar y el repelente.
