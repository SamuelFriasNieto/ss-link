# 0008. Versiones de juego como datos e identificación en tres niveles

- Fecha: 2026-12-07
- Precisado por 0018: en HeartGold y SoulSilver, por prefijo también funciona la posición, y en Blanco y Negro, todo, sin datos de la versión.

## Contexto

Cada juego tiene varias versiones (idiomas, revisiones, hacks). Escribir código para cada una no escala: basta con identificarlas por huella y aplicar datos.

## Decisión

El código se escribe una vez por **motor** (juegos que comparten código fuente). Cada versión es un `versions/*.json` con huella SHA-1, código del juego, idioma y direcciones. Identificación en tres niveles: **exacta** (huella conocida); **por código completo** (p. ej. `IPGS` con otra huella: se usan esos datos como "no verificada" y cada lectura pasa una comprobación de cordura); **por prefijo** (p. ej. `IPG` de otra región: el motor se carga sin tabla y solo funcionan las capacidades genéricas). Los parches de código se localizan por patrones de bytes.

El código solo no siempre basta: muchos hacks de Esmeralda conservan `BPEE` con la memoria en otro sitio. Un motor puede ofrecer `confirm`, que mira unos trozos de la ROM, y `identifyRom` se lo pregunta cuando la huella no es exacta. Si dice que no es su programa, ese motor no cuenta y, si no hay otro, se juega sin motor, como un juego que no se reconoce. `pokemon-gen3` comprueba que el código del juego nombre, donde lo hace el de esa versión, las direcciones que el motor lee (`usedAt`, en `versions/*.json`). Los demás motores no lo ofrecen.

En DS, `pokemon-gen4` agrupa los juegos de cuarta generación. Separar sus motores duplicaría el código común que depende de la consola, porque la familia no puede depender de `system-nds` (ADR 0003).

Blanco y Negro van en otro, `pokemon-gen5`: son otro programa. De 124 huellas de la 4.ª generación probadas en su código solo apareció una, muy corta, y tampoco coinciden sus estructuras. Lo común a las dos generaciones ya está en la familia, y lo que sea de la consola pasa a `system-nds` cuando lo usen los dos. Entre sí, Blanco y Negro son un programa y dos juegos, `games/bw/`.

`pokemon-gen6` lleva dos programas: el de X e Y (`game.ts`) y el de Rubí Omega y Zafiro Alfa, que es el mismo vuelto a compilar y se escribe como diferencias sobre el primero (`oras.ts`). `programs.ts` da a cada versión los datos del suyo.

El prefijo identifica el juego aunque falte la versión. Cada versión declara su juego con `gameId`. HeartGold y SoulSilver comparten los datos de un programa en `games/hgss/`, y Diamante y Perla son también uno solo, `games/dp/`. Lo único que cambia entre dos juegos de un programa son rutas de archivos de la ROM: van en un JSON aparte junto a los del programa (`games/dp/pearl.json`), que solo puede cambiar `archives`. Los números y rasgos se validan en `game.json` y las tablas se declaran en módulos TypeScript de solo datos. Se prefiere leer un número del código localizado por huella antes que declararlo como dato. Solo los números comunes a la generación quedan fijos en el motor.

Un programa puede no traer todavía todos sus datos: Platino (`games/pt/`) y Diamante y Perla (`games/dp/`) tienen solo los averiguados. Los que trae se validan igual. Mientras falte alguno (`isComplete`), el motor ofrece solo lo que recibe los datos de su programa: lo que lee la partida, el combate en curso y la ROM, los salvajes si se puede leer el mapa en marcha (`hasField`) y, si están todos los datos del mapa (`hasMap`), los amigos en el mapa y hablar con ellos, y la historia en pareja si están los de la partida (`hasStory`) y sus tablas. Para lo demás da un motivo y no toca el juego. Pasar los datos a cada módulo se hace al adaptar esa capacidad, no todos a la vez. Leer Platino con los números de HeartGold y SoulSilver daría basura o rompería la partida.

El motor decide por datos, rasgos y funciones encontradas. `game.test.ts` vigila que la identidad quede en la identificación y la carga de datos y que los módulos de datos carezcan de funciones e importaciones de valores.

## Alternativas consideradas

- **Código por versión**: duplica lógica y no escala.
- **Solo coincidencia exacta**: un hack o un volcado distinto quedaría sin nada.
- **Comprobar el programa al activar el motor**, sin tocar la identificación: la biblioteca y la sala seguirían anunciando el hack como el juego original.
- **Completar los datos que faltan con los de otro programa**: el error solo se vería jugando, quizá con la partida ya dañada.

## Consecuencias

Añadir una versión es añadir un JSON y registrarlo con una línea en `src/versions/index.ts` del motor (skill `/nuevo-juego`). Nunca se muestran datos basura con apariencia de buenos.
