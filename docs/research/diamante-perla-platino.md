# ¿En qué se diferencian Diamante, Perla y Platino por dentro?

Investigación del issue #179, parte del mapa #175. Solo hechos: no propone diseño.

## Fuentes

| Fuente | Commit leído | Qué se usa |
| --- | --- | --- |
| [pret/pokediamond](https://github.com/pret/pokediamond) | `b623abef1b4d` (master, 2026-10-11) | Diamante y Perla (EE. UU.): código, datos, ensamblador |
| [pret/pokediamond](https://github.com/pret/pokediamond) | `d23c7d311ba5` (2020-05-09) | El código fijo de Diamante entero en ensamblador, antes de pasarlo a C (mismos bytes) |
| [pret/pokeplatinum](https://github.com/pret/pokeplatinum) | `27d419a65887` (main, 2026-12-19) | Platino (EE. UU.): código en C, datos, `main.lsf.in` |
| [pret/pokeplatinum](https://github.com/pret/pokeplatinum) | `b2be94a06270` (2022-12-17) | Platino Rev 0 entero en ensamblador (`platinum.sha1` = `ce81046e…`) |
| [pret/pokeplatinum](https://github.com/pret/pokeplatinum), rama `xmap` | `d8116d87f500` | `platinumus.xMAP`: nombre, dirección y tamaño de cada función |
| [pret/pokeheartgold](https://github.com/pret/pokeheartgold) | `da82c9d3c31e` (master), `ee088c23c3aa` (2021, en ensamblador), rama `xmap` `a81a3fed05f0` | HeartGold, para comparar con lo que ya usa el motor |
| [kwsch/PKHeX](https://github.com/kwsch/PKHeX) | `64cacb530903` | Forma de la partida: `PKHeX.Core/Saves/SAV4DP.cs`, `SAV4Pt.cs`, `SAV4HGSS.cs`, `SAV4.cs` |
| ss-link | `d6add8a` (`origin/main`) | `packages/engines/pokemon-hgss` (huellas, desplazamientos, archivos de la ROM) |

Las rutas de este informe son relativas a la raíz de cada repositorio. «DP» es Diamante y Perla y «Pt», Platino. «HG/SS» es el motor que ya existe. **No hay ROMs**: lo que solo se sabría con ellas va marcado **sin confirmar**. Las versiones descompiladas son las de EE. UU. Los demás idiomas no se han mirado.

### Cómo se han comparado las funciones

pret guarda el código no descompilado como ensamblador Thumb. Para comparar funciones sin ROM, se ha convertido a bytes ese texto con un script propio, fuera del repositorio. Es un ensamblador Thumb mínimo que no ejecuta nada de pret. Con él se ha hecho esto:

- **Las 77 huellas del motor HG/SS** se han buscado en el código de DP y Pt reconstruido así. El script reproduce 75 en el propio HG/SS. `transition` (`duo-battle/functions.ts`) y la cuarta de `duo-battle/player-screens.ts` no salen ni en HG/SS: de esas dos no se sabe nada.
- **Función a función:** cada función de Pt se compara con la más parecida de DP. Las llamadas (`bl`), los saltos y el valor de las constantes cargadas (`ldr rX, =…`) cuentan como iguales. Así se compara la forma de la función y no sus direcciones. «Idéntica» quiere decir que solo cambian esas cosas, que es lo que cubren los comodines `....` de una huella. Las direcciones de las funciones de Pt salen de `platinumus.xMAP`.

El método es aproximado: una huella que no aparece puede deberse a un byte mal reconstruido. Todo lo que dice «la huella aparece» se ha visto en los bytes reconstruidos, no en una ROM.

## La respuesta corta

1. **DP y Pt son el mismo código fuente, con cambios.** Las funciones del mapa, las tareas, la memoria, la mochila y las banderas son idénticas en más del 80 % (100 % en tareas, memoria, mochila y banderas). Las de los Pokémon lo son en un 52 %, y la conexión entre consolas solo en un 15 %. Pt además tiene funciones que en DP no se encuentran, como `Pokemon_ResetMoveSlot`.
2. **Diamante y Perla son un solo programa.** Cambian unas 30 constantes (`.ifdef DIAMOND`/`PEARL`) y tres archivos de la ROM: los datos de cada especie, los salvajes y una tabla de encuentros. Algunas de esas constantes están dentro de instrucciones, y en algunos trozos de código cambian de tamaño: las direcciones de Perla se desplazan.
3. **La partida tiene otra forma en cada uno**, y es solo **dato**. Las posiciones del equipo, el mapa, las banderas y el perfil cambian entre DP, Pt y HG/SS. La estructura de cada pieza (equipo, banderas y variables) es la misma.
4. **Los números de mapa de Pt amplían los de DP.** Los mapas 0 a 558 son el mismo sitio en los dos, salvo dos casas que Pt reaprovecha. El mapa exterior (matriz 0, 30×30) es idéntico casilla a casilla. Pt añade 34 mapas (559 a 592).
5. **Banderas y variables casi comparten número.** Las variables de la historia, las banderas de entrenador (desde `0x550`), las de objetos ocultos (desde `0x2DA`) y las del sistema coinciden. Hay una excepción: un tramo de banderas de «esconder personaje» (`0x192` a `0x2B3` en DP) está 30 números más abajo en Pt.
6. **Los trozos de código que se cargan (overlays) tienen otro número.** El combate es el 11 en DP, el 16 en Pt y el 12 en HG/SS. La mochila del combate es el 9, el 13 y el 8. El mapa, el 5, el 5 y el 1. También es **dato**.
7. **Las huellas del motor HG/SS valen a medias.** De las 75 que se pueden medir, 50 aparecen en Pt y 34 en DP. Las del Pokémon que te sigue no tienen equivalente, porque esa función no existe en DP ni en Pt. Las de la conexión, crear un personaje y empezar un combate son **huellas distintas**. Dentro de los combates, Pt se parece más a HG/SS que a DP: todas las huellas de la experiencia y del tope de nivel aparecen en Pt y ninguna en DP.
8. **De DP está descompilado alrededor del 39 % del código fijo del juego y casi nada de los overlays.** Del mapa (5), el combate (11) y la mochila (9) no hay ninguna función en C. Pt está descompilado entero. Para huellas basta el ensamblador, porque los bytes son los mismos. Lo que limita es saber qué es cada campo de las estructuras de DP.

## 1. Cuánto de Diamante y Perla está descompilado

Recuento de funciones en `pokediamond` `b623abef`: cada `thumb_func_start`/`arm_func_start` es una función en ensamblador, y cada definición en un `.c`, una en C.

| Parte | En ensamblador | En C | Descompilado |
| --- | --- | --- | --- |
| Código fijo del juego (`arm9/asm/unk_*.s`, `scrcmd_*.s` frente a `arm9/src/*.c`) | 4582 | 2889 | ~39 % |
| Bibliotecas de Nintendo y Metrowerks (`arm9/asm/NNS_*`, `MSL_*`, `WM_*`… frente a `arm9/lib`) | 1501 | 761 | ~34 % |
| Overlay 5 (mapa) | 1450 | 6 | ~0 % |
| Overlay 6 | 1068 | 0 | 0 % |
| Overlay 9 (mochila del combate) | 267 | 0 | 0 % |
| Overlay 11 (combate) | 1104 | 1 | ~0 % |
| Todos los overlays | 15873 | 162 | ~1 % |

- Ya están en C, entre otros, `arm9/src/pokemon.c`, `map_object.c`, `save.c`, `save_vars_flags.c`, `encounter.c`, `map_header.c`, `trainer_data.c`, `party.c`, `scrcmd.c` y `unk_0202F150.c` (la conexión: `sub_02030ADC` es el equivalente de `CommSys_SendData`).
- Las estructuras del mapa están a medias en DP. `include/field_system.h` (`struct FieldSystem`) tiene la mayoría de los campos como `padding`: solo se conocen `saveData` `+0x0C`, `taskManager` `+0x10`, `location` `+0x1C`, `camera` `+0x20`, `mapObjectManager` `+0x34` y `playerAvatar` `+0x38`.
- Pt (`pokeplatinum` `27d419a6`) no tiene código en ensamblador: `asm/` solo guarda macros, y todo está en `src/`. El ensamblador completo de Rev 0 sigue en el commit `b2be94a0`.
- Consecuencia: una huella de DP se puede sacar del ensamblador, porque son los mismos bytes que en la ROM. Saber qué hace una función de los overlays 5, 9 u 11 de DP pide leer ensamblador sin nombres (`ov11_0223A79C`…) o compararla con su gemela de Pt.

## 2. Diamante frente a Perla

Fuente: `pokediamond` `b623abef`. Un mismo código se compila con `-DDIAMOND` o `-DPEARL` (`include/config.h`: `GAME_VERSION`).

| Diferencia | Dónde | Tipo |
| --- | --- | --- |
| Datos de cada especie: `poketool/personal/personal.narc` frente a `poketool/personal_pearl/personal.narc` | `arm9/src/filesystem.c` (`sNarcFileList`), `filesystem.mk` | **dato** (ruta del archivo) |
| Salvajes: `fielddata/encountdata/d_enc_data.narc` frente a `p_enc_data.narc` | `arm9/src/map_header.c` (macro `ENCDATA`) | **dato** |
| Archivo de encuentros que se lee, `0x25` frente a `0x8F` | `arm9/asm/unk_02034A28.s` (tras `MapHeader_GetWildEncounterBank`) | **dato** dentro de una instrucción: la huella de esa instrucción cambia |
| Unas 30 constantes más (especies o números de texto exclusivos, tablas) | `arm9/overlays/06/asm/overlay_06.s` (7 sitios), `05/asm/ov05_021F4CF8.s`, `16`, `18`, `83`, `84`, `arm9/asm/unk_020772F0.s` | **dato**. Algunas cambian el tamaño de la instrucción (`mov`+`lsl` frente a `ldr =`): las funciones que siguen se desplazan, y las direcciones de Perla no son las de Diamante en esos overlays |
| Cabecera de la ROM | `arm9/lib/syscall/secure.s` | **dato** (identifica el juego) |

No hay diferencias de comportamiento en el código descompilado. En el ensamblador, las ramas `.ifdef` solo cambian constantes y registros (`overlay_18.s`: `ldrh r0, [r5, #8]` frente a `#0xa`).

**Platino Rev 0 y Rev 1** (EE. UU.) se diferencian en la cabecera y en un `#if POKEPLATINUM_REVISION == 0` de `src/gts_application/screens/search_listing.c`, y en nada más (`platinum.us/sbins_rev0.sha1` y `sbins_rev1.sha1` solo difieren en `gts_application.sbin`). Ese overlay no lo usa el motor.

## 3. La partida

### En el archivo `.sav` (PKHeX)

Posiciones dentro del bloque general del archivo, de `PKHeX.Core/Saves/SAV4DP.cs`, `SAV4Pt.cs` y `SAV4HGSS.cs`:

| | DP | Pt | HG/SS | Tipo |
| --- | --- | --- | --- | --- |
| Tamaño del bloque general | `0xC100` | `0xCF2C` | `0xF628` | dato |
| Perfil (`Trainer1`: nombre, ID, medallas en `+0x1A`) | `0x64` | `0x68` | `0x64` | dato |
| Equipo (primer Pokémon; el número de Pokémon en `-4`) | `0x98` | `0xA0` | `0x98` | dato |
| Mapa (`M`), x, y | `0x1238`, `0x1240`, `0x1244` | `0x1280`, `0x1288`, `0x128C` | `0x1234`… | dato |
| Variables (`EventWork`) | `0xD9C` | `0xDAC` | `0xDE4` | dato |
| Banderas (`EventFlag`), 2912 | `0xFDC` | `0xFEC` | `0x10C4` | dato |
| Pokédex | `0x12DC` | `0x1328` | — | dato |
| Errantes (`Roamer4`) | `0x73A0` (3) | `0x7FF4` (6) | — | dato |
| Bloques extra (Salón de la Fama, Sala Batalla, vídeos) | 1 | 6 | — | comportamiento (Pt guarda más) |

La pieza de banderas y variables es igual en los dos (`u16 vars[NUM_VARS]; u8 flags[2912/8]`): `arm9/src/save_vars_flags.c` (`Save_VarsFlags_GetFlagAddr`) en DP y `src/vars_flags.c` (`VarsFlags_GetFlagChunk`) en Pt. Con `EventFlag − EventWork = 0x240` en ambos, `NUM_VARS` también coincide. El equipo es `{capacity, count, Pokemon[6]}` en los dos (`include/pokemon.h` `Party` en DP, `include/party.h` en Pt). La lista de piezas de la partida es distinta: 36 en DP (`arm9/src/save_arrays.c`, `UNK_020EE700`) y 38 en Pt (`src/savedata/save_table.c`, `gSaveTable`, con Frontera Batalla, cintas y más).

### En la memoria (lo que lee el motor)

El motor HG/SS sigue un puntero a la estructura `SaveData` (`saveBlockPointer`) y le suma `party: 0xA0` y `location: 0x1244` (`versions/*.json`). Esas cifras son las de PKHeX más `0x10`, la cabecera de `SaveData` en HG/SS (`include/save.h`: cuatro campos y luego `dynamic_region`). En DP y Pt:

| | Cabecera de `SaveData` | Equipo (estructura) | Mapa | Fuente |
| --- | --- | --- | --- | --- |
| DP | `0x214` (`dynamic_region`, tras `crcTable`) | `0x214 + 0x90 = 0x2A4` | `0x214 + 0x1238 = 0x144C` | `include/save.h`, `arm9/src/save.c` `SaveArray_Get` |
| Pt | `0x14` (`body`, tras cinco campos) | `0x14 + 0x98 = 0xAC` | `0x14 + 0x1280 = 0x1294` | `include/savedata.h`, `src/savedata.c` `SaveData_SaveTable` |

**Sin confirmar:** estas cifras son deducidas, suponiendo que el archivo es una copia del bloque de la memoria, como en HG/SS. El puntero existe en los dos, `sSaveDataPtr` (`arm9/src/save.c` en DP y `src/savedata.c` en Pt), y su dirección es un dato de cada versión. Tampoco se sabe si DP y Pt dejan en la memoria una copia atrasada del bloque, como HG/SS (ADR 0018).

**Tipo:** todo **dato**. La forma de cada pieza es igual: equipo, banderas y PK4, que es de la familia.

## 4. El mapa

### Números de mapa

- DP tiene 559 mapas (`include/constants/maps.h`, 0 a 558) y Pt 593 cabeceras (`generated/map_headers.txt`, más `MAP_HEADER_COUNT`).
- Las 559 de DP se emparejan por orden con las de Pt: el sitio de cada una (`MAPSEC_*` en `arm9/src/map_header.c` de DP, `locationName` en `res/field/maps/*/header.json` de Pt) coincide en 552. Las 7 restantes son cambios de nombre (GTS → Global Terminal, el edificio Galaxia de Vetusta) o mapas que Pt reaprovecha: el 454 (casa del Área Supervivencia) es `MAP_HEADER_BATTLEGROUND` y el 464 (casa del Área Reposo) es `MAP_HEADER_VILLA`.
- **La matriz 0** (el exterior de Sinnoh, 30×30) es igual casilla a casilla: `files/fielddata/mapmatrix/map_matrix/narc_0000.bin` de DP frente a `res/field/maps/groups.json` (grupo `TownsAndRoutes`) de Pt.
- Hay 29 mapas de interior con otra matriz en Pt (Pt reordenó las matrices de interiores; por ejemplo, el edificio Galaxia de Vetusta 1F: matriz 132 en DP y 266 en Pt).
- Pt (`src/map_header.c`, `MapHeader_GetMapMatrixID`) aún pregunta si el juego es Perla para cambiar la matriz 22 por la 23: es un resto de DP.

**Tipo:** **dato**, compartido en su mayor parte. La cabecera de mapa no tiene la misma forma: DP guarda `mapsec` como `u16` (`include/map_header.h`) y Pt, como dos campos de 8 bits (`mapLabelTextID`, `mapLabelWindowID`; `include/map_header.h`). La función que lee el sitio del mapa tiene **otra huella** en DP (ver §8).

### El mapa en marcha (`FieldSystem`) y sus personajes

| Campo | HG/SS (motor, `overworld/field.ts`) | Pt (`include/field/field_system.h`) | DP (`include/field_system.h`) |
| --- | --- | --- | --- |
| tarea en marcha | `+0x10` | `+0x10` `task` | `+0x10` `taskManager` |
| posición (`Location`) | `+0x20` | `+0x1C` | `+0x1C` |
| cámara | `+0x24` | `+0x24` | `+0x20` |
| matriz | `+0x30` | `+0x2C` | sin confirmar |
| personajes | `+0x3C` | `+0x38` `mapObjMan` | `+0x34` |
| «mapa en marcha» | `+0x6C` | `+0x68` `runningFieldMap` | sin confirmar |
| tu Pokémon que sigue | `+0xE4` | no existe | no existe |

- El personaje (`MapObject` en Pt `src/map_object.c`, `LocalMapObject` en DP `include/map_object.h`) tiene los mismos campos en DP y Pt, y en las mismas posiciones que lee el motor: número `+8`, dibujo `+0x10`, dirección `+0x28`, x `+0x64`, z `+0x6C`, posición 3D `+0x70`, orden `+0xA4`, tarea `+0xB0`. Mide `0x128` bytes en los dos, y 300 (`0x12C`) en HG/SS.
- El gestor de personajes tiene la lista en `+0x124` en los tres. `Location` es `{mapa, entrada, x, z, dirección}` en los tres.
- **Tipo:** los desplazamientos de `FieldSystem` cambian entre los tres juegos. Son **dato**, pero hoy están escritos en el código de `field.ts`, no en `versions/*.json`. El personaje es igual en DP y Pt, salvo el tamaño. El Pokémon que sigue es **comportamiento**: no existe en DP ni en Pt.

## 5. La historia: banderas, variables, entrenadores y jefes

### Banderas y variables

Se han comparado los guiones de DP (`files/fielddata/script/scr_seq_release/narc_*.bin`, descodificados con la tabla de órdenes de `arm9/asm/unk_02038C78.s` `gScriptCmdTable`, 721 órdenes) con los de Pt (`res/field/maps/*/scripts.s`, 839 órdenes en `include/data/scripts/scrcmd.h`). En cada mapa se alinean las órdenes `SetFlag`, `ClearFlag`, `CheckFlag`, `SetVar` y `StartTrainerBattle`, y se apunta qué número usa cada juego en el mismo sitio.

| Tramo (número de DP) | Pt | Muestra |
| --- | --- | --- |
| Banderas `0x000`–`0x164` | mismo número | 263 banderas |
| Banderas `0x192`–`0x2B3` («esconder personaje») | **número de DP − 30** | 144 banderas |
| Banderas `0x165`–`0x191` | no medido | — |
| Objetos ocultos desde `0x2DA` | igual: DP `sub_02039694` (`scriptID − 0x1C66`), Pt `Script_GetHiddenItemFlag` (`− 8000 + 0x2DA`) | — |
| Entrenadores vencidos desde `0x550` | igual: DP `TrainerFieldSystem_FlagCheck` (`0x55 << 4`), Pt `TRAINER_DEFEATED_FLAGS_START` | — |
| Banderas `0x940`–`0xAC0` (sistema, diarias) | mismo número; `FLAG_GAME_COMPLETED` es `0x964` en los dos (DP `arm9/src/unk_0205EC84.c`) | 82 |
| Variables `0x4040`–`0x411B` | mismo número | 84 de 87 |
| Número de entrenador en `StartTrainerBattle` | mismo número | 39 de 39 |

El guion de un jefe se parece mucho en los dos. Por ejemplo, el de Roark en el gimnasio de Pirita es el archivo 50 de `scr_seq_release` en DP frente a `res/field/maps/oreburgh_city_gym/scripts.s` en Pt. Las órdenes van en el mismo orden, y cambian algunas banderas y variables.

**Tipo:** **dato**. La tabla de cada juego coincide en casi todo, pero no por completo: el tramo desplazado no se puede deducir con una regla.

### Entrenadores

- DP tiene 850 entradas (`files/poketool/trainer/trdata.json`) y Pt 929 (`generated/trainers.txt`).
- De las 601 entradas de DP que en Pt tienen nombre y archivo propio (`res/trainers/data/*.json`), 593 son el mismo entrenador con el mismo número. Pero **571 tienen otro equipo** en Pt: otras especies o niveles. Pt además convierte 181 números en `DUMMY` y añade los suyos al final.
- Los jefes cambian. En DP, Fantina (318) lleva Drifblim 32, Gengar 34 y Mismagius 36; en Pt, Duskull 24, Haunter 24 y Mismagius 26. En Pt sus niveles son los de un gimnasio anterior. Cynthia (267) y Lucian (264) llevan equipos distintos.
- La forma de cada Pokémon del equipo de un entrenador es distinta. En DP ocupa 6, 14, 8 o 16 bytes, sin sello (`include/trainer_data.h`, `files/poketool/trainer/trpoke.json.txt`). En Pt ocupa 8, 16, 10 o 18 bytes, con `cbSeal` (`include/struct_defs/trainer_data.h`). En HG/SS, también 8 a 18 bytes, pero con el byte de género y habilidad (`include/trainer_data.h`).

**Tipo:** los equipos son **dato** de la ROM. La lista de jefes y su orden es **dato** de la historia (`story/bosses.ts`), que hay que escribir para cada juego. La forma del equipo es **dato** del formato y cambia entre DP y Pt.

## 6. Código fijo y trozos que se cargan

| | DP | Pt | HG/SS (motor) | Fuente |
| --- | --- | --- | --- | --- |
| Overlay del mapa | 5 (desde `0x021D74E0`) | 5 (`overlay5`, desde `0x021D0D80`) | 1 | `arm9/arm9.lsf`; `platinum.us/main.lsf.in`; `index.ts` `FIELD_OVERLAY` |
| Overlay del combate | 11 | 16 (`battle`) | 12 | ídem; `BATTLE_OVERLAY` |
| Mochila del combate | 9 | 13 (`battle_sub_menus`) | 8 | ídem; `BAG_OVERLAY` |
| Fin del código fijo | sin medir | `0x02101D14` | `0x02111850` | `platinumus.xMAP`, `heartgoldus.xMAP` |

La numeración de overlays de Pt es el orden de `main.lsf.in`. La de DP cuenta desde `OVERLAY_00`. Que el overlay 11 de DP sea el combate se ve por sus funciones: `ov11_022338FC` es `CalcExperienceGain` y su gemela en Pt es `ov16_02241D34`. `CODE_PART` (`overworld/game-code.ts`, `0x02000000` + `0x110000`) cubre el código fijo de Pt y algo de lo que va detrás.

**Tipo:** **dato**.

## 7. Archivos de la ROM

DP y Pt nombran los archivos por su ruta (`/poketool/...`). HG/SS los nombra por número (`a/0/0/2`…). Pt conserva muchos archivos de DP y añade los suyos con el prefijo `pl_` (`platinum.us/filesys.csv`).

| Qué usa el motor | HG/SS (motor) | DP | Pt | Tipo |
| --- | --- | --- | --- | --- |
| Datos de especies | `a/0/0/2` | `poketool/personal/personal.narc` (Perla: `personal_pearl/`) | `poketool/personal/pl_personal.narc` | dato (ruta) |
| Curvas de experiencia | `a/0/0/3` | `poketool/personal/growtbl.narc` | `poketool/personal/pl_growtbl.narc` | dato |
| Evoluciones | `a/0/3/4` | `poketool/personal/evo.narc` | `poketool/personal/evo.narc` | dato |
| Iconos | `a/0/2/0` | `poketool/icongra/poke_icon.narc` | `poketool/icongra/pl_poke_icon.narc` | dato |
| Textos | `a/0/2/7` | `msgdata/msg.narc` | `msgdata/pl_msg.narc` | dato |
| Entrenadores y equipos | `a/0/5/5`, `a/0/5/6` | `poketool/trainer/trdata.narc`, `trpoke.narc` | mismas rutas | dato; el formato del equipo cambia (§5) |
| Salvajes | — | `fielddata/encountdata/d_enc_data.narc` / `p_enc_data.narc` | `fielddata/encountdata/pl_enc_data.narc` | dato |
| Objetos | — | `itemtool/itemdata/item_data.narc` | `itemtool/itemdata/pl_item_data.narc` | dato |

**Número de cada lista de textos** (DP: `files/msgdata/msg/narc_*.gmm`; Pt: `generated/text_banks.txt`, la línea menos uno):

| Lista | HG/SS (motor, `text/names.ts`) | DP | Pt |
| --- | --- | --- | --- |
| Movimientos | 750 | 588 | 647 |
| Habilidades | 720 | 552 | 610 |
| Objetos | 222 | 344 | 392 |
| Sitios | 279 | 382 | 433 |
| Especies | — | 362 | 412 |
| Nombres de entrenador | — | 559 (`arm9/src/trainer_data.c`) | 618 |

**Salvajes:** la tabla de cada mapa tiene la misma forma en DP y Pt, 424 bytes (`include/struct_defs/wild_encounters.h` `WildEncounters` de Pt; cada `narc_*.bin` de `d_enc_data` mide 424). Lleva 12 huecos de hierba con una sola tasa, cambios por enjambre, día y noche, radar y ranuras de GBA, Surf y tres cañas. **No es la forma de HG/SS**, que separa mañana, día y noche y añade Golpe Roca. Interpretarla es **comportamiento** distinto de HG/SS, pero igual para DP y Pt. **Sin confirmar:** dónde guarda Pt la tabla cargada en la memoria; el motor HG/SS la lee en `field → events + 0x920`.

## 8. Las huellas del motor HG/SS en DP y Pt

Se han buscado las 77 huellas de `overworld/game-code.ts`, `interaction.ts`, `follower-code.ts`, `follower-look.ts`, `surf-mount.ts`, `duo-battle/functions.ts`, `catch.ts`, `player-screens.ts`, `exp-share/code.ts`, `cap.ts` y `text/places.ts`. Se miden 75. La columna «tipo» dice qué falta cuando no aparecen.

**Aparecen en DP y en Pt (34):**

- Mapa: `REMOVE`, `REDRAW`, `FIELD` e `interaction: START`. `FIELD` es `sub_0203E324` en HG/SS, `FieldSystem_GetPoketchSystem` en Pt y `sub_02037790` en DP: tres funciones distintas con la misma huella, que leen el mismo `sFieldSystem`. `START` es `ScriptManager_Set` en Pt.
- Conexión: `connectedCount`, `hasBuffer`, `buffer`, `dispatch`, `freeCommands`, `syncFree`.
- Sistema: `startTask`, `createHeap`, `destroyHeap`.
- Combate: `fillLinkSetup`, `allySide`, `newEncounter`, `freeEncounter`, `callEncounter`, `battleTask`, `createFieldTask`, `jumpTask`.
- Pokémon: `getMon`, `setMon`, `tryLevelUp`, `calcStats`, `learnMove`, `initMoves`, `levelExp`, `createMon`, `roamers`.
- Captura: `catch: print` y una más.
- Pantallas de combate entre jugadores: la última de `player-screens` (`screen`).
- `follower-code: OFFSET`: es una secuencia corta que aparece en varias funciones sin relación.

**Solo en Pt (16):**

- Conexión: `isConnected`, `sendRoom`, `packetSize`.
- Combate y Pokémon: `blackout`, `setMove`, `createTrainerMon`.
- Las tres primeras de `player-screens` y una de `catch`.
- Las cinco de la experiencia y del tope de nivel (`exp-share/code.ts`, `cap.ts`), todas en el overlay 16, la misma función `ov16_02248E74`.
- `SECTION_OF_MAP` (`MapHeader_GetMapLabelTextID`).

**En ninguno (25):**

| Huellas | Qué pasa en Pt y DP | Tipo |
| --- | --- | --- |
| `follower-code` (3) y `follower-look` (3) | El Pokémon que sigue no existe | comportamiento (no existe) |
| `CREATE` | Pt no tiene el envoltorio `MapObject_Create`. Llama directamente a `MapObjectMan_AddMapObject(man, x, z, dir, dibujo, movimiento, mapa)`, con los mismos argumentos (`src/map_object.c`), y DP tiene su gemela idéntica (`FUN_0205753C`) | huella distinta |
| `interaction: FACE` | La más parecida coincide en un 95 % (Pt `sub_0203CA40`) | huella distinta |
| `surf-mount` | Coincide en un 98 % (Pt `ov5_021F261C`, DP `ov06_0224ABAC`) | huella distinta |
| `sendData`, `sendHuge`, `sendDataServer`, `sendHugeServer`, `netId`, `syncInit`, `syncUpdate` | Mismo código con otros desplazamientos (Pt `CommSys_SendData` coincide un 96 % y DP un 87 %). HG/SS quitó la comprobación `CommSys_IsAlone` que tienen DP (`sub_02031280`) y Pt | huella distinta |
| `newSetup` | `FieldBattleDTO_New` de Pt ocupa 408 bytes y `BattleSetup_New` de DP, 288: la estructura del combate tiene otro tamaño | comportamiento distinto (otra estructura) |
| `loadTrainers` | Coincide en un 97 % (Pt `Trainer_Encounter`) | huella distinta |
| `music` | Pt lo resuelve con tablas (`EncEffects_BGM`) | comportamiento distinto |
| `encounterTask`, `wildTask`, `walkEncounter` | Pt `FieldTask_Encounter`, `FieldTask_WildEncounter` y `Encounter_NewVsWild` coinciden entre un 59 y un 71 % con las de HG/SS | huella distinta, con cambios |
| `copyParty` | `Party_Copy` existe en Pt y DP, pero con otro código | huella distinta |
| `FRONTIER_CHECK` | No se ha encontrado su equivalente | sin confirmar |
| una de `catch` | Coincide en un 93 % | huella distinta |

## 9. Diamante y Platino función a función

### Una muestra de lo que usa el motor

Para cada función de Pt equivalente a una del motor, la más parecida de DP. 1,000 es idéntica, con las salvedades del método. Los nombres de Pt salen de `platinumus.xMAP` y los de DP, de su ensamblador.

| Parte | Función (Pt) | DP | Parecido |
| --- | --- | --- | --- |
| Mapa | `MapObjectMan_AddMapObject` | `FUN_0205753C` | 1,000 |
| Mapa | `MapObject_Delete` | `FUN_02057654` | 1,000 |
| Mapa | `ScriptManager_Set` | `sub_02038C78` | 1,000 |
| Mapa | `MapHeader_GetMapLabelTextID` | `FUN_02034898` | 0,800 (otra cabecera de mapa) |
| Tareas | `SysTask_Start` | `FUN_0200CA44` | 1,000 |
| Tareas | `FieldSystem_CreateTask`, `FieldTask_InitJump` | `FUN_020463CC`, `FUN_020463EC` | 1,000 |
| Tareas | `FieldTask_RunBattle` | `FUN_0204653C` | 1,000 |
| Memoria | `Heap_CreateAtEnd`, `Heap_Destroy` | `FUN_02016828`, `FUN_020168D0` | 1,000 |
| Combate | `StartEncounter`, `NewEncounter`, `FreeEncounter` | `FUN_020466FC`, `FUN_02046594`, `FUN_020465B8` | 1,000 |
| Combate | `FieldTask_Encounter` | `FUN_020465F8` | 0,943 |
| Combate | `FieldBattleDTO_New` | `BattleSetup_New` | 0,686 (288 frente a 408 bytes) |
| Combate | `FieldTask_BlackOutFromBattle` | `FUN_0204837C` | 0,854 |
| Combate | `FieldTask_WildEncounter` | `FUN_02046A88` | 0,934 |
| Combate | `Encounter_NewVsWild` | `FUN_020469B8` | 1,000 |
| Combate | `CalcExperienceGain` (overlay 16) | `CalcExperienceGain` (overlay 11) | 0,988 |
| Combate | `ov16_02248E74` (reparto de experiencia) | `ov11_0223A79C` | 0,801 |
| Conexión | `CommSys_SendData` | `FUN_02030ADC` | 0,909 |
| Conexión | `CommSys_CurNetId` | `FUN_02031190` | 0,863 |
| Conexión | `CommSys_IsPlayerConnected` | `FUN_02030E7C` | 0,806 |
| Conexión | `CommCmd_Callback`, `CommTool_Delete` | `sub_0202D934`, `FUN_020314D0` | 1,000 |
| Pokémon | `Pokemon_GetValue`, `Pokemon_SetValue` | `FUN_020671BC`, `FUN_02067830` | 1,000 |
| Pokémon | `Pokemon_CalcLevelAndStats` | `FUN_02066ED8` | 0,941 |
| Pokémon | `Pokemon_LevelUpMove` | `FUN_02069818` | 0,989 |
| Pokémon | `Pokemon_ResetMoveSlot` | **no se ha encontrado en DP**: lo más parecido coincide en un 42 %, y `arm9/src/pokemon.c` solo tiene `MonSetMoveInSlot`, que no pone a cero los PP extra | comportamiento |
| Pokémon | `Party_Copy` | `FUN_0206BAD0` | 1,000 |
| Partida | `SaveData_Ptr` | `FUN_020225F8` | 1,000 |

### Por archivo de Pt

Porcentaje de funciones de cada archivo de Pt con una gemela idéntica en DP (y cuántas se parecen al 90 % o más):

| Archivo de Pt | Idénticas | ≥ 90 % |
| --- | --- | --- |
| `sys_task*.c`, `heap.c`, `field_task.c`, `bag.c`, `vars_flags.c` | 100 % | — |
| `map_object.c` (personajes) | 94 % | 96 % |
| `party.c` | 89 % | 100 % |
| `trainer_data.c` | 86 % | 86 % |
| `map_object_move.c` (órdenes) | 84 % | 87 % |
| `camera.c` | 82 % | 82 % |
| `script_manager.c` | 81 % | 91 % |
| `player_avatar.c` | 75 % | 80 % |
| `map_header.c` | 74 % | 77 % |
| `field_system.c` | 71 % | 88 % |
| `field_battle_data_transfer.c` | 70 % | 83 % |
| `pokemon.c` | 52 % | 72 % |
| `savedata.c` y `save_table.c` | 51 % | 58 % |
| `communication_*.c`, `comm_*.c`, `unk_020363E8.c`… (paquetes) | 53 % | 69 % |
| `encounter.c` | 49 % | 77 % |
| `pokedex.c` | 39 % | 42 % |
| `communication_system.c` | 15 % | 32 % |

Lectura: lo del mapa, las tareas y la memoria casi no cambió de DP a Pt. La conexión y el combate cambiaron más.

## 10. El combate por conexión

- Los tres juegos tienen el mismo sistema de paquetes: `CommCmd_Callback`, `CommCmd_PacketSizeOf` y `CommTool_*` en Pt; sus gemelas en DP, en `arm9/src/unk_0202F150.c` y `unk_02031480.c`; `sub_02034170` y `sub_020379A0` en HG/SS. Las funciones que reparten paquetes son idénticas en DP y Pt, y en HG/SS tienen la misma huella.
- Las que mandan paquetes cambian de huella entre los tres, porque cambian los desplazamientos de la estructura de la conexión (`UNK_021C59F8->unk54C` en DP, `sCommunicationSystem->commQueueManSend` en Pt). HG/SS además quitó la comprobación «a solas».
- La estructura que prepara un combate (`BattleSetup` / `FieldBattleDTO`) tiene otro tamaño en cada juego. **Comportamiento distinto:** quien la rellene tiene que conocer su forma en cada uno.
- Las pantallas de combate entre jugadores y el reparto de experiencia de Pt (overlay 16) tienen las mismas huellas que HG/SS (overlay 12). DP (overlay 11) no las tiene.
- **Sin confirmar:** que el modo de dos consolas contra dos entrenadores de Pt y DP se comporte como el de HG/SS (ADR 0038). El tipo de combate y la Frontera Batalla (`FRONTIER_CHECK`) no se han mirado.

## Sin confirmar (necesita ROM)

- Que las huellas «encontradas» aparezcan **una sola vez** en la ROM: aquí se han buscado en funciones sueltas, no en la memoria entera.
- La dirección de `sSaveDataPtr` y de `sFieldSystem` en cada versión, y las posiciones en la memoria de §3, que son deducidas.
- Los campos de `FieldSystem` de DP que su descompilación no nombra («mapa en marcha», matriz).
- Dónde está la tabla de salvajes cargada en Pt y DP.
- Si DP y Pt dejan una copia atrasada del bloque de la partida en la memoria.
- Cualquier idioma que no sea el inglés de EE. UU., y Perla (pret no tiene su ensamblador por separado: lo dicen los `.ifdef`).
- Las banderas `0x165`–`0x191` de DP, y si el tramo desplazado es exactamente `0x192`–`0x2B3`.
- Las dos huellas que el método no reproduce (`transition` y la cuarta de `player-screens`) y `FRONTIER_CHECK`.

## Preguntas que han salido

- Los desplazamientos de `FieldSystem` y del tamaño del personaje cambian entre los tres juegos, y hoy están en el código del motor HG/SS (`overworld/field.ts`), no en los datos de la versión.
- Las banderas de DP y Pt coinciden casi todas, menos un tramo desplazado 30. Eso decide si Diamante o Perla con Platino pueden compartir la historia (tema abierto en #175).
- Que los números de mapa de DP sean un subconjunto de los de Pt toca a «Diamante o Perla con Platino en el mapa» (#175).
- En los combates, Pt comparte huellas con HG/SS que DP no tiene. Un motor para los tres juegos de Sinnoh no podría reutilizar en DP lo que funcione en Pt sin huellas propias de DP.
