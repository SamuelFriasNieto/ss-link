# ¿Qué cambia en Platino respecto a HG/SS en los combates? (#178)

Investigación del mapa #175. Afecta a `DUO_BATTLE` (con salvajes, Liga y dificultad), `PLAYER_BATTLE`, `EXP_SHARE` y `LEVEL_CAP`. Solo hechos: no propone diseño. Lo que solo se puede saber con una ROM de Platino va marcado **sin confirmar**.

## Respuesta corta

1. **El modo por conexión de Platino es el mismo que el de HG/SS.** Las mismas funciones de comunicación, la misma tabla de paquetes del combate (tipos 22 a 33, mismos tamaños y orden), el mismo «esperar a todos» (16, 17, 18), el mismo montón de conexión (número 15, dentro del 3, `0x7080` bytes) y el mismo tipo de combate de dos conectados contra dos entrenadores (`0x8F`). Las estructuras que lee el código que va dentro del juego (`BattleSystem`, `BattleContext`, la tarea del mapa, el encuentro, la ficha, el equipo) tienen los campos que usamos en las mismas posiciones.
2. **`functions.ts` busca 48 huellas: las 43 de `PRINTS`, `FRONTIER_CHECK` y las 4 de los salvajes.** En Platino, 31 encuentran su equivalente, 16 no lo encuentran y una (`roamers`) encuentra otra función. Todas tienen equivalente salvo `FRONTIER_CHECK`. Las que fallan lo hacen por una comprobación de más (las cuatro de mandar y «quién soy»), por constantes de tamaño (`BattleSetup_New`, `Party_Copy`), o porque la función de Platino es otra (la tarea del combate de historia, la del salvaje, la entrada y la música del combate, el «esperar a todos»). Lo detalla la tabla.
3. **Cuatro cosas impiden hacer en Platino algo que HG/SS ya hace, tal como está hecho hoy:**
   - **La pantalla táctil de la Frontera.** Platino no tiene `BattleSystem_IsInFrontier`: mira el bit de Frontera en línea, en 7 sitios de `battle_subscreen.c`. Con el tipo de combate que usamos, la pantalla táctil sale con el fondo de la Frontera y no hay una función que cambiar.
   - **La huella de los errantes da un falso positivo.** `4b01 2115 4718 46c0` aparece una vez en Platino, pero pide la parte 21 de la partida, que en Platino es el estuche de sellos y no los errantes. El Repelente de Platino está en otra parte (`SpecialEncounter`, la 25) y en otra posición (`+0x14F`).
   - **El combate de Platino (`FieldBattleDTO`) es más corto: `0x1C8` bytes, no `0x1D4`.** El fondo y el suelo están 4 bytes más adelante (`+0x150` y `+0x154`, no `+0x14C`), y no existe el campo del Pokémon que sale fuera de la Ball (`+0x1CC`). Escribir en esas posiciones de HG/SS pisa memoria que no es del combate.
   - **Los acompañantes de Platino lo son de toda una zona**, no de dos combates: Cheryl, Mira, Riley, Buck y Marley. Con uno al lado, todos los combates de entrenador son de tipo `0x4B` (el `COMPANION_TYPE` de hoy) y todos los salvajes son dobles de tipo `0x4A` (no `0`).
4. **La experiencia se cuenta igual. El premio, con la misma fórmula y otra tabla.** La tabla de Platino va por número de clase directamente (`sTrainerClassPrizeMul`) y la de HG/SS por pares clase-valor (`sPrizeMoneyTbl`). Las clases de entrenador son otras.
5. **Los datos de la ROM tienen el mismo formato y otro nombre.** Platino usa nombres (`/poketool/trainer/trdata.narc`…), no `a/0/x/y`. La tabla de salvajes cargada tiene otra forma: 12 huecos de hierba de 8 bytes, con la mañana por defecto y solo los huecos 2 y 3 cambiando de día y de noche.
6. **`EXP_SHARE`, `LEVEL_CAP` y las cuatro pantallas de `PLAYER_BATTLE` encuentran todas sus huellas en el trozo de combate de Platino** (el 16), con las mismas distancias. Capturar en los salvajes en pareja encuentra 2 de sus 3 funciones. La tercera (la tarea que captura) es la misma con un paso menos: no hay Concurso de Bichos.
7. **La memoria libre está sin confirmar.** Los montones fijos de Platino suman `0x11C00` bytes menos que los de HG/SS, pero cuánto queda libre depende de dónde acaba el programa, y eso solo se ve con la ROM.

## Fuentes y método

