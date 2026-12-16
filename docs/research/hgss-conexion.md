# Intercambios, combates por conexión y dobles contra salvajes en HG/SS

- Fecha: 2026-12-16
- Ticket: #47 (mapa #45)
- Fuentes: el desensamblado [pret/pokeheartgold](https://github.com/pret/pokeheartgold) en el commit `cc6319b4efcdd98a80d9e13f38849f9e1150dacb` (versión HeartGold US), y el código y los ADR de ss-link en `main` (`3ee8071`).
- Solo hechos, sin diseño. No se ha ejecutado el juego: lo que dice «sin probar» no se ha comprobado con la ROM.

Los nombres de función son los de pret. Muchos aún son `sub_XXXXXXXX` (la dirección en HeartGold US) o `ovNN_XXXXXXXX` (dentro del overlay NN). Lo que pret tiene en ensamblador (`asm/…`) se ha leído instrucción a instrucción; lo que tiene en C (`src/…`), en C.

## Resumen

- **Intercambios:** solo en la **Sala Unión** (`scr_seq_0957_UNION.s`, `ScrCmd_161` → `CallTask_WirelessTrade`) y en el Club Wi-Fi. No hay mostrador de intercambio en el Club de Comunicación. Son dos pantallas: la de elegir (overlay 65), que hace el cambio y guarda en las dos consolas a la vez, y la animación (overlay 71). Después, `Task_WirelessTrade` mira si el recibido evoluciona por intercambio y, si lo hace, escribe el evolucionado en el equipo.
- **Combate 1 contra 1 por conexión:** el mismo montaje que ya usa ss-link (`BattleSetup_New` + `sub_020522F0`), con el tipo `BATTLE_TYPE_TRAINER | BATTLE_TYPE_LINK`. Al acabar, el juego **solo copia la Pokédex** a la partida (`sub_02052444`). No da experiencia ni premio, y el equipo guardado no cambia. Se puede fijar el nivel: `BattleSetup_InitForFixedLevelFacility` pone a todos a un nivel dado. El Coliseo, en «Combate plano», solo baja a 50 a los que pasan de 50.
- **Dobles contra salvajes:** el código está (de Diamante/Perla/Platino: salvajes dobles con un acompañante controlado por la máquina), pero **HG/SS nunca lo activa**. No hay hierba doble. Ningún camino del juego monta un combate por conexión contra salvajes. En el modo por conexión **la mochila está bloqueada**, así que no se pueden lanzar Poké Balls. Tampoco se apunta nada en la Pokédex.
- **Huellas:** las funciones de campo (intercambio, montaje del combate, encuentros) están en el código fijo, donde busca `CodeFinder`. Las pantallas (overlays 65 y 71), el combate (overlay 12), la mochila de combate (overlay 8) y la generación de salvajes (overlay 2) están en overlays: hay que buscarlas en la ROM (como `exp-share/code.ts`) o mientras están cargadas (como `FRONTIER_CHECK`). No se ha comprobado que ninguna huella nueva sea única.

## 1. Intercambios

### Dónde se intercambia

- **Sala Unión.** El guion `files/fielddata/script/scr_seq/scr_seq_0957_UNION.s` llama a `ScrCmd_161` (líneas 139 y 599), que en `src/scrcmd_c.c` es `CallTask_WirelessTrade(ctx->fieldSystem->taskman)`. Antes, el guion comprueba que el jugador tenga **al menos dos Pokémon que no sean huevo** (`PartyCountNotEgg`, `Compare VAR_SPECIAL_RESULT, 2`).
- **Club Wi-Fi.** `sub_02078834` (`asm/unk_02078834.s`) también llama a `CallTask_WirelessTrade`. Carga los overlays 44 y 91, y el overlay 44 (`src/overlay_44_*.c`) usa DWC (Wi-Fi). pret no la nombra.
- **No hay intercambio por cable en el Centro Pokémon** fuera de esas dos. El piso de arriba (`scr_seq_0004.s`, textos en `msg_0046`: «Pokémon Communication Club Colosseum») es solo para combatir.
- **Intercambios con personajes del juego** (`src/npc_trade.c`, overlay propio `npc_trade`, y `Task_NPCTrade` en `asm/unk_0206793C.s`): crean el Pokémon a partir de datos (`NPCTrade`, `include/npc_trade.h`). Lo ponen en el hueco con `NPCTrade_ReceiveMonToSlot`, que llama a `Party_SafeCopyMonToSlot_ResetAprijuiceModifiers` y a `UpdatePokedexWithReceivedSpecies`, y enseñan la misma animación (overlay 71). **No miran si evoluciona:** `Task_NPCTrade` no llama a `GetMonEvolution`.

### Cómo va un intercambio por conexión (`Task_WirelessTrade`, `src/launch_application.c`)

1. Sale del mapa (`CallTask_LeaveOverworld`), salvo por Wi-Fi (`sub_02039998`, que da cierto para los tipos de conexión Wi-Fi, 19 a 25, 29 y 33 a 36, según la tabla de `sub_02034044`).
2. Abre la pantalla de elegir, **overlay 65** (`WirelessTradeSelectMon_Init/Main/Exit`). Le pasa la partida, el equipo **de la partida** (`SaveArray_Party_Get`), la Pokédex, las estadísticas, la lista de amigos Wi-Fi y sitio para la ficha del otro y para los dos Pokémon.
3. Si se ha intercambiado (`unk24 != 0`), abre la **animación**, **overlay 71** (`TradeSequence_Init/Main/Exit`), con los dos `BoxPokemon`, la ficha del otro y un fondo según la hora (`TS_BG_DAY/EVENING/NIGHT`; por Wi-Fi, `TS_BG_UNK_3`).
4. **Evolución por intercambio:** `GetMonEvolution(NULL, recibido, EVOCTX_TRADE, objetoQueLleva, &condición)`. Si da una especie, `sub_02075A7C(...)` lanza la evolución (la misma función que después de un combate, con otro último parámetro: 4 aquí y 3 tras un combate, `src/battle/battle_022378C0.c`). Al acabar, `CopyPokemonToPokemon` escribe el evolucionado en `Party_GetMonByIndex(equipo, unk28)`, el hueco del intercambio.
5. Suma `SCORE_EVENT_LINK_TRADE` (y `GAME_STAT_UNK114` por Wi-Fi) y vuelve al paso 2: se puede seguir intercambiando.

### Qué hace el cambio en sí (`ov65_0221F5A0`, `asm/overlay_65.s`, llamada desde `ov65_0221F3B0`)

Recibe el equipo propio y el del otro, con el hueco de cada uno:

- Copia los dos Pokémon. Si el recibido es Arceus (`0x1ED`) y es de evento (`MON_DATA_FATEFUL_ENCOUNTER`, o lugar de captura 86), pone la variable `404C` (`Save_VarsFlags_SetVar404C`).
- En el recibido: `SetMonData(MON_DATA_GENDER, NULL)`. Si no es un huevo, **amistad a 70** (`MON_DATA_FRIENDSHIP`) y ánimo a 0 (`MON_DATA_MOOD`). Además `MonSetTrainerMemo(recibido, sub_02034818(miNúmero), 5, …)` y `Pokemon_RemoveCapsule`.
- Copia la ficha del otro (`sub_02034818(miNúmero ^ 1)`) a `partnerProfile`.
- Si ya no queda un Chatot en el equipo (`Party_HasMon(…, 0x1B9)`), borra su grito grabado (`Chatot_Invalidate`).
- `UpdatePokedexWithReceivedSpecies(partida, recibido)`.
- **Escribe el recibido en el hueco del equipo propio**, que es el de la partida, y el propio en la copia del equipo del otro.
- `Party_ResetMonAprijuiceModifiers` en los dos huecos y `GameStats_Inc(GAME_STAT_LOCAL_LINK_TRADES)`.

### Qué se escribe en la partida, y cuándo se guarda

- En memoria, directamente sobre la partida: el Pokémon del hueco, la Pokédex, las estadísticas, la variable `404C` y el grito de Chatot. Si evoluciona, también el evolucionado (paso 4).
- **Guarda en las dos consolas a la vez:** la pantalla de elegir (`ov65_0221C5E0`, overlay 65) llama a `sub_02039EB4` (`src/unk_02037C94.c`). Esta espera a la otra consola (`sub_02037AC0(111)` / `sub_02037B38(111)`), escribe la partida (`Save_PrepareForAsyncWrite` y `Save_WriteFileAsync`) y vuelve a esperar (`112`) antes de la segunda mitad. No se ha seguido en qué paso exacto de la pantalla ocurre respecto a la evolución.

### Lo que usa de la conexión

- Manda con **`sub_02037030`** y **`sub_02036FD8`**, que son `sendData` y `sendHuge` en `duo-battle/functions.ts` (la huella de `sendHuge` cuadra con `sub_02036FD8`). Usa `sub_020373B4` (`isConnected`), `sub_02037454` (`connectedCount`) y `sub_0203769C` (`netId`), que ss-link ya sustituye.
- Espera a la otra consola con `sub_02037AC0` / `sub_02037B38` (puntos `0x50`, `0x51`, `0x13`…, `src/unk_020379A0.h`), que ss-link **no** sustituye ni busca (busca `syncInit/syncFree/syncUpdate` = `sub_020379A0`, `…F8`, `sub_02037ADC`).
- La ficha del otro la lee con **`sub_02034818(número)`** (`asm/unk_02034354.s`), de la estructura de la conexión en `_021D4130`. **Devuelve NULL si esa estructura no existe.** ss-link no la busca ni la rellena.
- **Los números de tipo de paquete son de cada pantalla:** el intercambio manda el equipo entero (`0x590` = 1424 bytes) con el tipo `0x16` (22) y otros datos con `0x20` (32) y `0x1C` (28) (`ov65_0221DE64`, `ov65_0221DE8C`). En el combate, 22 es «se acabó» (0 bytes) y 32 es un equipo (`duo-battle/wire.ts`). `isSafe` está hecho para los del combate.

## 2. Combate 1 contra 1 por conexión

### Cómo lo monta el juego

| Dónde | Tipo de combate | Montaje | Al acabar |
|---|---|---|---|
| **Coliseo** (`scr_seq_0004.s` lleva a `MAP_WIFI_SINGLE_BATTLE_AREA`/`DIRECT2`, cuyo guion llama a `ScrCmd_284` → `sub_02058190` → `sub_0205876C`, en `asm/unk_02058034.s`) | Según el tipo de conexión (`sub_0203993C`): 5 = `TRAINER\|LINK` (individual, mixto, plano 1); 7 = `+DOUBLES` (doble y plano 2, tipos 2 y 38); `0xF` = `+MULTI` (tipos 4 y 5) | `sub_02051598` → `sub_020522F0` (o `sub_020515FC` → `sub_020520B0` con otro equipo), y `setup->unk1B2` = modo de reglas (`sub_02051474`: 0, 7 o 14, más el reglamento) | `sub_02051540` → `Task_020508B8` |
| **Sala Unión** (`ScrCmd_350`: elegir; `ScrCmd_230` → `CallTask_020508B8(…, 5)`) | `TRAINER\|LINK` | `sub_020522F0` con los huecos elegidos | `Task_020508B8` |
| **Club Wi-Fi** (`sub_02078834` → `CallTask_02050960(…, nivel, modo)`) | `TRAINER\|LINK` o `+DOUBLES` | `BattleSetup_InitForFixedLevelFacility(setup, mapa, nivel)`, con nivel 0, 50 o 100 | `Task_02050960` |

- `Task_020508B8` (`src/encounter.c`): sale del mapa, combate, `sub_0205087C(resultado)`, que apunta victoria o derrota en los datos de la conexión (`sub_02034AC0`), y `sub_02052444`. Suma `SCORE_EVENT_LINK_BATTLE` y vuelve al mapa.
- **`sub_02052444` solo copia la Pokédex** del combate a la partida (`src/battle/battle_setup.c`). El cierre normal, `sub_0205239C`, copia también la ficha (dinero), el equipo y la mochila. En un combate por conexión **la partida no recibe nada del equipo**: ni PS, ni PP, ni experiencia, ni niveles.
- En el combate (overlay 12), el tipo `LINK` hace que:
  - **no haya experiencia**: `BATTLE_TYPE_NO_EXP` incluye `LINK` y `FRONTIER` (`include/constants/battle.h`), y `BtlCmd_CalcExpGain` no la da (`src/battle/battle_command.c`);
  - **no haya premio ni pérdida de dinero**: los guiones `subscript_0004_BattleWin.s` y `subscript_0005_BattleLose.s` saltan a `BATTLE_SUBSCRIPT_LINK_WIN_LOSE` antes de `PayPrizeMoney`;
  - **no se pueda usar la mochila**: «Items can't be used here» (`msg_0197_00593`) en `BattleControllerPlayer_SelectionScreenInput` si el tipo tiene `LINK` o `FRONTIER`;
  - **no haya desobediencia** (`TryDisobedience`) **ni Pokérus** (`ov12_0224D504`);
  - **no se apunte nada en la Pokédex** (`BattleSystem_SetPokedexSeen/Caught`, `src/battle/battle_system.c`, si hay `LINK` o `FRONTIER`).

### Qué cambia respecto a lo que ya usa ss-link

- ss-link monta su combate con las mismas piezas: `BattleSetup_New` (`newSetup`) y `sub_020522F0` (`fillLinkSetup`) en `duo-battle/functions.ts`. El tipo es `DUO_TYPE = TRAINER | DOUBLES | LINK | MULTI | FRONTIER` (`program.ts`), el de «dos conectados contra dos entrenadores».
- **El bit `FRONTIER` es el que hace que el jugador 0 mande los rivales.** En `ov12_02239C28` (estado `BSTATE_LINK_MAIN` de `Battle_Run`, `asm/overlay_12_022378C0.s`, en `0x02239E0A`), si el tipo no tiene `FRONTIER` se salta el reparto. Si lo tiene, el jugador 0 manda los entrenadores (`0x1D`, `0x1E`, 0x34 bytes, `sub_02075350`) y los equipos rivales (`0x1F`, `0x20`, `sub_020753D4`), de `asm/unk_02074E5C.s`. En un 1 contra 1 corriente el rival es el otro jugador: cada uno manda lo suyo (`0x18`–`0x1C`, `0x21`).
- **Un 1 contra 1 es `TRAINER | LINK`**: sin `DOUBLES`, `MULTI` ni `FRONTIER`. Con `MULTI` (`0x8`), `BattleSetup_New` lee de la conexión el puesto de cada jugador (`unk_1A0`, `unk1B0`), y ss-link los pone a mano (`become` en `duel.ts`: `positions` y `side`).
- El guion de victoria (`subscript_0004_BattleWin.s`) trata el tipo exacto `DUO_TYPE` aparte: música de victoria y «Player beat X and Y», luego `SetLinkBattleResult`, y sin premio por `FRONTIER`. Un `TRAINER | LINK` va a `BATTLE_SUBSCRIPT_LINK_WIN_LOSE`.
- **Huir** con `LINK` (que está en `BATTLE_TYPE_NO_EXP`) siempre sale bien (`BattleTryRun`, `src/battle/overlay_12_0224E4FC.c`). Con `FRONTIER`, el juego pregunta antes «¿Abandonar el combate?» (`msg_0197_00955`, `SSI_STATE_11`).

### Fijar el nivel

- **`BattleSetup_InitForFixedLevelFacility(setup, mapa, nivel)`** (`src/battle/battle_setup.c`): copia cada Pokémon del equipo de la partida y, si `nivel != 0` y no tiene ese nivel, le pone la experiencia de ese nivel (`GetMonExpBySpeciesAndLevel`) y recalcula (`CalcMonLevelAndStats`). **Sube y baja.** Solo cambia la copia del combate.
- **Combate plano del Coliseo** (`msg_0046_00006`: «Flat Battle is for Pokémon over Lv. 50. All Pokémon will become Lv. 50»): en `sub_020520B0`, si el nivel pasa de 50 y el tipo de conexión (`sub_0203993C()`) es 37 o 38 (`COMM_TYPE_FLAT_BATTLE_1/2`), lo baja a 50. **Solo baja.** `sub_0203993C` lee `_021D4150->unk4E`, y devuelve 1 si `_021D4150` no existe.
- **El reglamento** (`LinkBattleRuleset`, `src/link_ruleset_data.c`) tiene un nivel máximo, pero **no cambia niveles**: deja elegir o no (`LinkBattleRuleset_CheckDexBasedRules`, `src/battle_regulation.c`). La Sala Unión pide dos Pokémon de nivel 30 o menos (`PartyCountMonsAtOrBelowLevel VAR_SPECIAL_RESULT, 30`).

### Dar experiencia o premio al acabar

- El juego no los da en este modo (ver arriba). ss-link ya los da en sus combates en pareja: la experiencia, con su propio código dentro del juego antes de que se miren las evoluciones (`program.ts`, `gains.ts`); el premio, con la tabla del juego (`prize.ts`, `sPrizeMoneyTbl` de `CalcPrizeMoney`).
- Las evoluciones tras un combate dependen de `setup->levelUpFlag` (`BattleSystem_CheckEvolution`, `src/battle/battle_system.c`). Solo miran el equipo `setup->party[0]` y solo si se ha ganado, capturado o huido. ss-link ya lo usa (`SETUP.levelUps = 0x178` en `program.ts`).

## 3. Dobles contra salvajes

### En el juego

- **El tipo existe:** `BATTLE_TYPE_DOUBLES | BATTLE_TYPE_MULTI | BATTLE_TYPE_AI` (`0x4A`), dos salvajes contra el jugador y un acompañante que lleva la máquina (`FieldSystem_PerformLandOrSurfEncounterCheck` y `FieldSystem_PerformSweetScentEncounterCheck`, en `src/field/encounter_check.c`, overlay 2). Se usa si `Save_VarsFlags_CheckHaveFollower`. Entonces pone `trainerId[BATTLER_PLAYER2]` = el acompañante (`Save_VarsFlags_GetFollowerTrainerNum`), carga su equipo (`EnemyTrainerSet_Init`) y genera dos salvajes de hierba (`FieldSystem_GenerateDoubleEncounter`: `BATTLER_ENEMY` y `BATTLER_ENEMY2`).
- **HG/SS nunca lo activa.** pret lo dice en `encounter_check.c` («This never happens in HGSS») y en `src/field/field_control.c`. Ningún guion usa `SetEscortMode` (la orden que pone la marca), y `Save_VarsFlags_SetFollowerTrainerNum` solo se llama con 0 (`FieldSystem_ClearFollowingTrainer`, `asm/unk_02067A60.s`).
- Con acompañante, **haciendo Surf** el código prepara el combate doble pero genera **un solo salvaje** y no carga al acompañante (`FieldSystem_GenerateSurfingEncounter` con `BATTLER_ENEMY`). Pescar, Golpe Roca y Cabezazo (`FieldSystem_PerformFishEncounterCheck`, `…RockSmash…`, `…Headbutt…`) no miran el acompañante: siempre un salvaje.
- **No hay hierba doble** ni otra forma de salvajes dobles: ningún otro `BattleSetup_New` de `src/` monta dos salvajes.
- **Capturar con dos salvajes delante no se puede:** con el tipo `0x4A` exacto, `BattleController_EmitShowBagMenu` (`src/battle/battle_controller.c`) marca `hasTwoOpponents` mientras estén los dos. La mochila de combate (`ov08_02222A78`, `asm/overlay_08.s`) contesta entonces `msg_0005_00044`: «It's no good! It's impossible to aim when there are two Pokémon!». Con uno solo, sí se puede.
- El acompañante tiene su trato: tras el combate se cura el equipo si hay acompañante (`Task_WildEncounter` y `Task_StartEncounter`), no se le aplica la desobediencia (`TryDisobedience`), la Pokédex se apunta con este tipo (`BattleSystem_SetPokedexSeen`) y cuenta como salvaje en las estadísticas (`sub_02051660`).

### Por dónde pasa un salvaje (comparado con la espera de ss-link)

- **Los salvajes de la hierba, el agua, la pesca y los errantes no pasan por `CallTask_StartEncounter`:** `sub_02050B08` y `FieldSystem_StartForcedWildBattle` (`src/encounter.c`) crean `Task_WildEncounter` (o la de Safari o Concurso) con `FieldSystem_CreateTask` o `TaskManager_Jump`. Los salvajes de guion (`SetupAndStartWildBattle`, `SetupAndStartFatefulWildBattle`) sí pasan por `CallTask_StartEncounter`.
- La espera de ss-link está en `CallTask_StartEncounter` (`callEncounter`/`encounterTaskAt` en `functions.ts`). Solo retiene tipos con `TRAINER` y sin bits fuera de `TRAINER | DOUBLES | TAG` (`NOT_OURS` en `program.ts`). Un salvaje (tipo 0) y el doble con acompañante (`0x4A`) no se retienen: lo comprueba `program.test.ts` («un salvaje no se retiene»).
- `Task_WildEncounter`, si se pierde, salta a `Task_Blackout`. Si no, cierra con `sub_02050724` → `sub_0205239C` (copia ficha, equipo, mochila y Pokédex a la partida).

### ¿Admite el modo por conexión dos salvajes contra dos jugadores?

Hechos (todos sin probar con el juego):

- **Ningún camino del juego lo monta:** todos los `BattleSetup_New` con `LINK` llevan también `TRAINER` (`CallTask_02050960`, `sub_0205876C`, `ScrCmd_230`).
- Los rivales solo viajan del jugador 0 al otro si el tipo lleva **`FRONTIER`** (ver la sección 2). Sin `FRONTIER`, el otro no recibe los salvajes.
- Con `LINK` o `FRONTIER`: **la mochila está bloqueada** (no hay Poké Balls), **no se apunta nada en la Pokédex** (ni visto ni capturado) y **no hay experiencia**.
- El guion de victoria comprueba **`TRAINER` antes que `LINK`**: un combate sin `TRAINER` va directo a `_PAY_DAY_PICKUP` (`GenerateEndOfBattleItem`, `AddPayDayMoney`) y no pasa por `BATTLE_SUBSCRIPT_LINK_WIN_LOSE` ni `SetLinkBattleResult` (`subscript_0004_BattleWin.s`).
- Una captura, cuando la hay, va al equipo del combate (`Party_AddMon`) o, si está lleno, **directamente a la caja del PC de la partida**: `setup->storagePC` es un puntero a `SaveArray_PCStorage_Get` (`BattleSystem_GetPcStorage`, estado `STATE_GET_POKEMON_STORE_MON` de `src/battle/battle_command.c`). La Pokédex de capturado la pone `BattleSystem_SetPokedexCaught`, que con `LINK`/`FRONTIER` no hace nada.

## 4. Reutilización: dónde están las funciones y si valen las huellas

`CodeFinder` (`code-finder.ts`) busca en `CODE_PART`, `0x02000000`–`0x02110000`: el código fijo (`Static main` en `main.lsf.in` de pret, cuyo último objeto empieza en `0x020FDB44`). Lo que está en un overlay solo aparece en memoria mientras está cargado. ss-link ya hace las dos cosas con el combate: `FRONTIER_CHECK` se busca al cargarse el código del combate (`functions.ts`), y la experiencia del resto del equipo busca sus puntos en el overlay 12 leído de la ROM (`exp-share/code.ts`, con `Overlay` de `@ss-link/system-nds`).

| Mecanismo | Función (pret) | Dónde vive | En `PRINTS` de ss-link |
|---|---|---|---|
| Intercambio | `CallTask_WirelessTrade`, `Task_WirelessTrade` | código fijo (`src/launch_application.c`) | no |
| | `WirelessTradeSelectMon_*`, `ov65_0221F5A0` (el cambio), `ov65_0221C5E0` (guardar) | overlay 65 | no |
| | `TradeSequence_*` (animación) | overlay 71 | no |
| | `GetMonEvolution`, `sub_02075A7C` (evolución) | código fijo (`src/pokemon.c`, `asm/unk_020755E8.s`) | no |
| | `sub_02039EB4` (guardar a la vez) | código fijo (`src/unk_02037C94.c`) | no |
| | `sub_02034818` (ficha del otro) | código fijo (`asm/unk_02034354.s`) | no |
| | `sub_02037AC0`, `sub_02037B38` (esperar a la otra consola) | código fijo (`asm/unk_020379A0.s`) | no (sí `syncInit/Free/Update`) |
| | `sub_02037030`, `sub_02036FD8`, `sub_020373B4`, `sub_02037454`, `sub_0203769C` | código fijo | **sí** (`sendData`, `sendHuge`, `isConnected`, `connectedCount`, `netId`) |
| | `Task_NPCTrade`, `NPCTrade_*` | código fijo (`asm/unk_0206793C.s`) y overlay `npc_trade` | no |
| 1 contra 1 | `BattleSetup_New`, `sub_020522F0` | código fijo (`src/battle/battle_setup.c`) | **sí** (`newSetup`, `fillLinkSetup`) |
| | `BattleSetup_InitForFixedLevelFacility` | código fijo (`src/battle/battle_setup.c`) | no |
| | `Task_020508B8`, `sub_02052444` | código fijo (`src/encounter.c`, `battle_setup.c`) | no |
| | `sub_02075350`, `sub_020753D4` (mandar rivales) | código fijo (`asm/unk_02074E5C.s`) | no |
| Dobles contra salvajes | `FieldSystem_GenerateDoubleEncounter`, `FieldSystem_PerformLandOrSurfEncounterCheck` | overlay 2 (`src/field/encounter_check.c`) | no |
| | `sub_02050B08`, `Task_WildEncounter`, `FieldSystem_StartForcedWildBattle` | código fijo (`src/encounter.c`) | no |
| | `Save_VarsFlags_SetHaveFollowerFlag`, `Save_VarsFlags_SetFollowerTrainerNum` | código fijo (`src/sys_flags.c`, `src/sys_vars.c`) | no |
| Combate (todo) | `Battle_Run`, `ov12_02239C28`, `BattleControllerPlayer_SelectionScreenInput`, `BtlCmd_CalcExpGain`… | overlay 12 | solo `FRONTIER_CHECK` y los puntos de `exp-share` |
| | `ov08_02222A78` (mochila de combate) | overlay 8 | no |

- **No se ha comprobado que ninguna de las nuevas tenga una huella única** en las ROMs de ss-link: hace falta la ROM (`tools/duo-battle --huellas` lo hace para las de `PRINTS`).
- pret es HeartGold US. Las direcciones de esta página son de esa versión; ss-link no usa direcciones (ADR 0038) y se apoya en que el cuerpo de las funciones es el mismo en todas.
- Las funciones de una línea que solo llaman a otra (`sub_02039998`, `sub_0203993C`) o que empiezan igual que muchas tienen el mismo problema que `connectedCount` o `freeCommands` en `findBattleCode`: hay que distinguirlas por a quién llaman o qué dato leen.

## Lo que no se ha mirado

- El protocolo completo del intercambio (orden de los paquetes de `overlay_65.s`, qué pasa si uno cancela) y el paso exacto en que guarda.
- El paso `BSTATE_LINK_MAIN` entero (`ov12_02239C28`): qué manda cada jugador de sí mismo en un 1 contra 1.
- Si un combate `LINK` sin `TRAINER` llega a montarse sin colgarse.
