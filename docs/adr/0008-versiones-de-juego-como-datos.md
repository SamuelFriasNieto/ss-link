# 0008. Versiones de juego como datos e identificación en tres niveles

- Fecha: 2026-12-07
- Precisado por 0018: en HeartGold y SoulSilver, por prefijo también funciona la posición, sin datos de la versión.

## Contexto

Cada juego tiene varias versiones (idiomas, revisiones, hacks). LinkCable no escribe código por versión: las identifica por huella y aplica datos.

## Decisión

El código se escribe una vez por **motor** (juegos que comparten código fuente). Cada versión es un `versions/*.json` con huella SHA-1, código del juego, idioma y direcciones. Identificación en tres niveles: **exacta** (huella conocida); **por código completo** (p. ej. `IPGS` con otra huella: se usan esos datos como "no verificada" y cada lectura pasa una comprobación de cordura); **por prefijo** (p. ej. `IPG` de otra región: el motor se carga sin tabla y solo funcionan las capacidades genéricas). Los parches de código se localizan por patrones de bytes.

En DS, `pokemon-gen4` agrupa los juegos de cuarta generación. Separar sus motores duplicaría el código común que depende de la consola, porque la familia no puede depender de `system-nds` (ADR 0003).

El prefijo identifica el juego aunque falte la versión. Cada versión declara su juego con `gameId`. HeartGold y SoulSilver comparten los datos de un programa en `games/hgss/`. Los números y rasgos se validan en `game.json` y las tablas se declaran en módulos TypeScript de solo datos. Se prefiere leer un número del código localizado por huella antes que declararlo como dato. Solo los números comunes a la generación quedan fijos en el motor.

Un programa puede no traer todavía todos sus datos: Platino (`games/pt/`) tiene solo los averiguados. Los que trae se validan igual. Mientras falte alguno (`isComplete`), el motor ofrece solo lo que recibe los datos de su programa y únicamente lee: la partida (`PARTY`, `POSITION` y `POKEDEX`), el combate en curso (`BATTLE`) y la ROM (`GAME_TEXT` y `SPRITES`). Da un motivo para lo demás: no ejecuta código del juego ni escribe en su memoria. Pasar los datos a cada módulo se hace al adaptar esa capacidad, no todos a la vez. Leer Platino con los números de HeartGold y SoulSilver daría basura o rompería la partida.

El motor decide por datos, rasgos y funciones encontradas. `game.test.ts` vigila que la identidad quede en la identificación y la carga de datos y que los módulos de datos carezcan de funciones e importaciones de valores.

## Alternativas consideradas

- **Código por versión**: duplica lógica y no escala.
- **Solo coincidencia exacta**: un hack o un volcado distinto quedaría sin nada.
- **Completar los datos que faltan con los de otro programa**: el error solo se vería jugando, quizá con la partida ya dañada.

## Consecuencias

Añadir una versión es añadir un JSON y registrarlo con una línea en `src/versions/index.ts` del motor (skill `/nuevo-juego`). Nunca se muestran datos basura con apariencia de buenos.
