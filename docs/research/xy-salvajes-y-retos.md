# Los salvajes en pareja y los combates entre jugadores en Pokémon X e Y

Investigación del issue #455, hecha con Pokémon X europeo 1.0 (`CTR-P-EKJA`), leyendo el código y con dos juegos conectados. Sigue a [la de los combates en pareja](https://github.com/SamuelFriasNieto/ss-link/blob/research/issue-454/docs/research/xy-combates.md). Las direcciones son del programa, salvo donde dice `DllBattle`, que van desde el principio de esa pieza. No se ha probado en Pokémon Y.

## El encuentro

- Los que salen andando usan la misma clase de evento que los entrenadores, `EventBattleCall` (`0x59911C`). Los que están al acecho, otra: `EventMovePokeEncountCall` (`0x5995D0`).
- `0x3BC520` (evento, gestor, encuentro, marcas) lo llena. El equipo salvaje queda en `evento+0x258`, y la preparación lo apunta en `+0x50`. Los de un guion pasan por `0x3BC720` y dejan `+0x258` a 0.
- `0x1CCA9C` (preparación, gestor, equipo, sitio, regla, música, montón) hace la preparación: rival 0, y regla 0, o 4 si es una horda.
- Las marcas (`preparación+0xA8`): `0x40`, nunca visto; `0x80`, `4` y `0x200`, encuentros especiales; `0x20`, hierba alta; `0x4000`, agua.
- Poner el paso del evento a 8 lo acaba sin combate, y el jugador sigue libre.

## Dos contra dos

- Con el modo 2 y la regla 1, `DllBattle` monta el combate con rival 0 igual que contra un entrenador solo: los dos salvajes tienen que ir en el equipo del puesto 1, porque lo capturado se busca solo en él.
- Hace falta un equipo vacío en el puesto 3, y que los huecos sin nadie estén limpios.
- El juego solo deja lanzar una Ball cuando queda un salvaje, como en las hordas.

## El final

- `preparación+0x11C` es el resultado: 0 y 2, perdido; 1, ganado; 3, alguien ha huido; 5, capturado. `+0x11D`, el número del capturado en su equipo, o 6.
- `EventBattleReturn` (`0x3C73E8`) recoge lo capturado: mote, Pokédex, y equipo o caja.
- Lance quien lance, en el juego del puesto 0 sale 5, y en el del compañero, 1 y 6. Quién la ha lanzado va en el guion del turno: `69 00 22`, y cuatro bytes después, el puesto y el objeto.
- Cada juego gasta la Ball de su propia mochila.

## La cuenta de una captura

La hace cada consola (`DllBattle+0x2EE40`; la bonificación de la Ball, en `+0x2FA2C`), con el azar del combate, que es el mismo. Lo que depende de cada partida:

| Qué | De dónde |
| --- | --- |
| Captura segura, al principio de la aventura | `preparación+0xB2` |
| Marcas y terreno | `preparación+0xA8` y `+0x0B` |
| Cuántas especies tiene (captura crítica y hierba alta) | Pokédex, `0x4B08EC` |
| Si tiene esa especie (Repeat Ball) | Pokédex, `0x4B06EC` |
| Poder O de captura | `[preparación+0xB8]+0x4D`, `0x412538` |
| Momento del día (Ocaso Ball) | `0x1D4158` |

Las cuatro funciones se llaman desde `DllBattle` por un salto indirecto que solo usa esa cuenta. Sin igualarlas, la copia del compañero a veces no capturaba, y se quedaba sin la experiencia.

## Formas en las tablas

Flabébé (669), formas 1 a 4; Basculin (550), forma 1; Pumpkaboo (710), formas 1 a 3; y Scatterbug (664), forma 30, que quiere decir que la elige el juego.

## Un jugador contra otro

- `0x1CC8CC` (preparación, gestor, sitio, regla, red, 1, puesto, montón) prepara el combate entre dos consolas: rival 3, modo 0, regla 0 (individual) o 1 (doble), y puesto 0 o 1. Antes hay que vaciar la preparación. El mapa se puede ocupar con el evento de entrenador de siempre.
- Con rival 3, `EventBattleReturn` no copia el equipo, no toca el dinero ni mira quién evoluciona. Con el resultado 0 o 2, el paso 5 lo toma por una derrota: para que quien pierde siga en el mapa hay que cambiarlo.
- Con rival 0 o 1 sí copia el equipo de `preparación+0x4C`, da el dinero de `+0x118` y mira quién evoluciona, sea cual sea el resultado.
- Rendirse en el menú del combate acaba el combate en los dos: gana el otro.

### La experiencia

`DllBattle+0x66170` la calcula cuando cae alguien. Entre jugadores no lo hace, por dos motivos:

- Sale si el rival no es 0 ni 1 (el `bne` de `+0x661A0`).
- Solo reparte por los que caen del segundo bando, que son los números del 12 en adelante. En el puesto 1 los rivales son los del 0 al 11, así que hay que darle la vuelta a esa comparación (`blo` por `bhs`).

### Las peticiones

El juego del puesto 0 manda a cada jugador lo que tiene que contestar (paquetes `0x17` y `0x27`; la respuesta, `0x18`). El primer byte dice qué es: 3, una orden; 5, a quién sacar cuando cae el suyo. La de 5 llega a los dos, y quien no tiene que cambiar contesta solo.

Visto con dos Pokémon X: individual y doble, con y sin experiencia, ganando cada lado.
