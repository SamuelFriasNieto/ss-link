# 0063. Capacidad PARTY_CARE: curar el equipo fuera de combate con la función del propio juego

- Fecha: 2026-12-21

## Contexto

Queremos un botón en el panel «Tu equipo» que cure todo el equipo en cualquier momento fuera de combate: todos los PS, sin estados y con los PP al máximo, como en un Centro Pokémon. El panel no puede saber cómo cura cada juego, y escribir a mano los PS, el estado y los PP de cada Pokémon cifrado obligaría a repetir las reglas del juego, con su suma de comprobación.

El juego ya tiene la función que lo hace, `Party_HealAllMembers`. Con un emulador modificado se podría llamar entre dos fotogramas. Nuestro melonDS no lo está, pero el motor de 4.ª generación ya sabe pedirle al juego que ejecute una de sus funciones dentro de su propio bucle (`GameCaller`, ADR 0028).

## Decisión

La familia Pokémon define **`PARTY_CARE`**, sin respaldo de familia (ADR 0009). Cada motor la ofrece si sabe curar:

- `blocked()`: null si ahora se puede curar; si no, el motivo. Los motivos son `battle`, `not-on-field` (sin el mapa en marcha y libre: un diálogo, una puerta, una escena o el menú de la X abierto, comprobado en HeartGold, Platino, Diamante y Perla), `healthy` (nada que curar) y `unsupported` (en esta versión no se sabe).
- `heal()`: pide la cura. Responde `started`, `busy` (el juego está haciendo otra cosa por la app: hay que volver a pedirlo) o el motivo. `healing()` dice si la cura pedida aún no se ha hecho. Es síncrona, como todo lo que se mira en cada fotograma: quien la usa (`status-panel`) vuelve a pedirla en cada fotograma hasta que empieza o pasan unos 5 s.
- **El motor de 4.ª generación** llama a `HealParty(party)` de pret (`use_item_on_mon.c`), la misma función que el Centro Pokémon. Se encuentra por su huella en el código fijo: la misma en SoulSilver España y HeartGold Europa (`0x02090C1C`) y en Platino España (`0x02097324`), y otra en Diamante y Perla España (`0x0208519C`), donde los números de los datos de un Pokémon van uno antes. Usa el `GameCaller` de los amigos del mapa, enganchado a la tarea del protagonista. Si la función no aparece, es `unsupported` y no se toca nada.
- **El motor de 5.ª generación** hace lo mismo en Blanco y Negro, con la función de esos juegos (`0x0201BA50` en Blanco y `0x0201BA34` en Negro, con la misma huella).
- **El motor de 6.ª generación** hace lo mismo en X e Y, con la suya (`0x0039E0EC`, igual en los dos juegos), por el `GameCaller` de la 3DS: se llama desde el bucle principal, así que no hace falta la tarea del protagonista.
- **El motor de la 3.ª generación** llama a `HealPlayerParty()` de pret (`0x080F8DCC` en Esmeralda España y `0x080F9180` en la de EE. UU., con la misma huella), por el buzón de los amigos del mapa (`GameCode`). No recibe nada: el equipo está siempre en el mismo sitio. Su huella va aparte: si una ROM modificada la cambia, no se puede curar, pero los amigos siguen.
- Cuándo se puede, la espera y la regla de «en plena forma» son iguales en todos: están en la familia (`GamePartyCare`, `party-care.ts`). Cada motor dice dónde está la función, dónde el equipo y qué Pokémon hay en él: en DS van seguidos (`readTeam`), y en la GBA y la 3DS lo lee cada motor.
- **«En plena forma»** sale de la partida: todos los PS, el estado a 0 y los PP al máximo, que son los base de la ROM (`archives.moves` de cada programa) más un quinto por cada Más PP (`maxPp` e `isHealthy`). Lo que no se puede leer cuenta como «hay algo que curar»: más vale un botón que deja curar de más que uno que no deja. En el mapa, el juego tiene un Pokémon a medio descifrar uno de cada dos fotogramas (HeartGold EU): ese cuenta como en la última lectura buena de su hueco, si es el mismo (en DS, por su PID; en la 3DS, por su clave).
- No viaja nada por la sala. Cambia la partida en memoria, como el Centro Pokémon, y queda en el `.sav` cuando el jugador guarda.

## Alternativas consideradas

- **Escribir los PS, el estado y los PP en la memoria**: habría que descifrar, cambiar y volver a cifrar cada Pokémon con su suma de comprobación, y calcular los PP máximos igual. Si el juego tiene un Pokémon a medio descifrar en ese momento, se rompe. El juego ya sabe hacerlo bien.
- **Llamar a la función entre fotogramas**: necesitaría un melonDS modificado.
- **Que la interfaz decida si hay algo que curar con `PARTY`**: `PARTY` no trae el estado ni los Más PP, y añadirlos a `PartyMon` arrastraría el formato de red y el codificador. El motor ya lee la partida.
- **Curar con el mapa ocupado** (un diálogo, una puerta, una escena): la tarea del protagonista puede no avanzar y la cura se quedaría esperando; un guion podría estar leyendo el equipo. Solo con el mapa libre, como cuando escribe la historia (ADR 0030).

## Consecuencias

Tu fila de la sala enseña el botón «Curar» solo donde el motor sabe hacerlo, y explica por qué no se puede cuando no se puede.

La cura comparte `GameCaller` (`GameCode` en Esmeralda) con los amigos del mapa y los combates en pareja, que solo hacen una llamada a la vez: con ellos ocupados, la cura espera. En Blanco y Negro, además, espera a que se recoja lo que ha contestado el juego al crear el evento de hablar con un amigo: la respuesta se guarda en un sitio que la llamada siguiente pisa.
