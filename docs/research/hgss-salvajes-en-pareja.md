# Qué hay que cambiar en HG/SS para los salvajes en pareja

- Fecha: 2026-12-16
- Ticket: #59 (mapa #45). Decisiones de diseño: resolución de #53. Parte de lo ya investigado en #47 (`docs/research/hgss-conexion.md` de la rama `research/hgss-conexion`), que no se repite.
- Fuentes primarias:
  - El desensamblado [pret/pokeheartgold](https://github.com/pret/pokeheartgold), commit `cc6319b4efcdd98a80d9e13f38849f9e1150dacb` (HeartGold US). Las rutas `src/…`, `asm/…`, `include/…` y `files/…` de este informe son de ahí.
  - El código de ss-link en `main` (`3ee8071`): `packages/engines/pokemon-hgss/src/…`.
  - La copia del código público de LinkCable (`play.js`, la guía de HG/SS y las novedades), bajada el 16-12-2026. Está minimizado: los nombres que se citan (`convertWild`, `ballsOwed`…) son suyos, las líneas son las de esa copia, y lo que no se entiende entero se dice.
- Solo hechos y opciones, sin diseño cerrado. **No se ha ejecutado el juego.** Lo marcado **[confirmado]** se ha leído en la fuente citada; lo marcado **[deducido]** se sigue de varias fuentes pero no se ha visto pasar; nada se ha comprobado con la ROM.

## Resumen

| Pieza | Dónde (pret) | Código fijo u overlay | Encaja con lo de ss-link |
|---|---|---|---|
| Retener y convertir el salvaje | `Task_WildEncounter`, creada por `sub_02050B08` y `FieldSystem_StartForcedWildBattle` (`src/encounter.c`) | código fijo | La espera, sí, pero con **otro punto** (dos literales en vez de uno) y **otro sitio para el paso** (dentro del entorno, no de la tarea) |
| El segundo salvaje | `FieldSystem_GenerateRegularEncounter` (`src/field/encounter_check.c`) | **overlay 2** | No: nuevo. O se llama al generador del juego desde un parche del overlay 2, o se crea fuera como LinkCable |
| Tipo de combate | `BATTLE_TYPE_*` (`include/constants/battle.h`) | — | Casi: `DUO_TYPE` **sin `TRAINER`** |
| Abrir la mochila y lanzar Balls | `BattleControllerPlayer_SelectionScreenInput`, `BattleControllerPlayer_ItemInput`, `Task_GetPokemon` (overlay 12); `ov08_02222B8C` (overlay 8) | **overlays 12 y 8** | No: parches nuevos en el código del combate, como los de `exp-share` |
| Elegir a cuál de los dos | `ItemInput` (blanco al azar) y `Task_GetPokemon` (siempre el primero que quede) | overlay 12 | No: nuevo |
| Devolver la Ball sin blanco | `ItemInput` (`Bag_TakeItem`) | overlay 12 | No: nuevo |
| Seguir tras una captura | `Task_GetPokemon` (`STATE_GET_POKEMON_DONE_CAUGHT` acaba el combate) | overlay 12 | No: nuevo |
| Pokédex | `BattleSystem_SetPokedexSeen/Caught` (overlay 12) no hacen nada con `LINK`/`FRONTIER`; `Pokedex_SetMonSeenFlag/CaughtFlag` (código fijo) | código fijo | Sí: con la «llamada a una función del juego» que ya tiene el buzón |
| Entregar lo capturado | `Party_AddMon`, `PCStorage_PlaceMonInBoxFirstEmptySlot`, `sub_020720FC` (código fijo) | código fijo | El cierre, **ampliado**: hoy «no añade ni quita» |
| «Sin sitio, no se lanza» | `ov08_02222B8C` | overlay 8 | No: el juego mira el equipo **del combate** (3 Pokémon), nunca lleno |
| Huir | `BattleTryRun` (overlay 12), `subscript_0003_RunAway.s` | overlay 12 | Hay que revisar el cierre: hoy el compañero va al Centro Pokémon si el resultado no es «ganar» |
| Quién pierde | `BattleControllerPlayer` (fin de combate, `MULTI`) | overlay 12 | El juego ya hace lo pedido a medias; falta decidir qué es «quedarse sin Pokémon» |
| La mitad de encuentros | `FieldSystem_EncounterRateRoll` / `FieldSystem_SecondEncounterRoll` (overlay 2), o soltar la mitad en la espera | overlay 2, o código fijo | Opción sin overlay: en la propia espera |
| Red | — | — | **Mensajes nuevos** (captura, la Ball en la pantalla del compañero, la música del salvaje): cambia el ADR 0040 |

## 1. Convertir el encuentro aleatorio

### Por dónde pasa cada salvaje [confirmado]

- **Hierba, cuevas y Surf:** el campo (`FieldSystem_CheckWildEncounter`, `src/field/field_control.c:470-488`, overlay 1) llama a `FieldSystem_PerformLandOrSurfEncounterCheck` (`src/field/encounter_check.c:215`, **overlay 2**), que tira la frecuencia (`:247`), genera el salvaje y llama a `sub_02050B08(fieldSystem, setup)` (`:316`).
- **Pesca** (`asm/overlay_01_021FC66C.s:66` y `:99`), **Golpe Cabeza** (`src/field/headbutt.c:143-147`), **Golpe Roca** (`src/field/rock_smash_item.c:112-116`) y **Dulce Aroma** (`asm/overlay_01_021FC05C.s:555` → `encounter_check.c:484`) llaman a `FieldSystem_StartForcedWildBattle(fieldSystem, taskManager, setup)`.
- Las dos funciones (`src/encounter.c:315-330` y `:332-347`, **código fijo**) eligen la tarea: con la marca del Parque Safari, `Task_SafariEncounter`; con la del Concurso de Bichos, `Task_BugContestEncounter`; si no, **`Task_WildEncounter`** (`:349-399`). La primera la crea con `FieldSystem_CreateTask`; la segunda la pone con `TaskManager_Jump`.
- **Errantes:** pasan por `sub_02050B08` y `Task_WildEncounter`, pero su `BattleSetup` es de tipo `BATTLE_TYPE_ROAMER` (`encounter_check.c:259`). Los normales son tipo 0 (`FieldSystem_CreateBattleSetupForWildBattle`, `:1163-1179`).
- **Con guion** (Snorlax, Sudowoodo, Gyarados rojo, Ho-Oh, Lugia…): `SetupAndStartWildBattle` y `SetupAndStartFatefulWildBattle` (`src/encounter.c:542-576`) van por `CallTask_StartEncounter` → `Task_StartEncounter`, la tarea donde ya está la espera de ss-link, con tipo 0. La espera actual no los retiene (exige `TRAINER`, `NOT_OURS` en `duo-battle/program.ts:93`).

Así que **retener solo `Task_WildEncounter` con tipo 0 deja fuera, sin más, el Safari, el Concurso, los errantes y los de guion**, que es lo que pide #53. Dulce Aroma entra por el mismo camino que la pesca: #53 no lo nombra (queda por decidir).

### La tarea y su entorno [confirmado]

- `Task_WildEncounter` guarda su paso **en su entorno**, no en la tarea: `WildEncounter { s32 state; effect; bgm; winFlag; BattleSetup *setup; }` (`include/encounter.h:17-23`). El `Encounter` de `Task_StartEncounter` tiene `setup` en el mismo sitio (`+0x10`) pero su paso es el de la tarea (`TaskManager_GetStatePtr`).
- Pasos: 0, para el mapa y cuenta `GAME_STAT_WILD_ENCOUNTERS`; 1, sale del mapa; 2, combate (`Task_StartBattle`); 3, cierre: `sub_02050724` → `sub_0205239C` (copia a la partida ficha, equipo, mochila y Pokédex del combate, `src/battle/battle_setup.c:418-447`), y **si `IsBattleResultWin` es falso, `Task_Blackout`** (`encounter.c:369-376`); 4 y 5, vuelve al mapa.
- `IsBattleResultWin` solo da falso con `LOSE` y `DRAW` (`battle_setup.c:537-545`): ganar, capturar (4) y huir (5) cuentan como «ganar».

### Cómo se retiene

- **La espera de ss-link** cambia la dirección de `Task_StartEncounter` en el literal que lee `CallTask_StartEncounter` (`encounterTaskAt`, `functions.ts`; `program.ts:704`). Para el salvaje hay **dos literales**, uno en `sub_02050B08` y otro en `FieldSystem_StartForcedWildBattle`, los dos con la dirección de `Task_WildEncounter` [confirmado en pret]. Al ser dos, se puede poner **un envoltorio distinto en cada uno** y saber si el encuentro viene de andar o de pescar/Golpe Cabeza/Golpe Roca [deducido].
- **El envoltorio actual (`encounter`, `program.ts`) no vale tal cual:** lee el paso en `task+8` (`program.ts:476`) y el de `Task_WildEncounter` está en `entorno+0`. Hace falta un envoltorio para el salvaje, que mire el tipo (0, un solo salvaje) y la marca de «armado», igual que el de entrenadores [deducido].
- **Soltar un encuentro** (para la mitad de encuentros, o el de la pareja cuando ya ha empezado otro): con el paso aún en 0 el mapa no se ha parado, y `freeEncounter` (`Encounter_Delete` en `PRINTS`) sirve para un `WildEncounter` porque los dos llevan `setup` en `+0x10` [deducido de `include/encounter.h`].
- **LinkCable lo hace así** [confirmado, `play.js:8692` y `:8716-8729`]: busca en `0x02040000-0x02060000` un trozo de código (`adds r2,r0,#0; ldr r1,[pc]; adds r0,r5,#0; bl …; pop`) que aparece **dos veces**, cada una con un literal que apunta a una función que empieza por `0x1C06B570` (el principio de `Task_WildEncounter`), y cambia los dos literales por su envoltorio. Su tipo de hook `wild` lleva `stepInEnv: true` y `env: 16`: el paso en el entorno y `setup` en `+0x10`. Solo retiene si la pareja está cerca (lo decide la app en cada fotograma, `play.js:32420`), y lo suelta si el tipo no es 0 o el rival no tiene un solo Pokémon (`:8752`).

### El segundo salvaje

Hoy cada camino genera uno solo, en `BATTLER_ENEMY` (`encounter_check.c:520-563`). El juego trae la forma de generar dos, `FieldSystem_GenerateDoubleEncounter` (`:537-543`), que llama dos veces a `FieldSystem_GenerateRegularEncounter(…, BATTLER_ENEMY)` y `(…, BATTLER_ENEMY2)`, pero solo con acompañante y solo en hierba [confirmado]. `BattleSetup_New` ya crea los cuatro equipos (`battle_setup.c:54-57`) [confirmado].

Dos opciones:

1. **Con el generador del juego** [deducido]: `FieldSystem_GenerateRegularEncounter` (`:878-929`) es la que usan hierba, Surf, pesca, Golpe Roca y Golpe Cabeza (no el Safari ni el Concurso). Un envoltorio en su entrada que, armado y con éxito, la vuelva a llamar con `battler = 3`, saca el segundo con todas las reglas del juego: Sincronía, Gran Encanto, Imán/Elec. Estática, enjambres, sonidos de Hoenn/Sinnoh, la pesca de noche, Unown, Repelente. Está en el **overlay 2**: hay que buscarla en la ROM y ponerla cada vez que se cargue, como `exp-share` con el 12. No se ha mirado cuándo se carga y descarga el overlay 2. Si el segundo no sale (Repelente, habilidad), el combate queda a solas.
2. **Fuera, como LinkCable** [confirmado, `convertWild`, `play.js:8809-8820`; `wce`, `:8312-8318`]: con el combate ya retenido, lee la tabla de encuentros del mapa de la ROM (`a/0/3/7`), toma el grupo que contiene la especie del primero, elige otra con `Math.random` según sus probabilidades y un nivel al azar en su rango, y la crea llamando a la función del juego que hace un Pokémon (`Ac(t, Dg)`, ocho argumentos: especie, nivel, IV aleatorios, sin PID fijo…). La escribe en `party[3]`. Es todo código fijo, pero se salta las reglas de la lista anterior.

En los dos casos el segundo salvaje y su azar son **solo del juego anfitrión**. Al compañero le llegan los dos equipos rivales por el reparto de `FRONTIER` (paquetes `0x1F` y `0x20`, ver #47), que el conector ya lleva y `isSafe` ya admite (`wire.ts`, tamaños de 27/31/32).

### El tipo de combate

- `DUO_TYPE` = `TRAINER | DOUBLES | LINK | MULTI | FRONTIER` (`program.ts:91`). **Con `TRAINER`, la Ball rebota** («The Trainer blocked the Ball!», `Task_GetPokemon`, `battle_command.c:6696-6703`) [confirmado]. Hay que quitarlo.
- **`FRONTIER` hace falta** para que el anfitrión mande los rivales (#47). Y con `FRONTIER` el resultado que ve el compañero es el que manda el anfitrión (`BattleIOCmd` del resultado, `src/battle/battle_io_command.c:765-766`); sin él, cada consola lo recalcula por PS (`:767-790`) [confirmado].
- **LinkCable usa** `DOUBLES | LINK | MULTI | FRONTIER | TRAINER_HOUSE` (`i6 = Zf & -2 | js.trainerHouse`, `play.js:8044`): sin `TRAINER`, y con `TRAINER_HOUSE` (`0x2000`) para que `BattleSystem_IsInFrontier` dé falso (`src/battle/battle_input.c:4608-4611`). ss-link ya resuelve el fondo cambiando esa función (`FRONTIER_CHECK`, ADR 0038), así que le basta con quitar `TRAINER` [deducido].
- Sin `TRAINER`, el guion de victoria va directo a Día de Pago y Recogida (`subscript_0004_BattleWin.s`, visto en #47). Las entradas (`asLinkMulti`, `play.js:8822-8826`) LinkCable las rellena con los datos del propio jugador en `trainers[]` [confirmado]; no se ha visto qué pasa si se dejan vacías.

### El lado del compañero

- Su entrada es la de hoy (`asPartner`, `duel.ts:416`): punto de retorno, tarea quieta, `newSetup`, `fillLinkSetup`, `connect`, `become`. Pero hoy carga entrenadores (`loadTrainers`, `:453`) para la música y la transición. Para un salvaje no hay entrenador: `BattleSetup_GetWildTransitionEffect` y `…Music` miran el `setup` del salvaje, que el compañero no tiene hasta que llegan los equipos. **La invitación tendrá que llevar la música y la transición** (LinkCable las pasa en sus condiciones, `coopBgm`, `play.js:10606`) [deducido]: cambia el formato de red.
- «Si los dos juegos sacan un encuentro a la vez, vale el primero»: el del otro está retenido en el paso 0 y se puede soltar entero (ver arriba) [deducido].

## 2. La mochila y las Balls

### Por qué hoy no se puede [confirmado]

1. **Elegir «Mochila»:** `BattleControllerPlayer_SelectionScreenInput` contesta «Items can't be used here» si el tipo tiene `LINK` o `FRONTIER` (`src/battle/battle_controller_player.c:405-419`). Corre en el juego que decide, el del anfitrión, para los cuatro.
2. **La mochila** (overlay 8, `ov08_02222B8C`, `asm/overlay_08.s:13426`, en el bolsillo de Balls, `cmp r1, #2` en `:13559`) se niega con: dos rivales delante (`hasTwoOpponents`, mensaje `0x2c` en `:13568`: «It's impossible to aim when there are two Pokémon!»), rival semiinvulnerable o con Sustituto (`0x2f`, `0x30`), o equipo de 6 **y** cajas llenas (`Party_GetCount` y `PCStorage_FindFirstBoxWithEmptySlot`, `:13620-13629`, mensaje `0x2d`: «There is no room left in the PC!»).
3. Los tres primeros datos los rellena `BattleController_EmitShowBagMenu` (`src/battle/battle_controller.c:674-722`) **solo** con el tipo exacto `0x4A` (acompañante) o 0. Con cualquier otro tipo, los tres son falsos: con el nuestro, la mochila no se queja de dos rivales, pero tampoco de que uno esté bajo tierra o tras un Sustituto.

### Qué hay que cambiar

- **El bloqueo de `SelectionScreenInput`** (overlay 12): un `tst` contra `LINK | FRONTIER`. Un parche de un punto, buscado en el overlay 12 de la ROM como los de `exp-share` (`exp-share/code.ts`, `POINTS` y `findSites`). Que solo actúe en un salvaje en pareja (por ejemplo, mirando un dato nuestro, como hace `exp-share`) [deducido].
- **La mochila del compañero es la suya:** cada consola abre la mochila de su propio jugador con la copia de su partida que hizo `fillLinkSetup` (`Save_Bag_Copy`, `battle_setup.c:310-392`) [confirmado]. «Cada uno usa su mochila» lo da el juego.
- **Pero quien gasta la Ball es el anfitrión:** `BattleControllerPlayer_ItemInput` (`battle_controller_player.c:1712-1767`) hace `Bag_TakeItem(BattleSystem_GetBag(…), item, 1, …)` en el bolsillo de Balls si el tipo no tiene `TRAINER` (`:1755-1760`). Ese código corre solo en el anfitrión y quita la Ball **de la mochila del anfitrión**, también cuando la lanza el compañero [confirmado el código; que corra solo en el anfitrión, deducido del ADR 0038]. Y la del compañero no baja nunca: su mochila del combate no se copia a su partida (el cierre del compañero no copia nada, ADR 0038).
  - En el anfitrión hay que **saltarse ese `Bag_TakeItem`** cuando lanza el compañero (`ctx->battlerIdAttacker` = 2), y apuntarlo [deducido].
  - En el compañero hay que **quitar después** las Balls que lanzó y no se le devolvieron [deducido].
  - **LinkCable hace exactamente eso** [confirmado]: uno de sus puntos de parche (`take`, `play.js:8342`: `ldrh r1,[r6]; movs r2,#1; movs r3,#5; bl …`, el `Bag_TakeItem` de `ItemInput`) salta a su código; el anfitrión manda `battle-aim-ball` con el objeto de cada lanzamiento del compañero (`partnerBalls`, `:10822-10825`); el compañero lo apunta en `ballsOwed` (`:10119-10120`) y, al acabar, lo resta de su bolsillo de Balls (`$ce`, `:8398-8407`, en el bloque de la partida `+0xD04`, 24 huecos, dato suyo no comprobado).
- **Los demás objetos** (Pociones…) los quita la propia mochila en el juego de quien los usa (`ov08_02223390` → `Bag_TakeItem`, `overlay_08.s:14426-14444`) [confirmado], pero en el compañero se quedan en la copia del combate, que no vuelve a su partida. Hay que copiarlos al cerrar o restarlos [deducido]. En el anfitrión sí vuelven (`sub_0205239C` copia `setup->bag`).

### Elegir a cuál de los dos

- `ItemInput` pone `battlerIdTarget` **al azar** entre los rivales (`:1716`), y `BattleSystem_CalculateBallShakes` usa ese blanco para la probabilidad. Pero `Task_GetPokemon` lanza y guarda **siempre el primero que quede** (`BATTLER_ENEMY`, o `ENEMY2` si el primero ya no está; `battle_command.c:6650-6653`) [confirmado]. Con dos salvajes, la cuenta y la captura podrían ser de Pokémon distintos.
- La mochila no pregunta a cuál. Hace falta algo nuevo: o el menú de elegir blanco del propio juego (el de los movimientos, `BattleCommand_EmitShowTargetSelectMenu`, `SSI_STATE_5/6`, `battle_controller_player.c:474-494`), o elegirlo en la app y dejarlo en un dato nuestro que lean los parches de `ItemInput` y `Task_GetPokemon` [deducido].
- **LinkCable** cambia esos puntos (`target`, `order`, `bagResult`, `cancel`, `emit`…) con un bloque suyo de unos 600 bytes en el código del combate (`A$` y `nle`, `play.js:8319-8418`) y anota en él a quién apunta cada jugador (`hgAim`). No se ha descifrado entero.

### Devolver la Ball que se queda sin blanco

- **Sin tocar nada**, dos Balls en el mismo turno: los objetos van antes que los ataques, y entre dos objetos decide la velocidad (`CheckSortSpeed`, `battle_controller_player.c:690-712`). Si la primera captura, el combate se acaba (`battleOutcomeFlag = MON_CAUGHT`, `battle_command.c:7131-7132`) y la segunda **nunca llega a `ItemInput`**: no se gasta [confirmado el código; el efecto, deducido]. Es «gana la que el juego tira primero», y el orden es el del juego del anfitrión.
- **Con el combate siguiendo tras la captura** (pieza 3), la segunda iría al otro salvaje. Para devolverla, el parche de `ItemInput` tiene que ver que su blanco ya no está, no llamar a `Bag_TakeItem`, no lanzar y decirlo [deducido]. En el compañero, basta con no contarla entre las que se le restan.
- LinkCable, según sus novedades (28-11-2026), ordena **al azar** dos Balls del mismo turno; #53 decidió lo contrario.

## 3. La captura

### Lo que hace el juego al capturar (`Task_GetPokemon`, `battle_command.c:6643-7137`) [confirmado]

- Es una tarea propia del juego que decide (`SysTask_CreateOnMainQueue`, `BtlCmd_StartCatchMonTask`, `:1451-1464`) que dibuja la Ball ella misma. Solo pasa por los mensajes del combate al abrir la Ball (`EmitOpenCaptureBall`) y si se escapa (`EmitShowPokemon`). **El compañero no ve la Ball** [deducido; LinkCable la dibuja él en la pantalla del compañero a partir de mensajes propios, `battle-hg-ball` y `drawBallSteps`, `play.js:10100-10106` y `:10795-10820`].
- Las sacudidas (`BattleSystem_CalculateBallShakes`) usan el azar del combate del anfitrión. Al compañero solo le puede llegar el resultado.
- Tras «¡Ya está!» enseña la ficha de la Pokédex si la especie no estaba capturada **en la Pokédex del combate del anfitrión** (`BattleSystem_CheckMonCaught`, `:6799`), pregunta el mote **al jugador 0** (`:6918`) y guarda en **el equipo del lado 0** (`BattleSystem_GetParty(…, BATTLER_PLAYER)`, `:6982`; `Party_AddMon`, `:7001`) o, si está lleno, en **las cajas del anfitrión** (`BattleSystem_GetPcStorage`, `:7009-7027`).
- Antes, `ov12_022567D4` (`src/battle/overlay_12_0224E4FC.c:5224-5237`) le pone la Ball, el lugar y **los datos de entrenador del jugador 0** (`sub_020720FC`, `src/pokemon.c:3710`, código fijo: `BoxMonSetTrainerMemo`, el juego de origen, la Ball y el terreno).
- **Acaba el combate:** `STATE_GET_POKEMON_DONE_CAUGHT` pone `battleOutcomeFlag = BATTLE_OUTCOME_MON_CAUGHT` (`:7131-7132`).

### Qué hay que cambiar

1. **Seguir tras una captura** (uno solo puede capturar los dos): en vez de acabar, quitar del campo al capturado y seguir; acabar con «capturado» cuando no quede ninguno [deducido]. Es un cambio en el overlay 12 que no tiene equivalente en lo de hoy. LinkCable cambia los pasos `gotcha`, `fade` y `cleanup` de esa tarea y anula `catchAt` (`p$`, `play.js:8342`), y manda `battle-hg-gone` para que el compañero quite el Pokémon de su pantalla (escribe 0 en el dato `+80` del combatiente, `qI`, `:8370-8373`) [confirmado que lo hace; qué hace cada parche, no descifrado].
2. **Si la lanzó el compañero** (`ctx->battlerIdAttacker` = 2): ni ficha de Pokédex, ni mote, ni `Party_AddMon` en el equipo del anfitrión [deducido]. Apuntar el Pokémon (236 bytes) en un registro nuestro para mandarlo.
3. **Entregarlo al compañero** [deducido], en su juego y con el mapa libre (como aplica hoy PS y experiencia, ADR 0038):
   - **Rehacer sus datos de entrenador** con `sub_020720FC(pokémon, su ficha, Ball, lugar, terreno, heap)`: si no, llevaría el nombre y el ID del anfitrión, contaría como intercambiado (más experiencia, desobediencia) y el juego de origen sería el del otro.
   - Guardarlo con `Party_AddMon` en su equipo de la partida si cabe, o con `PCStorage_PlaceMonInBoxFirstEmptySlot(cajas, caja, …)` en la primera caja con hueco (`PCStorage_FindFirstBoxWithEmptySlot`). Las tres son de código fijo (`src/party.c`, `src/pokemon_storage_system.c`).
   - Sin mote: basta con no llamar a la pantalla de nombres.
   - LinkCable lo hace desde la app: rehace el entrenador (`TS(…, { id, name, female }, …, ball)`, `keepHgCatch`, `play.js:10839-10843`) y lo escribe a mano en el equipo o en la primera caja libre (`Wce` y `g$`, `:8378-8396`).
4. **Lo que captura el anfitrión:** hoy se pierde. El juego lo mete en el equipo del combate, que solo tiene los 3 que luchan (`teamParty`, `duel.ts:403`), y el cierre de ss-link pone delante la partida y **«no añade ni quita»** (`merge`, `program.ts:576-577`). El cierre tiene que añadirlo, al equipo si en la partida hay hueco y si no a la caja [deducido]. LinkCable lo arregla después en la app (`Yg`, `play.js:8419-8430`).

### «Sin sitio, no se lanza»

- La comprobación del juego (`ov08_02222B8C`, `overlay_08.s:13615-13629`) cuenta **el equipo del combate** de ese jugador, que tiene 3: nunca está lleno. Las cajas sí son las suyas (`setup->storagePC` de su propio `fillLinkSetup`) [confirmado el código; qué equipo ve cada consola, deducido].
- Hay que cambiar ese `Party_GetCount` por el número de su partida, o dejar en un dato nuestro si ese jugador tiene sitio y que el parche lo lea. Es el **overlay 8**, que ss-link aún no toca [deducido]. LinkCable no lo comprueba: si no cabe, no lo guarda (`Wce` devuelve `""`).

### La Pokédex

- En un combate `LINK`/`FRONTIER` el juego **no apunta nada**: ni visto (`BattleSystem_SetPokedexSeen`, `src/battle/battle_system.c:1331-1343`) ni capturado (`…Caught`, `:1345-1353`) [confirmado].
- Las funciones de la Pokédex son de código fijo: `Pokedex_SetMonSeenFlag(pokédex, pokémon)` y `Pokedex_SetMonCaughtFlag` (`src/pokedex.c:771` y `:799`), y `UpdatePokedexWithReceivedSpecies(partida, pokémon)` (`src/update_dex_received.c:11`, la del intercambio) [confirmado]. Encajan con la «llamada a una función del juego» del buzón (`BOX.call`, `program.ts`). Los dos salvajes los tiene cada juego: el anfitrión en su combate y el compañero en los equipos que le llegan.
- **El anfitrión** copia a la partida la Pokédex del combate (`sub_0205239C`), que no ha cambiado: hay que apuntar después, o antes de que copie [deducido].
- LinkCable lo hace desde la app al acabar (`markHgSeen` y `giveHgCatches`, `play.js:10844-10868`).

## 4. Huir y perder

### Huir [confirmado]

- **Con `LINK`, huir sale siempre** (`BattleTryRun`, `overlay_12_0224E4FC.c:2794-2827`: `BATTLE_TYPE_NO_EXP` incluye `LINK`). En un salvaje normal se puede fallar (velocidad e intentos). Es un cambio de regla; si se quiere la del juego, hay que tocar `BattleTryRun` [deducido].
- Cualquiera puede elegir huir: con `LINK`, el primero que elige huir va antes que todo (`battle_controller_player.c:655-664`).
- **Con `FRONTIER`** pregunta antes «¿Abandonar el combate?» (`SSI_STATE_11`, `:538-541`, mensaje 955) y el guion de huida dice el de rendirse (`PrintForfeitMessage`) en vez de «¡Escapaste sin problemas!» (`files/battledata/script/subscript/subscript_0003_RunAway.s`). Las dos ramas ponen `BATTLE_RESULT_TRY_FLEE_WAIT`. **No se ha seguido qué resultado final deja** en el anfitrión ni en el compañero.
- Si el combate acaba para los dos al huir uno es lo normal del modo por conexión [deducido].

### Quién pierde [confirmado]

- Con `MULTI`, cuando un Pokémon se debilita el juego suma los PS **de los dos equipos del mismo lado**, y solo da `LOSE` si los dos están a cero (`battle_controller_player.c:3520-3548`). El combate sigue con el que aún tiene Pokémon. Lo mismo para los dos salvajes.
- En el anfitrión, `Task_WildEncounter` lleva al Centro Pokémon solo si el resultado es `LOSE` o `DRAW`.
- **El cierre del compañero de hoy** lleva al Centro Pokémon **si el resultado no es exactamente «ganar»** (`cmp r0, #WON`, `program.ts:527`). Con un salvaje, capturar (4) y huir (5) también son «ganar» para el juego: con el código de hoy **el compañero acabaría en el Centro Pokémon tras una captura o una huida** [deducido]. Hay que usar la regla de `IsBattleResultWin`.
- «Solo pierde quien se queda sin Pokémon»: el juego hace perder a los dos solo si los dos se quedan sin nada; si el combate acaba de otra forma, ninguno pierde. **Falta decidir** qué es «quedarse sin Pokémon»: los 3 que luchan o el equipo entero (en el juego normal se pierde al quedarse sin ninguno de los 6), y qué pasa con el que se quedó sin nada si el otro gana, captura o huye (en los entrenadores, ss-link le deja el primero con 1 PS).

## 5. La mitad de encuentros

- La frecuencia se tira en `FieldSystem_EncounterRateRoll` (`encounter_check.c:565-593`, **overlay 2**): una tirada contra una tasa modificada (bici, hierba alta, pasos, radio) **y** una segunda contra la tasa del mapa (`FieldSystem_SecondEncounterRoll`, `:623-630`). Partir por dos la tasa que recibe la segunda tirada parte por dos la probabilidad, exacto [deducido de la fórmula]. La Flauta Negra hace algo parecido (`ApplyFluteEffectToEncounterRate`, `:725-731`).
- Opciones:
  1. **Parche en el overlay 2**, en `FieldSystem_SecondEncounterRoll` o en su llamada: exacto y antes de generar nada, pero es una función diminuta (huella poco única) en un overlay que ss-link aún no trata.
  2. **En la espera, en el código fijo**: soltar uno de cada dos encuentros de andar retenidos (solo los del literal de `sub_02050B08`). Ya se ha gastado el azar del salvaje y se ha puesto a cero `encounterInhibitSteps` (`encounter_check.c:317-318`), así que sale algo menos de la mitad [deducido].
- Solo afecta a los encuentros de andar: la pesca, Golpe Cabeza y Golpe Roca tienen su propia tirada (`:342`, `:389`) y Dulce Aroma no tira. Si también se parten, queda por decidir (soltar una pesca después de «¡Pica!» sería raro).
- **LinkCable:** su guía de HG/SS no dice nada; solo las de Esmeralda y Rojo Fuego/Verde Hoja («so they come half as often while you're close together»). En el código de HG/SS no se ha encontrado nada que la cambie.

## 6. Lo que reutiliza y lo que pide algo nuevo

**Se reutiliza tal cual** [deducido]: el conector (las ocho funciones), los paquetes del combate y `isSafe` (los rivales viajan como en el combate de entrenadores), `connect`, `become` (con otro tipo), el punto de retorno del compañero (ADR 0039), la tarea quieta del compañero, `FRONTIER_CHECK`, el reparto de experiencia (`gains.ts` cuenta por debilitados que ve en las órdenes; un capturado no se debilita, así que no da experiencia, como en el juego) y la llamada a funciones del juego.

**Cambia:**
- La espera: otro punto (dos literales de `Task_WildEncounter`) y otro envoltorio (paso en el entorno). Huellas nuevas: `sub_02050B08`, `FieldSystem_StartForcedWildBattle` y `Task_WildEncounter`, en código fijo.
- El cierre del anfitrión: añadir lo capturado, no perder las Balls del compañero en su mochila, la Pokédex y el dinero de Día de Pago. Ojo: `sub_0205239C` también pasa a la cuenta de mamá una cuarta parte de lo ganado (`sub_0205230C`, `battle_setup.c:394-416`), y hoy el cierre pone delante la ficha de la partida, así que Día de Pago se perdería [deducido].
- El cierre del compañero: el resultado con la regla de `IsBattleResultWin`; después, entregar lo capturado, restar las Balls, copiar o restar los demás objetos y apuntar la Pokédex.
- La red (ADR 0040): la música y la transición del salvaje en la invitación; lo capturado por el compañero; lo que hay que dibujar de cada Ball en su pantalla; quién ha desaparecido del campo; las Balls lanzadas y devueltas.

**Es nuevo:** parches en el código del combate (overlay 12: el bloqueo de la mochila, el blanco, el `Bag_TakeItem`, devolver la Ball, seguir tras una captura, a quién va lo capturado), en la mochila (overlay 8: sitio para capturar) y, según la opción, en la generación (overlay 2: el segundo salvaje, la frecuencia). `exp-share` ya busca puntos en el overlay 12 leído de la ROM y los pone al cargarse (`exp-share/code.ts`, `system-nds` `openOverlay`): es el modelo. Con el overlay 8 y el 2 no hay experiencia en ss-link.

## 7. Riesgos

- **Romper la partida:**
  - Lo capturado por el anfitrión se pierde con el cierre de hoy (sección 3).
  - El anfitrión pierde Balls que lanzó el otro, y el compañero no pierde las suyas (sección 2).
  - Un Pokémon del compañero con los datos de entrenador del anfitrión (sección 3).
  - El compañero va al Centro Pokémon tras capturar o huir (sección 4).
  - Día de Pago y la cuenta de mamá (sección 6).
- **Desincronización:** solo el anfitrión calcula; el compañero sigue las órdenes del combate. Lo que no pasa por ellas (la Ball, la ficha de la Pokédex, el mote, quitar al capturado del campo) no lo ve el compañero si no se le manda aparte. Si el parche de «seguir tras capturar» deja un estado del campo distinto en las dos consolas, las siguientes órdenes pueden no cuadrar. LinkCable lo resuelve con mensajes propios (`battle-hg-ball`, `battle-hg-gone`).
- **Azar de la captura:** solo corre en el anfitrión (`BattleSystem_CalculateBallShakes`, con el azar del combate). Un estado guardado durante el combate repetiría las mismas tiradas; ss-link ya impide guardar estados en un combate en pareja (ADR 0038). El compañero no tira nada.
- **Huellas en overlays:** las funciones del 8 y del 2 no se han buscado en ninguna ROM. El 2 puede cargarse y descargarse con el mapa: no se ha mirado.
- **El tipo sin `TRAINER`:** nadie lo ha montado en ss-link. LinkCable lo usa y lo publica como funcionando (novedades del 28-11-2026); pret no tiene ningún camino que lo monte.
- **La pantalla de nombres y la ficha de la Pokédex** dentro de un combate por conexión (el anfitrión pone un mote mientras el compañero espera): no se ha visto que el juego lo haga nunca.

## Lo que no se ha mirado

- Qué resultado final deja huir con `FRONTIER` en cada consola (`TRY_FLEE_WAIT`).
- Cuándo se carga y se descarga el overlay 2.
- Qué hace cada punto del bloque de LinkCable en el combate (`A$`): solo se han reconocido `take` (`Bag_TakeItem`) y los nombres.
- Si los mensajes de entrada («¡Un X y un Y salvajes!») salen bien con el tipo sin `TRAINER` y con `trainers[]` vacíos.
- Objetos de huida (Muñeco Poké), Teletransporte, Remolino y que el salvaje huya (`FOE_FLED`).