- **Código C actual** (los nombres de las funciones y las estructuras):
  - [pret/pokeplatinum](https://github.com/pret/pokeplatinum), commit `27d419a6588771fdef357c8129840139e7d052ab` (2026-12-19).
  - [pret/pokeheartgold](https://github.com/pret/pokeheartgold), commit `da82c9d3c31ead534cc587721d8ab383fc608006` (2026-12-18).
  - Clonados con `--depth 1` en una carpeta temporal.
- **Ensamblador completo** (para comparar instrucción a instrucción y probar las huellas):
  - pokeplatinum, commit `22aac73d2dbf4d6797b088eb6ef9655e12d96dd5` (2022-12-17): todo el juego en `asm/*.s`, con las direcciones del cartucho USA.
  - pokeheartgold, commit `63ba1a376357d513c4e7c11ea4af032178bca4bb` (2021-06-28): todo el juego en `asm/*.s`, con las direcciones de HeartGold USA.
  - Se descargaron como archivo de ese commit. Hoy los dos proyectos son C y ya no tienen ese ensamblador entero.
- **Cómo se probaron las huellas.** Se ensambló a mano cada instrucción Thumb de esos `.s` a sus 16 bits (`bl` y datos se dejan como comodín) y se buscó cada huella de ss-link como lo hace `CodeFinder.only`: tiene que salir exactamente una vez.
  - En el ensamblador de HG/SS salen todas como espera ss-link: una vez cada una, o dos en las que el código desempata. Eso valida el método.
  - Las comparaciones de código normalizan registros de saltos y direcciones de llamadas. «Igual» quiere decir mismas instrucciones.
- **Una ROM de Platino no se ha usado.** Las direcciones son las de la ROM USA de los desensamblados. Entre las dos revisiones USA de Platino solo cambia el trozo de la GTS (`platinum.us/sbins_rev0.sha1` y `sbins_rev1.sha1`, commit C). **Otros idiomas: sin confirmar.**
- Nombres: «HG» es pokeheartgold y «PT» es pokeplatinum. Las direcciones `sub_XXXXXXXX` y `ovNN_XXXXXXXX` son las de los desensamblados citados.

## Los trozos de código que se cargan

| Qué | HG/SS | Platino | Fuente (PT) |
| --- | --- | --- | --- |
| Combate (catch, reparto, tope, pantallas) | 12 (`0x022378C0`) | **16** (`0x0223B140`), `Overlay battle` | `platinum.us/main.lsf.in` |
| Mochila del combate (`ROOM`) | 8 (`0x0221BE20`) | **13** (`0x0221FC20`), `Overlay battle_sub_menus` (`battle_bag.c`) | ídem |
| Mapa | 1 (`0x021E5900`) | **5** (`0x021D0D80`) | ídem |
| Encuentros con salvajes | (en el 1/2) | **6**, `wild_encounters.c` | ídem |

Los números salen del orden de `Overlay` en `main.lsf.in`: `dummy1` es el 0, `overlay5` el 5, `battle_sub_menus` el 13 y `battle` el 16. Las direcciones de carga son las de las etiquetas del ensamblador de 2022. Las funciones fijas que usamos están todas por debajo de `0x02080000`, dentro de `CODE_PART` (`0x02000000` + `0x110000`).

## La tabla: cada función que hoy se busca por huella

«¿Igual?» es si el código parece el mismo. «¿Huella?» es si la huella de hoy la encuentra en Platino exactamente una vez (o con el desempate que ya hace `findBattleCode`).

### `duo-battle/functions.ts` (`PRINTS`, código fijo)

| ss-link | HG/SS | Platino | ¿Igual? | ¿Huella? |
| --- | --- | --- | --- | --- |
| `sendData` | `sub_02037030` | `CommSys_SendData` (`sub_020359DC`), `communication_system.c` | No: añade «o estoy a solas» (`CommSys_IsAlone`) tras la primera comprobación | **No** (`2800 d106 …` en vez de `2800 d102`) |
| `sendHuge` | `sub_02036FD8` | `CommSys_SendDataHuge` (`sub_0203597C`) | No, lo mismo | **No** |
| `sendDataServer` | `sub_02037108` | `CommSys_SendDataServer` (`sub_02035AC4`) | No, lo mismo | **No** |
| `sendHugeServer` | `sub_02037088` | `CommSys_SendDataHugeServer` (`sub_02035A3C`) | No, lo mismo | **No** |
| `netId` | `sub_0203769C` | `CommSys_CurNetId` (`sub_0203608C`) | No: si está a solas devuelve 0 | **No** |
| `connectedCount` | `sub_02037454` | `CommSys_ConnectedCount` (`sub_02035E18`) | Sí | Sí: sale 2 veces y desempata bien (la de `+10` llama a `isConnected`) |
| `isConnected` | `sub_020373B4` | `CommSys_IsPlayerConnected` (`sub_02035D78`) | Sí, salvo una posición de estructura (`0x6B6` → `0x6B7`) fuera de la huella | Sí |
| `sendRoom` | `sub_02037190` | `CommSys_SendRingRemainingSize` (`sub_02035B54`) | Sí | Sí |
| `packetSize` | `sub_020341DC` | `CommCmd_PacketSizeOf` (`sub_02032868`), `unk_02032798.c` | Sí | Sí |
| `hasBuffer` | `sub_02034244` | `sub_020328D0` | Sí | Sí |
| `buffer` | `sub_02034280` | `sub_0203290C` | Sí | Sí |
| `dispatch` | `sub_02034170` | `CommCmd_Callback` (`sub_020327FC`) | Sí | Sí. El puntero de `+24` es `sCommCmdManager` (`0x021C07B0`) |
| `freeCommands` | `sub_02034154` | `sub_020327E0` | Sí | Sí: sale 2 veces y desempata bien por ese puntero |
| `syncInit` | `sub_020379A0` | `CommTool_Init` (`sub_020363E8`), `unk_020363E8.c` | No: la estructura mide `0x263` (HG `0x264`) y escribe una marca menos | **No** |
| `syncFree` | `sub_020379F8` | `CommTool_Delete` (`sub_02036438`) | Sí | Sí. Su desempate usa el puntero de `syncInit` (`sCommTool`, `0x021C07D0`, el mismo en las dos) |
| `syncUpdate` | `sub_02037ADC` | `sub_0203650C` | No: solo manda el 16 pendiente. El 17 lo manda el anfitrión directamente en `CommCmd_16`, sin reintento | **No** |
| `startTask` | `SysTask_CreateOnMainQueue` (`sub_0200E320`) | `sub_0200D9E8` | Sí | Sí |
| `createHeap` | `Heap_CreateAtEnd` (`sub_0201A91C`) | `sub_02017FD4` | Sí | Sí |
| `destroyHeap` | `Heap_Destroy` (`sub_0201A9C4`) | `sub_0201807C` | Sí | Sí |
| `newSetup` | `BattleSetup_New` (`sub_020518D8`) | `FieldBattleDTO_New` (`sub_02051D8C`), `field_battle_data_transfer.c` | No: mide `0x1C8` (HG `0x1D4`) e inicializa en otro orden | **No** (`2172` y `2272` en vez de `2175` y `2275`) |
| `fillLinkSetup` | `sub_020522F0` | `FieldBattleDTO_InitWithPartyOrderFromSave` (`sub_020526CC`) | Sí | Sí |
| `loadTrainers` | `EnemyTrainerSet_Init` (`sub_020733C0`) | `Trainer_Encounter` (`sub_02079170`), `trainer_data.c` | Casi: otro archivo de nombres (`0x1A`, HG `0x1B`) y otra clase de rival (`0x3F`, HG `0x17`) | **No** (`211a` en vez de `211b`) |
| `allySide` | `BattleSetup_SetAllySideBattlersToPlayer` (`sub_02052580`) | `FieldBattleDTO_CopyPlayerInfoToTrainerData` (`sub_02052894`) | Sí | Sí |
| `transition` | `BattleSetup_GetWildTransitionEffect` (`sub_020517E8`) | `EncEffects_CutInEffect` (`sub_02051C00`), `enc_effects.c` | Misma forma. Detrás no va `movs r0,#1; bx lr`, sino `EncEffects_BGM` con la misma forma | **No** |
| `music` | `BattleSetup_GetWildBattleMusic` (`sub_020517FC`) | `EncEffects_BGM` (`sub_02051C10`) | No: en HG cambia la música según la radio; en Platino son 8 bytes iguales a los de `EncEffects_CutInEffect` salvo la llamada | **No** |
| `newEncounter` | `Encounter_New` (`sub_020506BC`) | `NewEncounter` (`sub_02050ACC`), `encounter.c` | Sí | Sí |
| `freeEncounter` | `Encounter_Delete` (`sub_020506E0`) | `FreeEncounter` (`sub_02050AF0`) | Sí | Sí: sale 2 veces y desempata bien (`FieldTask_Encounter` llama a esta y no a `FreeWildEncounter`, `sub_02050DFC`) |
| `encounterTask` | `Task_StartEncounter` (`sub_02050738`) | `FieldTask_Encounter` (`sub_02050B30`) | No: mismos pasos (el 3, tras el combate), con la tele, el diario y los récords | **No** (registros cambiados) |
| `callEncounter` | `CallTask_StartEncounter` (`sub_0205085C`) | `StartEncounter` (`sub_02050C4C`) | Sí | Sí: en Platino sale una vez. El literal de `+18` es `FieldTask_Encounter` |
| `battleTask` | `Task_StartBattle` (`sub_02050660`) | `FieldTask_RunBattle` (`sub_02050A74`) | Una llamada menos (el sonido del mapa), fuera de la huella | Sí |
| `createFieldTask` | `FieldSystem_CreateTask` (`sub_020504F0`) | `FieldSystem_CreateTask` (`sub_02050904`) | Sí | Sí |
| `jumpTask` | `TaskManager_Jump` (`sub_02050510`) | `FieldTask_InitJump` (`sub_02050924`) | Sí | Sí |
| `blackout` | `Task_Blackout` (`sub_02052858`) | `FieldTask_BlackOutFromBattle` (`sub_02052B2C`) | El principio sí. El cuerpo cambia (un paso más, otras variables) | Sí |
| `getMon` / `setMon` | `GetMonData` / `SetMonData` | `Pokemon_GetValue` (`sub_02074470`) / `Pokemon_SetValue` (`sub_02074B30`) | Sí | Sí |
| `tryLevelUp` | `Pokemon_TryLevelUp` (`sub_02070DB4`) | `sub_02076B14` | Sí | Sí |
| `calcStats` | `CalcMonLevelAndStats` (`sub_0206E250`) | `Pokemon_CalcLevelAndStats` (`sub_0207418C`) | Sí | Sí |
| `learnMove` | `MonTryLearnMoveOnLevelUp` (`sub_02071534`) | `sub_0207727C` | Sí | Sí |
| `setMove` | `MonSetMoveInSlot_ResetPpUp` (`sub_020714B0`) | `sub_020771F8` | Sí | Sí |
| `copyParty` | `Party_Copy` (`sub_020748B8`) | `Party_Copy` (`sub_0207A21C`), `party.c` | No: copia `0x590` bytes (HG `0x5B0`: Platino no tiene los zumos de Bonguri) | **No** (`22b2` en vez de `22b6`) |
| `createTrainerMon` | `sub_0206E21C` | `sub_02074158` | Sí | Sí |
| `initMoves` | `sub_020712D8` | `sub_02077020` | Sí | Sí |
| `levelExp` | `GetMonExpBySpeciesAndLevel` (`sub_0206FD00`) | `Pokemon_GetSpeciesBaseExpAt` (`sub_02075AD0`) | Sí | Sí |
| `FRONTIER_CHECK` | `BattleSystem_IsInFrontier` (`ov12_0226ADC4`) | **No existe.** `battle_subscreen.c` mira `BattleSystem_GetBattleType(…) & BATTLE_TYPE_FRONTIER` en línea, en 7 sitios (líneas 1071, 1083, 1116, 1126, 1173, 3314 y 3323) | — | **No** |

### Los salvajes en pareja (`WILD_PRINTS`)

| ss-link | HG/SS | Platino | ¿Igual? | ¿Huella? |
| --- | --- | --- | --- | --- |
| `wildTask` | `Task_WildEncounter` (`sub_02050C18`) | `FieldTask_WildEncounter` (`sub_02050EE0`), `encounter.c` | No: 7 pasos (0 a 6) por el Pokéradar; HG tiene 6. El paso 3 (tras el combate) es el mismo | **No** (`2806 d900 e0b7` en vez de `2805 d870`) |
| `walkEncounter` | `sub_02050B08` | `Encounter_NewVsWild` (`sub_02050E10`) | No: sin Concurso de Bichos, y calcula la entrada y la música dentro. El literal de la tarea del salvaje está en `+0x64` (HG `+0x70`) | **No** |
| `createMon` | `CreateMonWithNature` (`sub_0206E108`) | `sub_02074044` | Sí | Sí |
| `roamers` | `Save_Roamers_Get` (`sub_0202D9C4`): parte 21 de la partida | `sub_0202CA1C`: **parte 21 de Platino, que es el estuche de sellos** (`SAVE_TABLE_ENTRY_SEAL_CASE`, `include/constants/savedata/save_table.h`) | La función sí; lo que devuelve no | **Falso positivo** |

En Platino, los pasos del Repelente están en `SpecialEncounter.repelSteps` (`include/struct_defs/special_encounter.h`):

- La parte de la partida es la 25, `SAVE_TABLE_ENTRY_ENCOUNTERS`.
- La pide `SaveData_GetSpecialEncounters` (`sub_0202D834`: `movs r1, #0x19`).
- La posición es `+0x14F`, la que lee `sub_0202D9CC`. La de HG/SS es `+0x65` de los errantes.

### Capturar (`catch.ts`, trozo 12 → 16, y mochila 8 → 13)

| ss-link | HG/SS | Platino | ¿Huella? | Sitios |
| --- | --- | --- | --- | --- |
| `selection` | `BattleControllerPlayer_SelectionScreenInput` (`ov12_02248848`) | `ov16_0224BB28` (`battle_controller_player.c`) | Sí | Mismos bytes en otro sitio: `bagBlock` `+0x378` (HG `+0x398`), `bagResult` `+0x5C0` (`+0x5E2`), `targetMenu` `+0x53C` (`+0x55C`, llama a `ov16_022657AC`) |
| `itemInput` | `BattleControllerPlayer_ItemInput` (`ov12_0224AAF0`) | `ov16_0224DDA8` | Sí | `aim` `+0x14` igual (`ov16_02257028`) |
| `getPokemon` | `Task_GetPokemon` (`ov12_022465A8`) | `BattleScript_CatchMonTask` (`ov16_02249B80`), `battle_script.c` | **No**: el último paso es el 32 (`2820`; HG `2821`) | `battler` `+0x2E` igual; `start` `+0x8C`; `caught` `+0x30E`; `freeTail` `+0xB3A`; `exit` `+0xB96`; `deleteBall` `+0x47C`; `memoInBattle` `+0x868`; `partyAdd` `+0x88C`; `findBox` `+0x8E2`; `placeInBox` `+0x934`; `dexCaughtInBattle` `+0x85E`. Bytes de cada sitio iguales |
| `FOLLOW.memo` | `memoInBattle` `+0x50` → `sub_020720FC` | `+0x4E` → `sub_02077E64` | — | En lugar de una llamada, Platino lee el dato 155 (la Ball) con `Pokemon_GetValue` |
| `FOLLOW.caughtFlag` / `seenFlag` | `+0x38` / `−0x26` | iguales: `sub_0202736C` / `sub_020272A4` | — | `ov16_0223F9A0` es igual que `ov12_0223C2F0` |
| `ROOM` | `ov08_02222B8C` `+0x19A` | `ov13_02226A5C` `+0x19A` | Sí | La llamada a contar el equipo sigue en `+0x14` |

**Los pasos de la tarea que captura:**

- En HG/SS (`hg/src/battle/battle_command.c`, el `enum` antes de `Task_GetPokemon`) hay 34. Los dos últimos, `STATE_GET_POKEMON_DONE_BREAK_OUT` y `STATE_GET_POKEMON_DONE_CAUGHT`, son el 32 y el 33 (`GETTER_GOES_ON` y `GETTER_CAUGHT`).
- En Platino (`pt/src/battle/battle_script.c`, `enum CatchMonTaskState`) hay 33. Esos dos pasos son el **31** (`SEQ_CATCH_MON_DONE_POKEMON_BROKE_FREE`) y el **32** (`SEQ_CATCH_MON_DONE`).
- Falta el paso de guardar el Pokémon del Concurso de Bichos.
- `BattleScriptTaskData` tiene la misma forma que `GetterWork`: `ctx` `+4`, la Ball `+8`, el tipo `+0x24`, el paso `+0x28`, el objeto `+0x2C` y los datos desde `+0x30`.

### La experiencia del resto del equipo y el tope (`exp-share/`, trozo 16)

| ss-link | HG/SS | Platino | ¿Igual? | ¿Huella? |
| --- | --- | --- | --- | --- |
| `scan`, `total` | `Task_GetExp` (`ov12_02245898` `+0x66`, `+0x1A4`) | `BattleScript_GetExpTask` (`ov16_02248E74`), mismas distancias | Casi (otro número de mensaje, una llamada menos, otros datos de una animación) | Sí |
| `count` | `BtlCmd_CalcExpGain` (`ov12_0223E6A0` `+0xAE`) | `ov16_02241D34` `+0xAE` | Sí | Sí |
| `GATE`, `SUM` (`cap.ts`) | `ov12_02245898` `+0x18A`, `+0x24C` | `ov16_02248E74` `+0x18A`, `+0x24C` | Sí. Entre los dos hay `0xC2`, como pide `findCap` | Sí |

### Las pantallas del reto entre jugadores (`player-screens.ts`, trozo 16)

Las cinco huellas salen una vez y en el mismo orden: `ov16_0223D800` `+0x28`, `ov16_0223D98C` `+0x10` y `ov16_0223DB1C` `+0xA`, `+0x56` y `+0xDE`. Las tres comprobaciones extra también se cumplen:

- `a+24` y `b+24` llaman a `sub_02039794` y les sigue `2000 bd38` / `2000 bdf8`.
- `c+32` llama a `sub_0203608C`.
- Los saltos caben: `enter` 20 y `exit` −95, como en HG.

## Los tipos de combate y las marcas

Mismos bits para lo que usamos (`hg/include/constants/battle.h`, `pt/include/constants/battle.h`):

| Bit | HG/SS | Platino |
| --- | --- | --- |
| `0x01`, `0x02`, `0x04` | `TRAINER`, `DOUBLES`, `LINK` | iguales |
| `0x08` | `MULTI` | `2vs2` (el mismo significado: un combatiente distinto en cada hueco) |
| `0x10`, `0x20`, `0x40`, `0x80` | `TAG`, `SAFARI`, `AI`, `FRONTIER` | iguales |
| `0x100`, `0x200`, `0x400` | `ROAMER`, `PAL_PARK`, `TUTORIAL` | iguales (`CATCH_TUTORIAL`) |
| `0x800` | `CAN_LOSE` | no existe |
| `0x1000` | `BUG_CONTEST` | no existe |
| `0x2000` | `TRAINER_HOUSE` (lo mira `IsInFrontier`) | no existe |

- **`DUO_TYPE` (`0x8F`) existe en Platino:** es el combate wifi en pareja de la Torre (`Encounter_NewVsWiFi`, `encounter.c`: `BATTLE_TYPE_FRONTIER_LINK | BATTLE_TYPE_TRAINER_DOUBLES | BATTLE_TYPE_2vs2`). `COMPANION_TYPE` (`0x4B`) es `BATTLE_TYPE_TRAINER_WITH_AI_PARTNER`. El doble salvaje con acompañante es `BATTLE_TYPE_AI_PARTNER` (`0x4A`).
- **Los resultados tienen los mismos números:**
  - Valores: 1 ganar, 2 perder, 3 empate, 4 capturado, 5 huir, 6 huye el rival. HG `BATTLE_OUTCOME_*`, PT `BATTLE_RESULT_*`.
  - `TRY_FLEE` es `0x80` en los dos.
  - «Ganar» es lo mismo: HG `IsBattleResultWin` y PT `CheckPlayerWonBattle` (`field_battle_data_transfer.c`) solo cuentan como no ganar el 2 y el 3.
- **El modo de 4 combatientes** (`+0x1B2`) es `recordingType` en Platino, con los mismos valores: 0 individual, 7 doble y 14 de 2 contra 2 (`sub_020516C8`, `encounter.c`).

## La tabla de paquetes

| Tipo | Qué es | HG/SS: `_020FFE30` (`asm/unk_02074E5C.s`, `sub_02074E5C`) | Platino: `Unk_020F099C` (`src/unk_0207A6DC.c`, `sub_0207A6DC`) |
| --- | --- | --- | --- |
| 16, 17, 18 | Esperar a todos (comunes) | `sub_02037A24`, `AAC`, `A98` | `CommCmd_16`, `17`, `18` (`unk_020363E8.c`), tamaños 1, 1 y 2 |
| 22 | Fin del combate | variable | variable (`CommPacketSizeOf_Variable`) |
| 23 | Órdenes del turno | variable | variable |
| 24 | — | 4 | 4 |
| 25 | Ficha | `PlayerProfile_sizeof` | `TrainerInfo_Size` (32 en los dos) |
| 26, 29, 30 | Entrenador | `0x34` | `sizeof(Trainer)` (`0x34`) |
| 27, 31, 32 | Equipo | tamaño del equipo | `Party_SaveSize` (`0x590`) |
| 28 | Grito de Chatot | 1000 | 1000 |
| 33 | — | 136 | 136 |

- Las dos tablas tienen 12 tipos (22 a 33) en el mismo orden, y las dos se instalan al empezar el combate salvo con la marca `0x10` de grabación.
- El «todo libre» que espera el combate es 264 en los dos (`unk_0207A6DC.c`, diez `CommSys_SendRingRemainingSize() != 264`).

## El orden del montaje

Cada paso de `Duel` tiene su equivalente en Platino con los mismos datos:

1. **Retener.**
   - Los combates de la historia pasan por `StartEncounter` (`sub_02050C4C`), que crea la tarea `FieldTask_Encounter`.
   - Los salvajes de andar pasan por `Encounter_NewVsWild` (`sub_02050E10`), que crea `FieldTask_WildEncounter`.
   - Cada una guarda su paso en el mismo sitio: `FieldTask` +8 (la tarea de historia) y `WildEncounter` +0 (el salvaje).
   - La tarea del mapa tiene la misma forma que la de HG/SS (`FieldTask`, `include/field_task.h`: función `+4`, paso `+8`, datos `+12`).
2. **El compañero.**
   - El combate se crea con `FieldBattleDTO_New(11, tipo)`, que es el montón `HEAP_ID_FIELD2` (11 en los dos).
   - Se rellena con `FieldBattleDTO_InitWithPartyOrderFromSave`. Si los huecos son todo ceros, copia el equipo entero, como HG.
   - Los entrenadores salen de `Trainer_Encounter(dto, partida, 11)`, y la entrada y la música de `EncEffects_CutInEffect` y `EncEffects_BGM`, que reciben el combate.
   - El encuentro sale de `NewEncounter(dto, entrada, música, NULL)`.
3. **Ambos.** Los dos del lado propio con el aspecto del jugador: `FieldBattleDTO_CopyPlayerInfoToTrainerData`.
4. **Conectar.**
   - El montón 15 (`HEAP_ID_COMMUNICATION`) se crea dentro del 3 (`HEAP_ID_APPLICATION`) con `0x7080` bytes: Platino lo hace igual en `comm_manager.c`, líneas 351, 375, 465 y 656.
   - Después, `CommTool_Init(15)`.
5. **Convertir.** Las posiciones van en `+0x1A0` (`linkPlayerPositions`), el lado en `+0x1B0` (`networkID`) y el modo en `+0x1B2` (`recordingType`), como en HG/SS.
6. **Repartir.** En el paso 3 de la tarea, con las funciones de Pokémon iguales.
7. **Soltar.** `sub_020327E0`, `CommTool_Delete` y `Heap_Destroy(15)`.

Hay dos diferencias de comportamiento, las dos **sin confirmar** con el juego:

- Platino manda el «todos han llegado» (17) dentro del manejador del 16 y no lo reintenta en `sub_0203650C`, como hace HG/SS en `sub_02037ADC`.
- Las funciones de mandar de Platino también se dan por buenas «a solas» (`CommSys_IsAlone`). Como se sustituyen enteras, no cambia lo que contesta nuestro código.

## Estructuras y posiciones que usa el motor

| Lo que usa ss-link | HG/SS | Platino | Fuente (PT) |
| --- | --- | --- | --- |
| `BattleSystem`: tipo, contexto, equipos, entrenadores | `+0x2C`, `+0x30`, `+0x68`, `+0xAC` | iguales | `include/struct_defs/battle_system.h` |
| `BattleSystem` `+0x23FC`, `+0x2420`, `+0x2445` (`duel.ts`, `endContest`) | — | mismas constantes en las mismas funciones del combate | ensamblador 2022 (`ov16_0223BCB4`, `ov16_0223F438`…) |
| `BattleContext`: atacante `+0x64`, blanco `+0x6C`, `selected` `+0x219C`, órdenes `+0x21A8`, PS `+0x2D8C`, `BattleMon` `0xC0` | — | iguales. Las constantes `0x219C`, `0x21A8`, `0x2D8C`, `0x2D4C` y `0x3108` aparecen casi las mismas veces en los dos trozos (77/74, 30/29, 147/147, 56/56 y 29/29) | `include/battle/battle_context.h` |
| Combate (`SETUP`): tipo `0`, equipos `+4`, resultado `+0x14`, entrenadores `+0x18`/`+0x28`, fichas `+0xF8`, mochila `+0x108`, cajas `+0x114`, subidas `+0x178` | — | iguales | `include/field_battle_data_transfer.h` (`FieldBattleDTO`) |
| `SETUP.scene` (fondo y suelo) | `+0x14C` / `+0x150` | **`+0x150` / `+0x154`** (en `+0x14C` está `palPad`) | ídem |
| `SETUP.outOfBall` | `+0x1CC` (`unk1CC`) | **no existe** | ídem |
| `SETUP_SIZE` | `0x1D4` | **`0x1C8`** | ídem |
| Entrenador: clase `+1`, doble `+0x10`, nombre `+0x14`, tamaño `0x34` | — | iguales (`TrainerHeader` + nombre + dos frases) | `include/struct_defs/trainer.h`, `trainer_data.h` |
| Ficha: ID `+16`, dinero `+20`, idioma `+25`, 32 bytes | — | iguales | `include/trainer_info.h` |
| Equipo: capacidad `+0`, número `+4`, Pokémon `+8` de 236 | — | iguales. El equipo entero mide `0x590` (HG `0x5B0`) | `include/party.h` |
| Datos de Pokémon (`MON_DATA_*`): 5, 7, 8, 13–18, 112, 153, 155, 158, 161 y 163 | — | iguales | `generated/pokemon_data_params.txt` |
| Encuentro: combate `+0x10`. Salvaje: paso `+0`, entrada `+4`, música `+8` | — | iguales | `src/encounter.c` (`Encounter`, `WildEncounter`) |
| Mapa (`FieldSystem`): partida `+0xC`, tarea `+0x10`, datos `+0x14` | — | iguales | `include/field/field_system.h` |
| Tabla de salvajes cargada | datos `+0x920` | `MapHeaderData` `+0x920` (`0x20` + `0x800` + `0x100`), **con otra forma** | `include/map_header_data.h`, `include/struct_defs/wild_encounters.h` |
| Posiciones de la partida (ficha, mochila, Balls, marcas) | `0x74`, `0x654`… | otras: las da `docs/research/platino-historia.md` (rama `research/platino-historia`) | — |

**La tabla de salvajes de Platino** (`WildEncounters`):

| Parte | Posición | Contenido |
| --- | --- | --- |
| Hierba | `+0x00` | tasa, y 12 huecos de 8 bytes (nivel `s8` y especie `int`) |
| Enjambre | `+0x64` | 2 especies |
| Día | `+0x6C` | 2 especies |
| Noche | `+0x74` | 2 especies |
| Pokéradar | `+0x7C` | 4 especies |
| Unown | `+0xA0` | tabla de formas |
| Cartuchos GBA | `+0xA4` | 5 × 2 especies |
| Surf | `+0xCC` | tasa y 5 huecos (nivel máx., nivel mín., especie) |
| Cañas | `+0x124`, `+0x150` y `+0x17C` | vieja, buena y súper, con la misma forma |

Cómo la usa `WildEncounters_TryWildEncounter` (`src/overlay006/wild_encounters.c`):

- La lista de hierba es la de la mañana. De día y al atardecer cambian solo los huecos 2 y 3; de noche y de madrugada, también (`WildEncounters_ReplaceTimedEncounters`).
- El enjambre cambia los huecos 0 y 1, el Jardín Trofeo el 6 y el 7, y los cartuchos de GBA el 8 y el 9. El Pokéradar cambia el 4, el 5, el 10 y el 11.
- Las probabilidades son las de HG/SS: 20, 20, 10, 10, 10, 10, 5, 5, 4, 4, 1, 1 en hierba y 60, 30, 5, 4, 1 en Surf.
- Las horas (`TimeOfDayForHour`, `src/rtc.c`): mañana de 4 a 9, día de 10 a 16, atardecer de 17 a 19, noche de 20 a 23 y madrugada de 0 a 3.

## Archivos de la ROM

| Qué | HG/SS (ss-link hoy) | Platino | Formato |
| --- | --- | --- | --- |
| Entrenadores | `a/0/5/5` | `/poketool/trainer/trdata.narc` | Igual: tipo `[0]`, clase `[1]`, cuántos `[3]` |
| Equipos | `a/0/5/6` | `/poketool/trainer/trpoke.narc` | Igual: nivel `+2`, especie `+4`, 8/10/16/18 bytes por Pokémon |
| Evoluciones | `a/0/3/4` | `/poketool/personal/evo.narc` | Igual: 7 × (método, dato, especie). Mismos números de método: 4 y del 8 al 14, 22 y 23 llevan nivel |
| Especies (experiencia, esfuerzo, curva) | `a/0/0/2` | `/poketool/personal/pl_personal.narc` | Igual: experiencia `[9]`, esfuerzo `[10..11]`, curva `[19]` |
| Curvas de experiencia | `a/0/0/3` | `/poketool/personal/pl_growtbl.narc` | **Sin confirmar** que cada curva mida lo mismo (ss-link pide 404 bytes) |
| Salvajes | (de la memoria) | `/fielddata/encountdata/pl_enc_data.narc` | Otra forma (arriba) |

- Fuentes: `platinum.us/filesys.csv`, `include/struct_defs/trainer_data.h`, `include/struct_defs/species.h` y `generated/evolution_methods.txt`.
- **La ROM de Platino lleva también los archivos de Diamante y Perla:** `personal.narc`, `growtbl.narc`, `d_enc_data.narc` y `p_enc_data.narc`.
- El código de Platino usa `PL_PERSONAL`, `PL_GROWTBL`, `EVO`, `TRDATA`, `TRPOKE` y `PL_ENC_DATA`. Lo dicen los `NARC_INDEX_*` que aparecen en `src/`.

## Experiencia y premio

**La experiencia es la misma fórmula.**

- `BtlCmd_CalcExpGain` (`battle_script.c`) da `base × nivel / 7`.
- Con Repartir Experiencia, la mitad entre los que lucharon y la mitad entre los que lo llevan, como mínimo 1.
- `BattleScript_GetExpTask` multiplica en este orden: Huevo Suerte ×1,5, entrenador ×1,5 y de otro entrenador ×1,5, o ×1,7 si es de otro idioma.
- El código de los dos juegos es igual: `ov12_0223E6A0` = `ov16_02241D34`, y `Task_GetExp` coincide al 99,5 %.
- Los objetos que cuentan tienen los mismos números en toda la 4.ª generación.

**El premio es la misma fórmula: nivel del último Pokémon × 4 × multiplicador × valor de la clase.**

- ×2 en un doble, salvo `TAG` o con acompañante, donde se suman los dos entrenadores.
- El multiplicador vale 2 con Moneda Amuleto o Incienso Duplo (`battle_lib.c`, línea 4128).
- Fuentes: PT `BattleScript_CalcPrizeMoney` y `BtlCmd_PayPrizeMoney`; HG `CalcPrizeMoney` (`battle_command.c`).
- Lo que cambia:
  - **HG/SS** busca la clase en `sPrizeMoneyTbl[0x81][2]` (pares clase-valor) y, si no está, usa la tercera fila.
  - **Platino** lee `sTrainerClassPrizeMul[clase]` directamente, sin otra fila de reserva (`include/data/trainer_class_prize_mul.h`).
  - Las clases de entrenador de Platino son otras (`generated/trainer_classes.txt`): la tabla `BY_CLASS` de `prize.ts` es de HG/SS.
- No existe el ahorro de mamá (`sub_0205230C` de HG).

## La Liga, los jefes y el tope de nivel (datos de Platino)

- **Los miembros de la Liga** (número de entrenador = línea − 1 de `generated/trainers.txt`):

  | Miembro | Normal | Revancha |
  | --- | --- | --- |
  | Alecrán (Aaron) | 261 | 866 |
  | Gaia (Bertha) | 262 | 867 |
  | Fausto (Flint) | 263 | 868 |
  | Delos (Lucian) | 264 | 869 |
  | Cintia (Cynthia) | 267 | 870 |

  Fausto tiene además el 922, el del Área Lucha, que no es de la Liga.
- **Las marcas de vencido** son `FLAG_DEFEATED_AARON` a `FLAG_DEFEATED_LUCIAN`: 176 a 179 (`0xB0`–`0xB3`), calculadas con el `enum` de `generated/vars_flags.txt`. Cada sala las mira con `GoToIfSet` (`res/field/maps/pokemon_league_aaron_room/scripts.s`).
- **La partida ha ganado la Liga:** `FLAG_GAME_COMPLETED` = 2404, el mismo número que `FLAG_GAME_CLEAR` de HG/SS.
- **Los mapas** (`generated/map_headers.txt`, línea − 1): 172 `POKEMON_LEAGUE`, salas y ascensores del 176 al 185, y Salón de la Fama 187.
- **Los acompañantes de zona** los ponen los guiones de `eterna_forest`, `wayward_cave_1f`, `iron_island_b2f_left_room`, `stark_mountain_room_2` y `victory_road_1f_room_2` (`res/field/maps/*/scripts.s`).
  - Con uno al lado (`SystemFlag_CheckHasPartner`) no salen errantes.
  - Los salvajes de andar se crean como `BATTLE_TYPE_AI_PARTNER` con el acompañante en el hueco 2 (`wild_encounters.c`, `WildEncounters_TryWildEncounter`).
  - Al acabar, el equipo se cura (`FieldTask_Encounter`, paso 3).
- **`LEVEL_CAP`.**
  - Platino tiene 8 medallas: `TrainerInfo.badgeMask` es un `u8`.
  - El nivel máximo de cada líder (`res/trainers/data/leader_*.json`): Roco 14, Gardenia 22, Fantina 26, Brega 32, Mananti 37, Acerón 41, Inverna 44 y Lectro 50.
  - La Liga: Alecrán 53, Gaia 55, Fausto 57, Delos 59 y Cintia 62.
- **La dificultad** (`difficulty.ts`) usa números de entrenador de HG/SS. Los de Platino están en `generated/trainers.txt` y `res/trainers/data/`.

## La memoria libre

- ss-link pone su código al final de la memoria que el juego declara libre (`OS_GetMainArenaLo/Hi`, en `0x023FFDA0` y `0x023FFDC4`, `game-call.ts`). Esas direcciones son del SDK de Nintendo, no de cada juego. **Sin confirmar** en Platino.
- Hoy necesita `0x100` (`GameCaller`) + `0x7000` (combates) + `0x80` (reparto) + lo del Pokémon que sigue + `0x820` (tope).
- **Los montones fijos que reparte el juego al arrancar:**
  - Platino: `0xD200` + `0x20E00` + `0x10` + `0x10D800` = `0x13BE10` (`src/system.c`, `sHeapInitParams`; tamaños en `include/constants/heap.h`).
  - HG/SS: `0xD200` + `0x23600` + `0x10` + `0x11D000` = `0x14DA10` (`src/system.c`, `sDefaultHeapSpec`).
  - Platino reserva `0x11C00` bytes (72 KiB) menos.
- **Lo que queda libre de verdad está sin confirmar:** depende de dónde acaba el programa con su trozo más largo, y eso solo se mide con la ROM o el juego en marcha.
- En Platino no existe el Pokémon que sigue al jugador. Su bloque no hace falta allí.

## Lo que queda sin confirmar

- Todas las direcciones son de Platino USA. **Otros idiomas**, y el comportamiento del código con el emulador, están sin probar.
- Cuánta memoria queda libre (`OS_GetMainArenaLo/Hi`).
- Que el «todos han llegado» de Platino, sin reintento, se comporte con nuestra cola como el de HG/SS.
- Qué hace retener o soltar un encuentro con el Pokéradar activo. La tarea del salvaje de Platino arregla la cadena en sus pasos 5 y 6; soltar el encuentro entero se los salta.
- Cuánto mide cada curva de `pl_growtbl.narc`.
- Las posiciones de la partida en memoria: las propone `docs/research/platino-historia.md` y ella misma pide comprobarlas con una partida real.

## Lo que impediría hacer algo que HG/SS ya hace, tal como está hecho

1. **Quitar el fondo de la Frontera de la pantalla táctil** (ADR 0038). En Platino no hay una función `IsInFrontier`: son 7 comprobaciones en línea en `battle_subscreen.c`.
2. **Mirar el Repelente** (ADR 0050). La huella `roamers` encuentra en Platino otra función (el estuche de sellos). El dato está en `SpecialEncounter` `+0x14F`.
3. **El fondo del combate, la copia para deshacer y el acompañante** (ADR 0038, 0057).
   - `SETUP.scene` está 4 bytes más adelante.
   - `SETUP_SIZE` mide 12 bytes menos: la copia de `0x1D4` lee y, al deshacer, escribe 12 bytes de después.
   - `SETUP.outOfBall` (`+0x1CC`) cae fuera del combate.
4. **Los acompañantes.** En HG/SS son dos combates sueltos (Lance y el rival). En Platino hay cinco acompañantes de zona, con todos los combates de entrenador de tipo `COMPANION_TYPE` y todos los salvajes dobles `0x4A`, que hoy no se retienen porque `wild` solo retiene el tipo 0.
5. **Copiar el equipo con la huella de hoy:** `Party_Copy` copia `0x590` bytes, no `0x5B0`.
6. **El segundo salvaje** (`wild.ts`). La tabla cargada tiene otra forma y otra regla de horas.
7. **El premio** (`prize.ts`). Otra tabla, indexada por clase, con otras clases.
8. **Capturar en la última captura del retado.** Los pasos finales son el 31 y el 32, no el 32 y el 33. La llamada que se sigue en `memoInBattle` está en `+0x4E`, no en `+0x50`.
