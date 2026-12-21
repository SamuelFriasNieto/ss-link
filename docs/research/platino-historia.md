# Platino: qué cambia respecto a HG/SS en la historia compartida

Investigación del issue #177 (mapa #175). Solo hechos: qué hay en Platino para `STORY` y para la Liga en pareja. No propone diseño.

## Fuentes y cómo leer las citas

| Fuente | Commit leído | Para qué |
| --- | --- | --- |
| [pret/pokeplatinum](https://github.com/pret/pokeplatinum/tree/27d419a6588771fdef357c8129840139e7d052ab) | `27d419a` | guiones, banderas, entrenadores, partida |
| [pret/pokeheartgold](https://github.com/pret/pokeheartgold/tree/da82c9d3c31ead534cc587721d8ab383fc608006) | `da82c9d` | la comparación |
| [kwsch/PKHeX](https://github.com/kwsch/PKHeX/tree/64cacb530903be80f5048c866e042cd58bc814ba) | `64cacb5` | contraste de la forma de la partida |
| ss-link, `origin/main` | `d6add8a` | lo que hace hoy el motor HG/SS |

- «`mapa` → `Guion`» es `res/field/maps/<mapa>/scripts.s` de pokeplatinum. Las escenas que saltan al entrar en un mapa están en su `init.s`; las que saltan al pisar una casilla, en su `events.json`. Las demás rutas también son de pokeplatinum, salvo que se diga otra cosa.
- Los números de banderas, variables, entrenadores, objetos y mapas salen de contar en orden `generated/vars_flags.txt`, `trainers.txt`, `items.txt` y `map_headers.txt`.
- Los nombres de personajes y sitios son los de pret. Los nombres en español de los personajes van entre paréntesis y son **de memoria**, sin fuente primaria.
- La descompilación reproduce solo la ROM de **EE. UU.** (revisiones 0 y 1, `README.md`). Que los números valgan en las demás versiones está **sin confirmar**.
- No se ha tenido ninguna ROM de Platino: nada de este informe se ha visto en el juego.

## Lo que decide cosas

1. **La forma de la partida es la misma, con otras posiciones.** Mismos tipos de datos, misma base de banderas de entrenador (`0x550`) y mismo CRC. Cambian los desplazamientos, la cabecera del bloque en memoria, el número de variables y el pie del cartucho.
2. **El pie del cartucho lleva dos contadores, no uno.** Un guardado normal puede escribir solo la parte general y no subir el contador que HG/SS usa para elegir la mitad buena. Con el criterio de HG/SS, las dos mitades pueden empatar.
3. **Los líderes tampoco se marcan como vencidos:** la señal es la medalla, como en HG/SS.
4. **Seis de los ocho líderes mueven escenas** escribiendo **un valor fijo** en una variable, de su ciudad o de otra. Solo Gardenia y Candice no escriben ninguna.
5. **Dos jefes dados antes de tiempo quitan algo que no se recupera:** Jupiter en Eterna (se pierde la MO01, Corte) y Wake (se corta la cadena que da la Poción Secreta).
6. **Tres combates dan algo que hace falta para seguir:** Cyrus en Celestic (MO03, Surf), el recluta de Valor Lakefront (Poción Secreta) y los de Floaroma Meadow (la llave de Valley Windworks).
7. **Hay acompañantes que caminan contigo, y en HG/SS no.** Son cinco con equipo. Con ellos, **los salvajes de hierba y cueva salen de dos en dos**, se lucha 2 contra 2 y el equipo se cura tras cada combate que no se pierde.
8. **La Liga tiene las mismas piezas** (marcas por intento que se borran al entrar, número normal y de revancha). Pero la revancha la decide **una bandera de la historia** (haber detenido a Charon), no las medallas.

## La forma del bloque de la partida

### En la memoria

`SaveData` (`include/savedata.h`) empieza con cuatro `BOOL` y un `u32`: los datos empiezan en **`+0x14`**. En HG/SS (`include/save.h` de pokeheartgold) son tres `BOOL` y un `u32`: `+0x10`.

Cada parte va detrás de la anterior con un relleno (`SaveTableEntry_BodySize`, `src/savedata.c`): 8 bytes en las partes de esta tabla. En HG/SS son 4.

| Parte | Platino, en la partida | Platino, en la memoria | HG/SS, en la partida | HG/SS, en la memoria |
| --- | --- | --- | --- | --- |
| Perfil (nombre, ID, medallas) | `0x68` | `0x7C` | `0x64` | `0x74` |
| Equipo: capacidad y cuántos | `0x98` | `0xAC` | `0x90` | `0xA0` |
| Equipo: primer Pokémon | `0xA0` | `0xB4` | `0x98` | `0xA8` |
| Mochila: objetos corrientes | `0x630`, 165 huecos | `0x644` | `0x644`, 165 huecos | `0x654` |
| Mochila: objetos clave | `0x8C4`, 50 huecos | `0x8D8` | `0x8D8`, 50 huecos | `0x8E8` |
| Mochila: MT y MO | `0x98C`, **100 huecos** | `0x9A0` | `0x9A0`, 101 huecos | `0x9B0` |
| Variables | `0xDAC`, **288** | `0xDC0` | `0xDE4`, 368 | `0xDF4` |
| Banderas | `0xFEC`, 2912 | `0x1000` | `0x10C4`, 2912 | `0x10D4` |
| Posición (mapa, entrada, x, z) | `0x1280` | `0x1294` | `0x1234` | `0x1244` |

De dónde sale:

- El orden de las partes es `gSaveTable` (`src/savedata/save_table.c`). Los tamaños son los de sus estructuras, en `include/`: `SystemData`, `PlayerSave`, `TrainerInfo`, `Party`, `Bag`, `VarsFlags` y `Location`.
- La columna «en la partida» de Platino se calculó sumando esos tamaños **y coincide con PKHeX**: `SAV4Pt.cs` (`Trainer1`, `Party`, `EventWork`, `EventFlag`, `M`) y `PlayerBag4Pt.cs` (los bolsillos).
- Las de HG/SS son las que usa hoy ss-link (`story.ts`, `SAVE_LAYOUT`), y coinciden con `SAV4HGSS.cs`.
- La columna «en la memoria» de Platino es la de la partida más `0x14`: **sin confirmar** con una ROM.

### El perfil

`TrainerInfo` (`include/trainer_info.h`) mide 32 bytes, como en HG/SS, y casi todo está en el mismo sitio: nombre en `+0` (8 letras con el final), ID en `+16`, medallas en `+26` y versión en `+28`.

- **Un solo byte de medallas.** En `+31`, donde HG/SS guarda las de Kanto, no hay ningún campo.
- **La versión es 12** (`VERSION_PLATINUM`, `include/constants/versions.h`). HG/SS usa 7 y 8.
- **El bit de cada medalla no sigue el orden de la historia** (`generated/badges.txt`): Coal 0, Forest 1, Cobble 2, Fen 3, **Relic 4**, Mine 5, Icicle 6, Beacon 7. Fantina es el tercer gimnasio y su medalla es el bit 4.

### La mochila

Los bolsillos van en el mismo orden que en HG/SS. Así los llena el juego (`Bag_TryAddItem`, `src/bag.c`):

- Las MT se suman hasta 99 y su bolsillo se ordena por número. Las bayas también se ordenan.
- Los demás objetos ocupan el primer hueco, sin ordenar.
- Las MT y MO son los objetos 328 a 427, igual que en HG/SS. Los números siguientes llegan al 467 (`ITEM_SECRET_KEY`); en HG/SS, al 536.

### Banderas y variables

- Las variables empiezan en `0x4000` y las banderas de entrenador en `0x550` (1360), como en HG/SS. Las variables acaban en `0x411F`.
- `FLAG_GAME_COMPLETED` es la 2404, el mismo número que en HG/SS. La pone `ClearGame` (`src/clear_game.c`) en el Salón de la Fama, antes de guardar.
- **Los números de banderas y variables de historia no coinciden** con los de HG/SS.
- **Quitar a un personaje con `RemoveObject` pone su bandera de «escondido»** (`MapObject_SetFlagAndDeleteObject`, `src/map_object.c`). Muchas escenas cambian así banderas que no se leen en su guion: están en `hidden_flag`, en `events.json`.
- Nadie comprueba una suma de control propia del perfil, el equipo, la mochila o las variables. `SaveData_Checksum` solo se llama para la televisión, el Regalo Misterioso, las clasificaciones, el historial wifi, los concursos en línea y las palabras del chat.

### El último guardado del cartucho

Son dos mitades, en `0` y en `0x40000`, como en HG/SS (`SaveData_SaveOffset`, `src/savedata.c`). La parte general ocupa **`0xCF2C`** bytes con su pie (HG/SS, `0xF628`). Las cajas van a continuación, con otro pie.

| Pie | Platino (`SaveBlockFooter`, `0x14` bytes) | HG/SS (`SaveChunkFooter`, `0x10` bytes) |
| --- | --- | --- |
| Contador general | `+0x00` | `+0x00` |
| Contador de la parte | **`+0x04`** | no hay |
| Tamaño | `+0x08` | `+0x04` |
| Marca (`0x20060623`) | `+0x0C` | `+0x08` |
| Número de parte | `+0x10` (u8) | `+0x0C` (u16) |
| CRC-16 | `+0x12` | `+0x0E` |

- El CRC es el mismo (PKHeX usa `CRC16_CCITT` para los dos) y cubre la parte sin su pie.
- **Un guardado puede escribir solo la parte general.** `SaveDataState_Init` sube siempre el contador de la parte. El general solo lo sube cuando hace falta un guardado completo (`fullSaveRequired`). Así, tras un guardado completo, el siguiente puede dejar **el mismo contador general en las dos mitades**.
- **El juego elige así:** compara primero el contador general y, si empatan, el de la parte (`SaveCheckInfo_CompareSectors`). Además comprueba que el general sea el mismo en la parte general y en las cajas; si no, usa la otra mitad (`SaveData_LoadCheck`).
- `cartridge.ts` de ss-link elige hoy solo por el contador general, que en HG/SS sube en cada guardado (`Save_WriteManInit`, `src/save.c` de pokeheartgold).

## Los candidatos a jefe, en el orden de la historia

Para todas las filas:

- **Ningún guion de estas tablas marca con su bandera de entrenador al jefe vencido.** Los guiones de los líderes marcan a los entrenadores de su gimnasio, no al líder. En qué se nota está en la columna «Señal».
- Cuando un combate tiene tres números, son para Piplup, Turtwig y Chimchar como inicial del jugador, en ese orden.
- «PO» es ponerla y «QU» quitarla. `V` es una variable y `B`, una bandera. Se omiten las banderas de música y de diario.
- «Antes de tiempo» es darlo a una partida que aún no ha llegado a ese combate. Sale de leer los guiones: el efecto en el juego está **sin confirmar**.
- Las escenas que esperan a una variable saltan cuando **vale justo** ese número, no a partir de él.

### Hasta la tercera medalla

| Quién y dónde | Entrenador | Señal de vencido | Qué da o cambia | Qué escena depende de él | Riesgo antes de tiempo |
| --- | --- | --- | --- | --- | --- |
| Rival, Route 201 (`route_201` → `Route201_HandleRivalBattleEnd`) | 850, 851, 852 | `V16518` ≥ 2 | Lleva a casa. **La historia sigue igual si se pierde** | El paseo con el rival hasta Lake Verity (`V16518` = 2) | Se saltaría la elección del inicial, que mueve la misma variable |
| Rival, Route 203 (`route_203` → `Route203_RemoveRival`) | 247, 248, 249 | `V16520` ≥ 1 | PO `B379` | Ninguna | No se ha encontrado: nadie más lee esa variable |
| **Roark** (Roco), Oreburgh (`oreburgh_city_gym` → `OreburghGym_Roark`) | 246 | medalla 0 | MT76 (403, `B117`). PO entrenadores 244 y 245, `B575`, `B408`. QU `B378`, `B413`, `B412`. `V16624`=1, `V16502`=1, `V16505`=2, `V16503`=3 | Los reclutas de Jubilife (`V16503`=3), el rival a la salida de Oreburgh (`V16505`=2), Looker y el Pal Pad (`V16502`=1), la entrada al GTS (`V16624`) | **`V16503` lleva también lo anterior de Jubilife:** la llegada (0, da el VS Recorder), Looker cortando la Route 203 (1) y el Pokétch, que la pone a 2. Con el 3 puesto antes, la llegada no salta. Si el Pokétch la baja a 2 después, los reclutas de Jubilife no saltan nunca |
| Dos reclutas con el compañero, Jubilife (`jubilife_city` → `JubilifeCity_TeamGalacticBattle`) | 414 y 415, a dúo | `V16503` ≥ 4 | PO `B412`, `B378`, `B413`. QU `B408`. `V16502`=2, `V16505`=3. Estuche de moda (435, `B242`), accesorios y fondos | Ninguna de historia | Los objetos vienen en la misma escena: sin ella, faltan |
| Dos reclutas, Floaroma Meadow (`floaroma_meadow` → `FloaromaMeadow_DefeatedGrunts`) | 296 y 297, uno tras otro | `V16617` ≥ 1 | **Llave de Valley Windworks** (438, `B159`) y 10 Honey (94). PO `B160`, `B415`, `B416` | La puerta de Valley Windworks (`ValleyWindworksOutside_Door` mira `B159`) | Sin `B159`, la puerta no se abre |
| Recluta, Valley Windworks (`valley_windworks_outside` → `ValleyWindworksOutside_GruntM`) | 843 | `B398` | Se encierra dentro | Ninguna | Ninguno visto en los guiones |
| **Mars** (Venus), Valley Windworks (`valley_windworks_building` → `ValleyWindworksBuilding_Mars`) | 295 | `V16521` ≥ 2 | PO `B421`, `B418` (los que cortan la Route 205), `B504`. QU `B383`, `B505`, `B506`. `V16521`=2, `V16670`=1, `V16591`=2 | Looker fuera del edificio (`V16670`=1). Al volver a cargar el exterior, `V16591` pasa a 3 | La niña de la Route 205 ya no salta (pide `V16521`=0), y su escena es la única que quita a los reclutas de Floaroma Town (`B417`) |
| **Gardenia**, Eterna (`eterna_city_gym` → `EternaGym_Gardenia`) | 315 | medalla 1 | MT86 (413, `B116`). PO entrenadores 259, 260, 324, 348. QU `B508` | Gardenia aparece en Eterna Forest | No se ha encontrado: **no escribe variables** |
| **Jupiter** (Ceres), edificio de Eterna (`team_galactic_eterna_building_4f` → `…_HandleTeamGalacticLeftEternaBuilding`) | 406 | `B129` | PO `B129`, `B509`, `B443`, `B450`, `B511`. QU `B402` y `B512` (la tienda de bicis), `B510`. `V16506`=3 | Cynthia y el Huevo (`V16506`=3), la tienda de bicis | **`V16506` lleva también la escena en la que Cynthia da la MO01, Corte (1 → 2). Con el 3 puesto antes no salta, y ningún otro guion da la MO01** |
| **Fantina**, Hearthome (`hearthome_city_gym_leader_room` → `HearthomeGym_FantinaMain`) | 318 | medalla 4 | MT65 (392, `B125`). PO entrenadores 266, 280, 284, 325, 330, 340, 343, 357, y `B518` (abre el paso a la Route 209). QU `B519`. `V16507`=1 | El rival en la salida a la Route 209 (`V16507`=1) | Escribe `V16507`=1 **sin mirar cuánto valía**: si el rival de la fila siguiente ya estaba vencido, vuelve a salir |
| Rival, salida a la Route 209 (`route_209_gate_to_hearthome_city` → `…_PostRivalBattle`) | 470, 471, 472 | `V16507` ≥ 2 | PO `B519` | Ninguna | Lo deshace Fantina (fila anterior) |

### De la cuarta a la sexta medalla

| Quién y dónde | Entrenador | Señal de vencido | Qué da o cambia | Qué escena depende de él | Riesgo antes de tiempo |
| --- | --- | --- | --- | --- | --- |
| **Maylene** (Brega), Veilstone (`veilstone_city_gym` → `VeilstoneGym_Maylene`) | 317 | medalla 2 | MT60 (387, `B157`). PO entrenadores 309 a 312, `B419`. QU `B424`. `V16509`=1, `V16666`=1 | El compañero que pide ayuda, al entrar en Veilstone (`V16666`=1) | La escena mueve al compañero como si el jugador saliera del gimnasio |
| Dos reclutas con el compañero, almacén de Veilstone (`veilstone_city` → `VeilstoneCity_WarehouseScene`) | 848 y 849, a dúo | `V16671` ≥ 1 | PO `B447`, `B424`, `B425`, `B650`. Entra al almacén: allí **`V16508`=1** y `V16671`=2 | El rival de Pastoria (`V16508`=1). La MO02, Vuelo, se recoge a mano dentro | **Escribe `V16508`=1 sin mirar cuánto valía** (`veilstone_city_galactic_warehouse` → `…_OnFrame_EnterWithLooker`): deshace lo que hubieran puesto las tres filas siguientes |
| Rival, Pastoria (`pastoria_city` → `PastoriaCity_RivalPostBattle`) | 473, 474, 475 | `V16508` ≥ 2 | PO `B425` | Ninguna. Sale en la casilla de delante del gimnasio | Lo deshace el almacén de Veilstone |
| **Wake** (Mananti), Pastoria (`pastoria_city_gym` → `PastoriaGym_Wake`) | 316 | medalla 3 | MT55 (382, `B156`). PO entrenadores 293, 339, 401, 483, 497, 498, `B524`, `B342`. `V16508`=3 | El rival y Wake a la salida (3 → 4) → la bomba (4 → 5) → el recluta que huye por la Route 213 | **Si el almacén de Veilstone se hace después, baja `V16508` a 1, y nada la vuelve a poner en 3.** La bomba no salta, el recluta no huye y no se llega a la Poción Secreta |
| Recluta, Valor Lakefront (`valor_lakefront` → `ValorLakefront_GruntMNorth` y `ValorLakefront_Cynthia`) | 847 | `V16508` = 6 (`B539` no basta: empieza puesta) | PO `B539`, `B529`, `B425`. QU `B342`, `B527`. Cynthia da la **Poción Secreta** (464). `V16508`=6 | Los Psyduck que cortan la Route 210 (`route_210_south` → `Route210South_Psyduck`, pide el objeto 464). Al usarla, Cynthia da el Amuleto Viejo (439) | Es **el único guion** que da la Poción Secreta |
| Recluta, Celestic Town (`celestic_town` → `CelesticTown_GruntMBattle`) | 416 | `B166` | Quita el Amuleto Viejo. PO `B431`, `B166` | La anciana habla de las ruinas | Dejaría el Amuleto Viejo en la mochila |
| **Cyrus** (Helio), ruinas de Celestic (`celestic_town_cave` → `CelesticTownCave_DefeatedCyrus`) | 913 | `V16500` ≥ 1 | **MO03, Surf** (422). PO `B667`, `B428`. QU `B445`, `B451`. `V16500`=1 | Cynthia al salir (1 → 2), que abre la Route 218 hacia Canalave (PO `B665`) | Es el único guion que da la MO03: con la variable sola, falta Surf |
| Rival, puente de Canalave (`canalave_city` → `CanalaveCity_PostRivalBattle`) | 476, 477, 478 | `V16504` ≥ 1 | PO `B434`. `V16504`=1 | Ninguna | No se ha encontrado |
| **Byron** (Acerón), Canalave (`canalave_city_gym` → `CanalaveGym_Byron`) | 250 | medalla 5 | MT91 (418, `B146`). PO entrenadores 232, 256, 257, 279, 283, 314, 367, `B408`. QU `B434`, `B716`, `B440`, `B438`, `B439`. `V16504`=2 | El rival a la salida (2 → 3) → la biblioteca y la explosión (→ 4, PO `B168`) → los lagos (→ 5) | Se salta el rival del puente, que pide `V16504`=0 |

### De los lagos a la octava medalla

| Quién y dónde | Entrenador | Señal de vencido | Qué da o cambia | Qué escena depende de él | Riesgo antes de tiempo |
| --- | --- | --- | --- | --- | --- |
| **Saturn** (Saturno), Valor Cavern (`valor_cavern` → `ValorCavern_Saturn`) | 408 | `B318` | PO `B318`, `B444` | La entrada de Lake Verity cambia de mapa y aparece el Team Galactic (`verity_lakefront` → `VerityLakefront_OnTransition`) | Abre ese Lake Verity a quien aún no ha visto la explosión |
| **Mars**, Lake Verity (`lake_verity` → `LakeVerity_Mars`) | 405 | `B186` | PO `B448`, `B186`, `B666` (los reclutas de Mt. Coronet norte). QU `B442`. `V16595`=1 | Jupiter y el rival en Lake Acuity (`V16595`=1): es una **escena sin combate** | Cambia la entrada de Lake Acuity (`acuity_lakefront` mira `B186`) |
| **Candice** (Inverna), Snowpoint (`snowpoint_city_gym` → `SnowpointGym_Candice`) | 319 | medalla 6 | MT72 (399, `B158`). PO entrenadores 268 a 271, 827, 828, y **`B447`** | Maylene vuelve a su gimnasio al pasar por Acuity Lakefront, que mira la medalla | **`B447` esconde a los dos reclutas del almacén de Veilstone.** Si ese combate no se ha hecho, su escena mueve a dos personajes que no están |
| **Cyrus**, cuartel de Veilstone (`galactic_hq_4f` → `GalacticHQ4F_Cyrus`) | 403 | `V16598` ≥ 1 | **Master Ball** (1), solo si cabe. PO `B446` | Ninguna: nadie más lee esa variable | No se ha encontrado |
| **Saturn**, sala de control (`galactic_hq_control_room` → `GalacticHQControlRoom_Saturn`) | 409 | `B173` | PO `B173`. `V16653`=1. **Pulsar el botón es otro paso** (`…_FreePokemon`): PO `B2429`, `B565`, `B567`; QU `B661`, `B386`; `V16553`=1 | Looker en Mt. Coronet (`V16553`=1). `B565` quita la pintura de `mt_coronet_2f` | `B173` sin pulsar el botón no abre Mt. Coronet |
| Dos reclutas, Spear Pillar (`spear_pillar` → `SpearPillar_BattleGrunts`) | 521 y 527, los dos contra ti | `V16536` ≥ 1 | Solo la variable | Mars y Jupiter (`V16536`=1) | Ninguno visto en los guiones |
| **Mars y Jupiter** con el rival, Spear Pillar (`spear_pillar` → `SpearPillar_CoordEvent_MarsJupiter`) | 528 y 407, a dúo | `V16536` ≥ 3 | Cura al equipo. PO `B453`, `B456` a `B458`, `B306`, `B2433`. QU `B455`. `V16579`=1 | El Mundo Distorsión | **No hay punto intermedio:** el mismo guion sigue con la escena de Cyrus y acaba en otro mapa |
| **Cyrus**, Mundo Distorsión B7F (`distortion_world_b7f` → `DistortionWorldB7F_Cyrus`) | 404 | `V16469` ≥ 10 | Cura al equipo. `V16469`=10 | Giratina | La misma variable es todo el avance por el Mundo Distorsión, con sus puzles |
| Giratina, nivel 47 (`distortion_world_giratina_room` → `…_Giratina`) | no es entrenador | `V16554` ≥ 1 | Sigue la historia aunque huyas o la captures. `V16554`=1 y lleva a Sendoff Spring | Allí, `V16554`=2 y `V16550`=2 → el laboratorio de Rowan → se abre el camino a Sunyshore (`V16658`=1) | Es un salvaje, no un entrenador |
| **Volkner** (Lectro), Sunyshore (`sunyshore_city_gym_room_3` → `SunyshoreGymRoom3_Volkner`) | 320 | medalla 7 | MT57 (384, `B182`). PO entrenadores 281, 285, 301 a 303, 331, 341, 344. `V16510`=2 | El rival y Jasmine (`V16510`=2 → 3) | Se salta la llegada a Sunyshore con Flint, que pide `V16510`=0. La MO07 no se pierde: Jasmine la da mirando la medalla (`sunyshore_city` → `SunyshoreCity_Jasmine`) |

### La Liga y después

| Quién y dónde | Entrenador | Señal de vencido | Qué da o cambia | Riesgo antes de tiempo |
| --- | --- | --- | --- | --- |
| Rival, entrada de la Liga (`pokemon_league_north_pokecenter_1f` → `…_RemoveRival`) | 479, 480, 481 | `V16623` ≥ 1 | PO `B541` | No se ha encontrado: la variable solo la leen esa casilla y una estatua |
| **Aaron, Bertha, Flint, Lucian** (Alecrán, Gaia, Fausto, Delos) | 261, 262, 263, 264. Revancha: 866, 867, 868, 869 | `B176`, `B177`, `B178`, `B179`, **solo de este intento** | Abren la puerta siguiente | El juego borra las marcas al entrar en `pokemon_league_north_pokecenter_1f` |
| **Cynthia** (Cintia) (`pokemon_league_champion_room` → `…_OnFrame_EnterRoom`) | 267. Revancha: 870 | `B180`. La Liga ganada es `B2404` | Lleva al Salón de la Fama | Ver «La Liga en pareja» |
| Volkner y Flint con el rival, Fight Area (`fight_area` → `FightArea_PostBattleVolknerFlint`) | 921 y 922, a dúo | `V16513` ≥ 2 | Quita a quien corta el paso, solo con la Pokédex Nacional | El laboratorio de Rowan mira la misma variable |
| Mars y Jupiter, Stark Mountain (`stark_mountain_room_1` → `StarkMountainOutside_OnFrame_TeamGalactic`) | 926 y 927, una tras otra | `V16557` ≥ 1 | PO `B559` | Después van Buck (acompañante) y detener a Charon (`B214`), que **cambia los equipos de la Liga** |
| Rival, Survival Area (`survival_area` → `SurvivalArea_RivalBattle`) | 837 a 839. Con más Ligas ganadas, 871 a 873 | `B2738`, diaria | Nada | Es una revancha de fin de semana |
| Los ocho líderes y los cinco acompañantes, `battleground` | líderes, 853 a 860; acompañantes, 861 a 865 | Banderas que se borran cada día | Nada | Son revanchas diarias |

## La Liga en pareja

Lo que usa hoy `league.ts` en HG/SS y su equivalente:

| | Platino | HG/SS |
| --- | --- | --- |
| Miembros | 261 a 264, y Cynthia, 267 | 245, 247, 418, 246, y Lance, 244 |
| Revancha | 866 a 870, en el mismo orden | 702 a 705 y 701 |
| Marcas del intento | `B176` a `B179`. **Cynthia también tiene, la `B180`**, y no se ha encontrado quién la borre ni quién la lea | `0xE4` a `0xE7`. Lance no tiene |
| Quién las borra | `PokemonLeagueNorthPokecenter1F_OnTransition` | el guion de la entrada |
| Liga ganada | `B2404` | `B2404` |
| Mapas | 175, la entrada con su Centro; 176 a 185, las salas **y un ascensor delante de cada una**; 186 y 187, el pasillo y el Salón de la Fama. Las otras plantas del Centro son el 495 y el 496 | 300, la entrada; 301 a 305, las salas |

- **Qué decide la revancha:** cada sala mira `B214` (`FLAG_ARRESTED_CHARON_STARK_MOUNTAIN`), que pone `stark_mountain_room_3` → `StarkMountainRoom3_OnFrame_Charon`. Haber ganado la Liga no basta: una partida puede tenerla ganada y seguir con los equipos normales.
- Cada miembro llama a `StartTrainerBattle` con un solo entrenador, como en HG/SS. Con Cynthia el combate empieza solo al entrar en la sala; con los otros cuatro, al hablarles.
- El guardia de la entrada repasa las medallas en su texto, pero **su guion no las comprueba** (`PokemonLeagueNorthPokecenter1F_DoorGuard`).

## Los entrenadores corrientes

- **Hay 401 entrenadores distintos puestos en mapas en uso.** Son los personajes de `events.json` con un campo `trainer`. No cuentan los dos que solo están en los gimnasios heredados de Diamante y Perla (266 y 330).
- Al vencerlos, `res/field/scripts/battles.s` les pone su bandera: 1360 + su número.
- **No hay un caso como los reclutas 222 y 404 de HG/SS:** ningún guion de mapa mira la bandera de uno de esos 401. La leen el guion común de combate, el VS Seeker (`src/overlay005/vs_seeker.c`) y quien busca si alguien te ha visto (`src/trainer_encounter.c`, también para el gimnasio de Hearthome).

Sus números, por tramos:

> 1–4, 10–49, 53, 55–57, 65–76, 78–85, 88–96, 99, 102–108, 110–111, 113–114, 119–121, 127–130, 132–148, 153–154, 159–164, 166–168, 170–175, 180, 183–196, 201–206, 224–237, 240, 244–245, 256–258, 265, 268–290, 292–294, 298–314, 322–323, 325–329, 331–333, 335, 337–341, 343–344, 346, 355–362, 366–367, 372–373, 377–383, 386, 388–390, 392–401, 410, 412, 417–423, 425–428, 430, 442–447, 450–459, 482–483, 486, 488–492, 494, 496–500, 503–510, 512–520, 522–526, 529–534, 553–604, 606, 827–832, 844–846

### Los que no son corrientes

| Quiénes | Números | Por qué |
| --- | --- | --- |
| Equipos de revancha del VS Seeker | casi todos entre 627 y 777 (los que acaban en `_REMATCH`) | El juego usa su bandera para saber qué equipo toca (`VsSeeker_GetCurrentLevelForRematchData`). Son como los del teléfono de HG/SS |
| Las parejas del Restaurante | 535 a 552 | `restaurant` borra sus banderas y las vuelve a leer para saber si ya has luchado |
| Rich Boy Liam y Lady Celeste, Pokémon Mansion | 892 y 893 | Igual: «vuelve mañana» (`pokemon_mansion`) |
| Las cinco criadas de la Mansión | 897 a 901 | Su guion no pone banderas de entrenador |
| Los tres entrenadores del gimnasio de Eterna | 324, 259, 260 | **Su bandera no la mira nadie.** Cuentan con `V16558` (`eterna_city_gym`). Gardenia les pone la bandera, pero no la variable |
| Los dos alumnos de la escuela de Jubilife | 342 y 345 | Se rigen por otras banderas (`trainers_school`) |
| Los visitantes diarios de los Centros Pokémon | entre 874 y 920 | Tienen equipos por niveles (`res/field/scripts/pokemon_center_daily_trainers.s`) |
| Los de las tablas de jefes | — | El juego no los marca |

Los corredores y los policías cambian con la hora, pero su bandera es la normal: el mapa solo esconde al personaje.

## Los acompañantes de la historia

Hay dos clases, y el código las trata distinto.

### Los que caminan contigo

`SetHasPartner` pone `B2401` (`FLAG_HAS_PARTNER`), y `V16447` guarda su número de entrenador. Las dos cosas van **en la partida**. Los que tienen equipo se quedan en un solo mapa: al llegar al otro extremo se despiden, y si vuelves por donde entraste, esperan allí (menos Mira, que no tiene esa casilla).

| Quién | Dónde | Desde | Hasta | Entrenador |
| --- | --- | --- | --- | --- |
| Rival | De Route 201 a Lake Verity, al empezar | `Route201_SetRivalPartner` (`V16518`=3) | `LakeVerityLowWater_OnFrame_Cyrus` (`V16518`=4) | **ninguno:** el guion no pone `V16447` |
| Cheryl | Eterna Forest (mapa 203) | Al entrar por el sur, casillas (28–29, 85) | Junto a la salida, (82, 34–39). PO `B227`, y da la Soothe Bell | 608 |
| Mira | Wayward Cave (284), opcional | Al hablarle | Junto a la salida, (41, 53). PO `B228` | 612 |
| Riley | Iron Island B2F (293), opcional | Al entrar, (35, 2–3) | Tras vencer con él a los reclutas 835 y 836, en (21, 40–41). `V16530`=2; con el Huevo de Riolu, PO `B229` | 609 |
| Marley | Victory Road 1F, sala 2 (247) | Al entrar, (5, 55–60) | Al otro lado, (51–54, 19). PO `B230` | 610 |
| Buck | Stark Mountain, sala 2 (264), tras la Liga | Al entrar, (42, 69) | Al otro lado, (47, 3). `V16532`=2 | 611 |

Guiones: `route_201`, `lake_verity_low_water`, `eterna_forest`, `wayward_cave_1f`, `iron_island_b2f_left_room`, `victory_road_1f_room_2` y `stark_mountain_room_2`.

**Qué tipo de combate es** (`Encounter_NewVsTrainer`, `src/encounter.c`; los valores, en `include/constants/battle.h`):

| Contra | Tipo | Valor |
| --- | --- | --- |
| Dos entrenadores distintos a la vez | `BATTLE_TYPE_TRAINER_WITH_AI_PARTNER`: 2 contra 2, y al acompañante lo lleva el juego | **`0x4B`**, el mismo de los acompañantes de HG/SS |
| Un entrenador solo | `BATTLE_TYPE_TRAINER`: 1 contra 1. El equipo del acompañante se carga, pero el tipo no lo incluye | `0x01` |
| Salvajes en hierba o cueva | `BATTLE_TYPE_AI_PARTNER`: 2 contra 2 | **`0x4A`** |

- Con acompañante, dos entrenadores que te ven a la vez se acercan los dos, aunque solo te quede un Pokémon en pie (`FieldInput_Process`, `src/overlay005/field_control.c`, y `FieldSystem_CheckForTrainersWantingBattle`, `src/trainer_encounter.c`).
- **Tras cada combate que no se pierde, salvaje o no, se cura el equipo entero** (`FieldTask_Encounter`, `src/encounter.c`, y la tarea de los salvajes).
- Al perder, el acompañante se va (`FieldSystem_ClearPartnerTrainer`, llamado desde `src/unk_020528D0.c`).

**Qué pasa con los salvajes** (`WildEncounters_TryWildEncounter`, `src/overlay006/wild_encounters.c`):

- Se crean **dos**, los dos de la tabla de hierba del mapa (`TryGenerateGrassEncounter_DoubleBattle`). Los cambios por hora, brote y cartucho se aplican igual.
- **No salen los errantes** ni los grupos del Pokéradar.
- Con Dulce Aroma pasa lo mismo que andando.
- No se puede pescar, ir en bici ni usar el Pokéradar, el Sprayduck o la Cuerda Huida (`src/item_use_functions.c`).
- Tampoco Vuelo, Surf, Treparrocas, Teletransporte ni Excavar (`src/field_move_tasks.c` y `res/field/scripts/field_moves.s`).
- **El rival de Route 201** tiene `B2401` puesta sin número de entrenador. Unas casillas le cierran el paso al jugador por el sur y el este. Si puede salir un salvaje en el trozo que queda, y qué pasaría, está **sin confirmar**.

`B2401` se usa también en Amity Square (`amity_square`), donde quien te sigue es tu propio Pokémon.

### Los que solo entran en un combate

`StartTagBattle` lleva los tres números. No pone `B2401`, así que ni cura al equipo ni cambia los salvajes. El tipo es también **`0x4B`**.

| Compañero | Dónde | Contra | Su número |
| --- | --- | --- | --- |
| Lucas o Dawn, el que no eres | Jubilife | 414 y 415 | Dawn, 616 a 618; Lucas, 613 a 615; según tu inicial |
| Lucas o Dawn | Almacén de Veilstone | 848 y 849 | Dawn, 624 a 626; Lucas, 621 a 623 |
| Rival | Spear Pillar | Mars, 528, y Jupiter, 407 | 607, 619, 620 |
| Rival | Fight Area, tras la Liga | Volkner, 921, y Flint, 922 | 923, 924, 925 |

### En HG/SS

- Solo hay dos sitios con acompañante, los dos de un único combate (`MultiBattle`): Lance en la guarida Rocket (`scr_seq_0090_D35R0103.s`) y el rival en la Guarida del Dragón (`scr_seq_0111_D44R0102.s`).
- El código de los que caminan contigo sigue ahí (`Save_VarsFlags_CheckHaveFollower`), con esta nota en `src/field/field_control.c`: «Never true in HGSS, but the capability was not removed».

## Otras diferencias que afectan a lo compartido

- **Qué movimiento abre cada medalla** (`src/field_move_tasks.c`): Coal, Golpe Roca; Forest, Corte; Cobble, Vuelo; Fen, Despejar; Relic, Surf; Mine, Fuerza; Icicle, Treparrocas; Beacon, Cascada.
- **De dónde sale cada MO:** la 01, de Cynthia en Eterna; la 03, tras vencer a Cyrus en Celestic; la 04, de Riley en la entrada de Iron Island; la 06, del montañero de Oreburgh Gate; la 07, de Jasmine. La 02, la 05 y la 08 se recogen del suelo (`res/field/scripts/visible_items.s`).
- **Tres escenas de gimnasio saltan al entrar en la ciudad** y mueven a los personajes contando con que el jugador sale por la puerta: Veilstone (`V16666`=1), Pastoria (`V16508`=3) y Canalave (`V16504`=2).
- **Un guion que mueve a alguien que no está** llega a `GF_ASSERT` y vuelve sin moverlo (`ScrCmd_ApplyMovement`, `src/scrcmd.c`). En la compilación normal esa comprobación no hace nada (`include/global/assert.h`). Si la escena termina bien o el juego se cuelga está **sin confirmar**: en HG/SS se vio un cuelgue así (ADR 0053).
- **No hay ninguna variable que cuente medallas** (el `add` de `bosses.ts`): los guiones de los ocho líderes solo escriben valores fijos. Tampoco hay ninguno como el `then` de HG/SS. Las variables que bajan lo hacen porque otra escena escribe su valor sin mirar: `V16503`, `V16507` y `V16508`.

## Sin confirmar

Todo esto pide una ROM de Platino:

1. Que los datos empiecen en `+0x14` del bloque en memoria y los bolsillos estén donde dice la tabla. Según el ADR 0030, una posición no se da por buena sumando tamaños.
2. Que posiciones y números valgan en las versiones que no son la de EE. UU.
3. Cada «antes de tiempo» de las tablas.
4. Si en el juego normal se puede vencer a Wake antes de hacer el almacén de Veilstone. En los guiones no se ha encontrado nada que lo impida, y dejaría la bomba de Pastoria sin saltar.
5. Qué hacen las escenas de Veilstone, Pastoria y Canalave si se entra en la ciudad por otro sitio.
6. Qué pasa cuando una escena mueve a un personaje que no está.
7. Si aparecen salvajes en el trozo de Route 201 que se recorre con el rival.
8. Si se puede guardar con un acompañante al lado y cómo queda al cargar.
9. Que en un combate de uno contra uno no intervenga el acompañante que camina contigo: se deduce del tipo de combate.
10. Que dos guardados seguidos dejen el mismo contador general en las dos mitades del cartucho.
