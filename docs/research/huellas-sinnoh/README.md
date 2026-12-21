# Qué huellas de HG/SS sirven en Platino, Diamante y Perla, medido en las ROMs (#182)

Tarea del mapa #175. Solo hechos: no propone diseño.

## Respuesta corta

1. **Platino en español y en inglés dan exactamente lo mismo.** Las 77 huellas aparecen las mismas veces y en los mismos trozos. Las direcciones del inglés europeo (`CPUE`, revisión 10) son **las mismas** que las del desensamblado de EE. UU. que usaron las investigaciones. Las del español (`CPUS`) están desplazadas entre `+0x70` y `+0x308`. Así que lo que las investigaciones leyeron en EE. UU. vale para los otros idiomas. Las direcciones cambian con el idioma, y por eso hacen falta las huellas.
2. **Las ROMs confirman las tres investigaciones sin una sola sorpresa** ([paneles y mapa](https://github.com/SamuelFriasNieto/ss-link/issues/176), [combates](https://github.com/SamuelFriasNieto/ss-link/issues/178) y [Diamante, Perla y Platino](https://github.com/SamuelFriasNieto/ss-link/issues/179)). La única novedad es `record`, de las pantallas de los combates entre jugadores: la investigación no la pudo medir, y aparece una vez en Platino y una vez en Diamante.
3. **Cuántas aparecen, de las 77 huellas del motor:**

   | | Una vez | Varias veces | Ninguna |
   | --- | --- | --- | --- |
   | SoulSilver ES y EU (referencia) | 71 | 6 (las que el motor desempata, más `OFFSET`) | 0 |
   | Platino ES y EN | **47** | 4 | **26** |
   | Diamante ES | **30** | 5 | **42** |

   Todo lo que aparece en Diamante aparece también en Platino. Platino tiene 16 más: tres de la conexión, tres del combate y los Pokémon (`blackout`, `setMove`, `createTrainerMon`), una de capturar, `SECTION_OF_MAP`, las tres primeras pantallas de los combates entre jugadores y las cinco del reparto de experiencia y el tope de nivel.
4. **Tal cual, no funciona en Platino nada de lo que mete código en el juego:**
   - `findBattleCode` da 16 funciones y 2 punteros sin encontrar;
   - `findWildCode`, `findGameCode` (el mapa) y `findFollowerCode` dan null.

   Con el número de trozo como dato, en el trozo 16 aparecen todas las huellas del reparto, del tope de nivel y de las pantallas de los combates entre jugadores. `SECTION_OF_MAP` también aparece. En Diamante faltan casi todas las del trozo de combate (el 11).
5. **Una sola huella para los tres juegos de Sinnoh, en el código común: sí, casi siempre.** Lo que encuentra Platino en el ARM9 lo encuentra también Diamante, salvo siete huellas: `isConnected`, `sendRoom`, `packetSize`, `blackout`, `setMove`, `createTrainerMon` y `SECTION_OF_MAP`. Tres de las que fallan dejan de fallar con un comodín en el único número que cambia: `FACE`, el Pokémon de Surf y `loadTrainers`. Esas tres huellas aparecen una vez en **las cinco ROMs**, HG/SS incluido. `copyParty` con el tamaño de Sinnoh (`22b2`) aparece una vez en Platino y en Diamante.
6. **En los trozos de combate y en la mochila, no.** Diamante solo comparte con Platino `itemInput`, `ROOM`, `record` y `screen`. Para el reparto de experiencia, el tope de nivel, capturar y los combates entre jugadores, Diamante necesitaría huellas propias.
7. **El sonido a su ritmo (`soundPacing`, del sistema `nds`, ADR 0021) no reconoce ni Platino ni Diamante.** Sin él, el juego no se toca y el sonido no sigue la velocidad del juego. Las causas:
   - **Platino:** el programa de sonido es el mismo. Falla una sola comprobación, `AFTER_TONE`: el canal está en `r4`, no en `r5` (`e5d41001` en vez de `e5d51001`, `ldrb r1, [r4, #1]`).
   - **Diamante:** es otra versión del programa de sonido. No aparece ninguna de sus cinco piezas.

## Las ROMs

Las del [ticket de las ROMs](https://github.com/SamuelFriasNieto/ss-link/issues/181), con su SHA-1 allí, y como referencia las dos SoulSilver del usuario. No hay Perla. Según #179, Diamante y Perla son un solo programa, así que Diamante la representa.

| | Código | Revisión | Fin del ARM9 | Trozos |
| --- | --- | --- | --- | --- |
| SoulSilver España | `IPGS` | 0 | `0x02111F38` | 129 |
| SoulSilver Europa | `IPGE` | 10 | `0x02111EF8` | 129 |
| Platino España | `CPUS` | 0 | `0x021025F8` | 122 |
| Platino Europa (inglés) | `CPUE` | 10 | `0x021023F8` | 122 |
| Diamante España | `ADAS` | 5 | `0x021078C4` | 87 |

El ARM9 empieza siempre en `0x02000000`. Ningún trozo se carga por debajo de `0x02110000`, salvo el 3, que va en `0x01FF8xxx`, fuera de la memoria principal. Así que `CODE_PART` (`0x02000000` + `0x110000`) solo contiene el código fijo en los tres juegos.

Dónde se cargan los trozos que usa el motor:

| Trozo | SoulSilver | Platino ES | Platino EN | Diamante |
| --- | --- | --- | --- | --- |
| Mapa | 1 (`0x021E5940`) | 5 (`0x021D0F80`) | 5 (`0x021D0D80`) | 5 (`0x021D7680`), y el 6 (`0x02239800`) con Surf |
| Combate | 12 (`0x02237900`) | 16 (`0x0223B340`) | 16 (`0x0223B140`) | 11 (`0x0222D7E0`) |
| Mochila del combate | 8 (`0x0221BE60`) | 13 (`0x0221FE20`) | 13 (`0x0221FC20`) | 9 (`0x02212000`) |

## Método

`scan.ts`, en esta carpeta:

- saca las 77 huellas del propio código del motor (`packages/engines/pokemon-hgss/src`, sin los tests);
- para cada ROM, descomprime el ARM9 (`openArm9`) y todos los trozos (`openOverlay`);
- cuenta en cada uno cuántas veces aparece cada huella, como `CodeFinder.only` pero sin parar en la segunda;
- pasa además por el ARM9 las búsquedas de verdad del motor: `findBattleCode`, `findWildCode`, `findGameCode` y `findFollowerCode`.

`sound.ts` pasa `soundPacing` por cada ROM.

- **Uso:** `pnpm --filter @ss-link/tools exec tsx ../docs/research/huellas-sinnoh/scan.ts <rom>...`
- **Validación:** en las dos SoulSilver, cada huella aparece donde el motor la busca. Aparece una vez, o varias en las que el motor desempata por a quién llaman o qué puntero leen: `connectedCount`, `freeCommands`, `freeEncounter` y `callEncounter`. `COUNT` y `OFFSET` no se buscan sueltas: se llega a ellas por las llamadas de `GET_SPRITE`. Las cuatro búsquedas del motor encuentran todo.
- **¿Es la función buena?** En Platino EN se compararon con las de #176 y #178 las direcciones de las 38 huellas que esas investigaciones sitúan. 35 están en la misma dirección. Las otras tres caen dentro de la función citada, porque son puntos de en medio: `GATE`, `scan` y `count`. `roamers` sigue siendo el falso positivo de #178: es la misma función que en EE. UU., que pide el estuche de sellos.
- **Diamante no tiene esa comprobación:** su desensamblado no tiene nombres. Que una huella aparezca una vez dice que hay una función con esas instrucciones, no que haga lo mismo. #179 lo comparó función a función.

## Todas las huellas

Cada celda dice dónde aparece la huella: una vez, salvo que diga **cuántas**. «—» quiere decir que no aparece.

| Archivo | Huella | SS ES | SS EU | Pt ES | Pt EN | D ES |
| --- | --- | --- | --- | --- | --- | --- |
| `duo-battle/catch.ts` | `selection` | trozo 12 | trozo 12 | trozo 16 | trozo 16 | — |
| `duo-battle/catch.ts` | `itemInput` | trozo 12 | trozo 12 | trozo 16 | trozo 16 | trozo 11 |
| `duo-battle/catch.ts` | `getPokemon` | trozo 12 | trozo 12 | — | — | — |
| `duo-battle/catch.ts` | `ROOM` | trozo 8 | trozo 8 | trozo 13 | trozo 13 | trozo 9 |
| `duo-battle/functions.ts` | `sendData` | ARM9 | ARM9 | — | — | — |
| `duo-battle/functions.ts` | `sendHuge` | ARM9 | ARM9 | — | — | — |
| `duo-battle/functions.ts` | `sendDataServer` | ARM9 | ARM9 | — | — | — |
| `duo-battle/functions.ts` | `sendHugeServer` | ARM9 | ARM9 | — | — | — |
| `duo-battle/functions.ts` | `netId` | ARM9 | ARM9 | — | — | — |
| `duo-battle/functions.ts` | `connectedCount` | **2** en ARM9 | **2** en ARM9 | **2** en ARM9 | **2** en ARM9 | **2** en ARM9 |
| `duo-battle/functions.ts` | `isConnected` | ARM9 | ARM9 | ARM9 | ARM9 | — |
| `duo-battle/functions.ts` | `sendRoom` | ARM9 | ARM9 | ARM9 | ARM9 | — |
| `duo-battle/functions.ts` | `packetSize` | ARM9 | ARM9 | ARM9 | ARM9 | — |
| `duo-battle/functions.ts` | `hasBuffer` | ARM9 | ARM9 | ARM9 | ARM9 | ARM9 |
| `duo-battle/functions.ts` | `buffer` | ARM9 | ARM9 | ARM9 | ARM9 | ARM9 |
| `duo-battle/functions.ts` | `dispatch` | ARM9 | ARM9 | ARM9 | ARM9 | ARM9 |
| `duo-battle/functions.ts` | `freeCommands` | **2** en ARM9 | **2** en ARM9 | **2** en ARM9, trozo 23 | **2** en ARM9, trozo 23 | **2** en ARM9, trozo 18 |
| `duo-battle/functions.ts` | `syncInit` | ARM9 | ARM9 | — | — | — |
| `duo-battle/functions.ts` | `syncFree` | ARM9 | ARM9 | ARM9 | ARM9 | ARM9 |
| `duo-battle/functions.ts` | `syncUpdate` | ARM9 | ARM9 | — | — | — |
| `duo-battle/functions.ts` | `startTask` | ARM9 | ARM9 | ARM9 | ARM9 | ARM9 |
| `duo-battle/functions.ts` | `createHeap` | ARM9 | ARM9 | ARM9 | ARM9 | ARM9 |
| `duo-battle/functions.ts` | `destroyHeap` | ARM9 | ARM9 | ARM9 | ARM9 | ARM9 |
| `duo-battle/functions.ts` | `newSetup` | ARM9 | ARM9 | — | — | — |
| `duo-battle/functions.ts` | `fillLinkSetup` | ARM9 | ARM9 | ARM9 | ARM9 | ARM9 |
| `duo-battle/functions.ts` | `loadTrainers` | ARM9 | ARM9 | — | — | — |
| `duo-battle/functions.ts` | `allySide` | ARM9 | ARM9 | ARM9 | ARM9 | ARM9 |
| `duo-battle/functions.ts` | `transition` | ARM9 | ARM9 | — | — | — |
| `duo-battle/functions.ts` | `music` | ARM9 | ARM9 | — | — | — |
| `duo-battle/functions.ts` | `newEncounter` | ARM9 | ARM9 | ARM9 | ARM9 | ARM9 |
| `duo-battle/functions.ts` | `freeEncounter` | **2** en ARM9 | **2** en ARM9 | **2** en ARM9 | **2** en ARM9 | **2** en ARM9 |
| `duo-battle/functions.ts` | `encounterTask` | ARM9 | ARM9 | — | — | — |
| `duo-battle/functions.ts` | `callEncounter` | **2** en ARM9 | **2** en ARM9 | ARM9 | ARM9 | **2** en ARM9 |
| `duo-battle/functions.ts` | `battleTask` | ARM9 | ARM9 | ARM9 | ARM9 | ARM9 |
| `duo-battle/functions.ts` | `createFieldTask` | ARM9 | ARM9 | ARM9 | ARM9 | ARM9 |
| `duo-battle/functions.ts` | `jumpTask` | ARM9 | ARM9 | ARM9 | ARM9 | ARM9 |
| `duo-battle/functions.ts` | `blackout` | ARM9 | ARM9 | ARM9 | ARM9 | — |
| `duo-battle/functions.ts` | `getMon` | ARM9 | ARM9 | ARM9 | ARM9 | ARM9 |
| `duo-battle/functions.ts` | `setMon` | ARM9 | ARM9 | ARM9 | ARM9 | ARM9 |
| `duo-battle/functions.ts` | `tryLevelUp` | ARM9 | ARM9 | ARM9 | ARM9 | ARM9 |
| `duo-battle/functions.ts` | `calcStats` | ARM9 | ARM9 | ARM9 | ARM9 | ARM9 |
| `duo-battle/functions.ts` | `learnMove` | ARM9 | ARM9 | ARM9 | ARM9 | ARM9 |
| `duo-battle/functions.ts` | `setMove` | ARM9 | ARM9 | ARM9 | ARM9 | — |
| `duo-battle/functions.ts` | `copyParty` | ARM9 | ARM9 | — | — | — |
| `duo-battle/functions.ts` | `createTrainerMon` | ARM9 | ARM9 | ARM9 | ARM9 | — |
| `duo-battle/functions.ts` | `initMoves` | ARM9 | ARM9 | ARM9 | ARM9 | ARM9 |
| `duo-battle/functions.ts` | `levelExp` | ARM9 | ARM9 | ARM9 | ARM9 | ARM9 |
| `duo-battle/functions.ts` | `FRONTIER_CHECK` | trozo 12 | trozo 12 | — | — | — |
| `duo-battle/functions.ts` | `wildTask` | ARM9 | ARM9 | — | — | — |
| `duo-battle/functions.ts` | `walkEncounter` | ARM9 | ARM9 | — | — | — |
| `duo-battle/functions.ts` | `createMon` | ARM9 | ARM9 | ARM9 | ARM9 | ARM9 |
| `duo-battle/functions.ts` | `roamers` | ARM9 | ARM9 | ARM9 | ARM9 | ARM9 |
| `duo-battle/player-screens.ts` | `a` | trozo 12 | trozo 12 | trozo 16 | trozo 16 | — |
| `duo-battle/player-screens.ts` | `b` | trozo 12 | trozo 12 | trozo 16 | trozo 16 | — |
| `duo-battle/player-screens.ts` | `c` | trozo 12 | trozo 12 | trozo 16 | trozo 16 | — |
| `duo-battle/player-screens.ts` | `record` | trozo 12 | trozo 12 | trozo 16 | trozo 16 | trozo 11 |
| `duo-battle/player-screens.ts` | `screen` | trozo 12 | trozo 12 | trozo 16 | trozo 16 | trozo 11 |
| `exp-share/cap.ts` | `GATE` | trozo 12 | trozo 12 | trozo 16 | trozo 16 | — |
| `exp-share/cap.ts` | `SUM` | trozo 12 | trozo 12 | trozo 16 | trozo 16 | — |
| `exp-share/code.ts` | `scan` | trozo 12 | trozo 12 | trozo 16 | trozo 16 | — |
| `exp-share/code.ts` | `total` | trozo 12 | trozo 12 | trozo 16 | trozo 16 | — |
| `exp-share/code.ts` | `count` | trozo 12 | trozo 12 | trozo 16 | trozo 16 | — |
| `overworld/follower-code.ts` | `GET_SPRITE` | ARM9 | ARM9 | — | — | — |
| `overworld/follower-code.ts` | `OFFSET` | **7** en ARM9, **2** en trozo 18 | **7** en ARM9, **2** en trozo 18 | **4** en ARM9 | **4** en ARM9 | **4** en ARM9 |
| `overworld/follower-code.ts` | `COUNT` | **2** en ARM9 | **2** en ARM9 | — | — | — |
| `overworld/follower-code.ts` | `SET_PARAMS` | ARM9 | ARM9 | — | — | — |
| `overworld/follower-code.ts` | `REDRAW` | ARM9 | ARM9 | ARM9 | ARM9 | ARM9 |
| `overworld/follower-look.ts` | `253 #1` | trozo 1 | trozo 1 | — | — | — |
| `overworld/follower-look.ts` | `253 #2` | trozo 1 | trozo 1 | — | — | — |
| `overworld/follower-look.ts` | `253 #3` | trozo 1 | trozo 1 | — | — | — |
| `overworld/game-code.ts` | `CREATE` | ARM9 | ARM9 | — | — | — |
| `overworld/game-code.ts` | `REMOVE` | ARM9 | ARM9 | ARM9 | ARM9 | ARM9 |
| `overworld/game-code.ts` | `FIELD` | ARM9 | ARM9 | ARM9 | ARM9 | ARM9 |
| `overworld/interaction.ts` | `FACE` | ARM9 | ARM9 | — | — | — |
| `overworld/interaction.ts` | `START` | ARM9 | ARM9 | ARM9 | ARM9 | ARM9 |
| `overworld/surf-mount.ts` | `PRINT` | trozo 1 | trozo 1 | — | — | — |
| `text/places.ts` | `SECTION_OF_MAP` | ARM9 | ARM9 | ARM9 | ARM9 | — |

## Variantes: con el número de Platino, y con un comodín

Para las huellas que no aparecen en Platino, las investigaciones decían qué número cambia. «pt» es la huella con el número de Platino; «….» la misma con un comodín en ese número.

| Huella | Cambio | Variante | SS ES | SS EU | Pt ES | Pt EN | D ES |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `FACE` (`interaction.ts`) | `6c28` → `6be8` (el avatar en `+0x3C`) | pt | — | — | ARM9 | ARM9 | — |
| | | **….** | ARM9 | ARM9 | ARM9 | ARM9 | ARM9 |
| Pokémon de Surf (`surf-mount.ts`) | `2104` → `210f` | pt | — | — | trozo 5 | trozo 5 | — |
| | | **….** | trozo 1 | trozo 1 | trozo 5 | trozo 5 | trozo 6 |
| `loadTrainers` | `211b` → `211a` | pt | — | — | ARM9 | ARM9 | ARM9 |
| | | **….** | ARM9 | ARM9 | ARM9 | ARM9 | ARM9 |
| `copyParty` | `22b6` → `22b2` (copia `0x590`) | pt | — | — | ARM9 | ARM9 | ARM9 |
| | | …. | **4** | **4** | **4** | **4** | **4** |
| `getPokemon` (`catch.ts`) | `2821` → `2820` | pt y …. | — | — | — | — | — |
| `newSetup` | `2175`/`2275` → `2172`/`2272` | pt y …. | — | — | — | — | — |
| `sendData`, `sendHuge` | `2800 d102` → `2800 d106` | pt y …. | — | — | — | — | — |

- **`FACE`, Surf y `loadTrainers`** valen con comodín en las cinco ROMs. En Diamante, Surf está en el trozo 6, no en el 5 del mapa.
- **`copyParty`** con comodín es demasiado corta y aparece cuatro veces en todas. La de Sinnoh vale para Platino y para Diamante.
- **`getPokemon`, `newSetup` y `sendData`** cambian en más de un número. Con el que señalaban las investigaciones, no aparecen.

## Lo que esto deja confirmado de las investigaciones

- **#176:** valen en Platino `FIELD`, `REMOVE`, `REDRAW`, `START` y `SECTION_OF_MAP`. Fallan `CREATE`, `FACE`, Surf y las del Pokémon que sigue. `FACE` y Surf, con el cambio que se proponía, aparecen una vez. Antes solo se había visto en EE. UU. revisión 0; ahora también en español e inglés europeo.
- **#178:** todo lo de la tabla de `functions.ts`, con las mismas funciones. El trozo 16 del combate y el 13 de la mochila tienen todas las huellas del reparto, del tope y de las pantallas, y dos de las tres de capturar. No hay `FRONTIER_CHECK`. «Otros idiomas: sin confirmar» queda confirmado: el inglés europeo tiene las direcciones de EE. UU., y el español da lo mismo en otras direcciones.
- **#179:** las 34 que se vieron en Diamante aparecen en la ROM española, y además `record`. Las «encontradas» aparecen una sola vez en todo el código, o varias en las que el motor ya desempata. `transition` no aparece en ningún juego de Sinnoh. `record` aparece en los dos. `FRONTIER_CHECK` no aparece en ninguno. Las del trozo de combate de Diamante faltan casi todas.

## Sin confirmar (aquí no se ejecuta el juego)

- Que las funciones de Diamante con huella hagan lo mismo que en HG/SS.
- Perla.
- Lo que solo se ve con el juego en marcha: la memoria libre, dónde está la tabla de salvajes cargada, los punteros a la partida y al mapa, y cómo se comportan la conexión y los combates.
