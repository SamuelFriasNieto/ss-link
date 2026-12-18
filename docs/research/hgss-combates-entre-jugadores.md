# Qué hay que cambiar en HG/SS para los combates entre jugadores

- Fecha: 2026-12-18
- Ticket: #66 (mapa #45). Decisiones de diseño: resolución de #55. Parte de lo ya investigado en #47 (`docs/research/hgss-conexion.md` de la rama `research/hgss-conexion`), #59 (`research/hgss-salvajes-en-pareja`) y #60 (`research/hgss-tope-de-nivel`). Lo que ya está allí no se repite.
- Fuentes primarias:
  - El desensamblado [pret/pokeheartgold](https://github.com/pret/pokeheartgold), commit `9091ec2360d113897e05cfcca6c89189289cd717` (HeartGold US). Las rutas `src/…`, `asm/…`, `include/…` y `files/…` son de ahí. Los informes anteriores usaban `cc6319b`; los nombres citados aquí se han comprobado en `9091ec2`.
  - El código de ss-link en `main` (`3ee8071`): `packages/engines/pokemon-hgss/src/…` y `packages/families/pokemon/src/capabilities.ts`, y los ADR 0038, 0039 y 0040.
- Solo hechos, sin diseño. **No se ha ejecutado el juego.** Lo marcado **[confirmado]** se ha leído en la fuente citada; lo marcado **[deducido]** se sigue de varias fuentes pero no se ha visto pasar. **Nada se ha comprobado con la ROM.**

Los nombres de función son los de pret: muchos aún son `sub_XXXXXXXX` (la dirección en HeartGold US) u `ovNN_XXXXXXXX` (dentro del overlay NN). En el combate por conexión, el **servidor** es la consola que ejecuta el combate (el lado 0, el «retado» de los combates en pareja); la otra es el **cliente**.

## Resumen

- **Montaje:** el combate entre jugadores es `TRAINER | LINK` (5) o `TRAINER | DOUBLES | LINK` (7), con el modo de reglas `unk1B2` a 0 o 7. Se monta con las mismas piezas que el compañero de un combate en pareja (`asPartner`: tarea quieta, `newSetup`, `fillLinkSetup`, `connect`, entrada y música, `newEncounter`), **en las dos consolas**: ninguna tiene un combate retenido. Sobran `loadTrainers`, `split`, `addSpare`, `allySide` y el arreglo de la pantalla táctil (`FRONTIER_CHECK`). Cambian el tipo, el modo, el equipo (entero), el sitio del equipo propio en `settle` y el cierre, `Gains` y `StandIn`. **Sin `FRONTIER` aparecen dos pantallas de la conexión** (la de «VS» al empezar y la del resultado al acabar), que esperan a la otra consola.
- **El formato de red (ADR 0040) solo habla con la pareja mutua** y sus mensajes (`invite`, `answer`…) son los de un entrenador del juego. Los paquetes del combate (`data`, `isSafe`) sirven tal cual.
- **EXP:** `gains.ts` y `settle` sirven, pero dan por hecho un combate de cuatro (`mine = side * 2`, rivales en 1 y 3, equipo propio en `parties[side * 2]`). En un 1 contra 1 el del cliente es el 1. El tope de nivel necesita el freno propio que ya pedía #60. **El juego solo mira las evoluciones si se ha ganado.**
- **El cierre de hoy no deja el equipo «como estaba»:** `merge` copia a la partida el Pokémon entero del combate (PS, PP, estado y objetos gastados incluidos). La tarea del juego para los combates por conexión (`Task_020508B8`) no copia nada del equipo, pero entonces tampoco llegan la experiencia ni las evoluciones, que el juego hace sobre la copia del combate.
- **Dinero:** `PlayerProfile.money`, un `u32` sin cifrar en el bloque de la partida (`+0x74 + 0x14`). El juego tiene `PlayerProfile_AddMoney` (tope 999 999) y `PlayerProfile_SubMoney` (mínimo 0). ss-link ya escribe ahí el premio de los combates en pareja (`duel.ts`, `pay`). Por conexión el juego no da premio ni Día de Pago.
- **Quién ganó:** sin `FRONTIER`, **cada consola calcula su resultado** al final sumando los PS de su lado y del otro: gana quien tiene PS, y si ninguno tiene, empate. **Huir siempre sale y no pregunta.** Quien huye pierde y el otro gana; si huyen los dos en el mismo turno, empate. Queda en `setup->winFlag`: 1 ganar, 2 perder, 3 empate.
- **Irse a mitad:** solo el servidor ejecuta el combate. Si en él se escribe un resultado en `BattleSystem+0x2420`, el combate acaba en el siguiente fotograma. El cliente acaba cuando recibe el paquete 22 del servidor. Hoy `StandIn` solo contesta por el lado 1 en un combate de cuatro, y si se va el lado 0 el lado 1 vuelve a su punto de retorno, sin resultado.
- **Libre:** el mapa en marcha y sin tarea (`Field.busy === false`), y sin combate (`Duel.inBattle`). La tarea quieta de `asPartner` deja al personaje quieto hasta que empieza el combate.
- **Pokédex:** **el juego no apunta nada en un combate por conexión.** `BattleSystem_SetPokedexSeen` no hace nada con `LINK`, y `sub_02052444` solo devuelve la copia de la Pokédex, que no ha cambiado. **Esto contradice lo que se dio por hecho en #55** («apunta como vistas las especies del otro»).
- **Ficha de entrenador:** **el récord sí se actualiza solo.** Con `LINK` y sin `FRONTIER`, el juego suma combates, victorias, derrotas y empates por conexión en las estadísticas de la partida, que son las que enseña la ficha.

## 1. Montaje

### Cómo lo monta el juego [confirmado]

- `CallTask_020508B8(tarea, huecos, tipo)` (`src/encounter.c:738-749`, la Sala Unión con el tipo 5): `BattleSetup_New(HEAP_ID_FIELD2, tipo)`, `sub_020522F0(setup, mapa, huecos)`, `Encounter_New(setup, BattleSetup_GetWildTransitionEffect(setup), BattleSetup_GetWildBattleMusic(setup), NULL)` y `Task_020508B8`.
- `CallTask_02050960` (el Club Wi-Fi, `src/encounter.c:769-790`) pone el modo de reglas a mano: `setup->unk1B2 = 0` con `LINK | TRAINER`, y `7` con `+DOUBLES`. `sub_02051474` (`:751-767`) da 0, 7 o 14 según el tipo, más el del reglamento si lo hay. ss-link pone hoy 14 (`FOUR_PLAYERS`, `duel.ts:24` y `:482`).
- **`sub_020520B0`** (`src/battle/battle_setup.c:310-388`, al que llama `sub_020522F0`):
  - Si **todos los huecos son 0**, copia **el equipo entero** de la partida (`Party_GetCount`), con huevos y debilitados. Con huecos, solo esos.
  - Copia la mochila, la Pokédex, las opciones y la ficha a sus propias copias del `setup`.
  - **`setup->gameStats` apunta a las estadísticas de la partida** (`Save_GameStats_Get`), no a una copia (ver la sección 7).
  - Pone el escenario «edificio» (`BATTLE_BG_BUILDING_1`, `TERRAIN_BUILDING`).
  - Sin conexión del juego, `sub_0203993C()` da 1 (`src/unk_02037C94.c:1420-1425`) y `sub_0203401C(1)` da 0: llama a `BattleSetup_SetAllySideBattlersToPlayer` (`asm/unk_02033AE0.s:835-857`).
- **Entrada y música** (`BattleSetup_GetTransitionAndMusicParam`, `asm/unk_020517A4.s:105-160`): con `TRAINER`, mira la clase de `trainers[1]`. Si no es una de las especiales (29-34, 43, 44) y no hay `FRONTIER`, da **37 con `DOUBLES` y 36 con `LINK`**: las de la conexión. No hace falta cargar entrenadores para esto [deducido: con la clase 0 sin cargar].

### Lo que pasa en el combate sin `FRONTIER` y no pasa hoy en los combates en pareja [confirmado]

`Battle_Run` (`src/battle/battle_022378C0.c:45-169`) y sus pasos en `asm/overlay_12_022378C0.s`:

- **Pantalla «VS» al empezar** (`ov12_0223A0D4` y `ov12_0223A260`, `:4266` y `:4467`): solo con `LINK`, sin `FRONTIER` y sin grabación. Carga el overlay 5 y, al acabar, **espera a la otra consola en el punto `0x3D`** (`sub_02037AC0(0x3D)` / `sub_02037B38(0x3D)`, `battle_022378C0.c:96-105`).
- **Pantalla del resultado al acabar** (`ov12_0223A3F0`, `:4663-4905`): con las mismas condiciones, suma las estadísticas de la sección 7 y abre `ov05_0221BA00`, que **espera a la otra consola en el punto `0x3E`** (`ov05_0221CAB8`, `asm/overlay_05.s:2068-2150`). Lee los nombres de las fichas del `setup` (`+0xF8`) y la ficha de la conexión con `sub_02034818`, que da NULL sin conexión; la pantalla lo comprueba (`ov05_0221BF08`, `:656-675`).
- `BSTATE_LINK_INIT` llama a `sub_02005BEC(1)` si el tipo no es exactamente `0x8F`, el de los combates en pareja (`battle_022378C0.c:62-64`). No se ha mirado qué hace.
- `BattleSystem_IsInFrontier` da falso sin `FRONTIER`. **El arreglo de la pantalla táctil (`FRONTIER_CHECK` / `NOT_FRONTIER`, `functions.ts`) no hace falta** [deducido].
- Las esperas a la otra consola van por paquetes 16 y 17, que el conector de ss-link ya pasa (`wire.ts`, `PACKET.arrived`/`all`) [deducido].

### Quién manda qué [confirmado en #47]

- Sin `FRONTIER`, el servidor no manda los rivales: **cada uno manda lo suyo** (ficha, equipo…) con los tipos 24 a 28 y 33 (`ov12_02239C28`). Todos están en la tabla de tamaños de `isSafe` (`wire.ts`). El 22, «se acabó», lo manda el servidor (`ov12_0224D504`, `battle_controller_player.c:3401-3410`), y `isSafe` solo lo acepta del 0 (`wire.ts:51`).
- **Solo el servidor ejecuta el combate.** `ov12_02238358` llama a `BattleContext_Main` solo si `BattleSystem+0x23FC` está puesto (`asm/overlay_12_022378C0.s:700-813`). Lo pone `ov12_0223A664` (`:4970-5100`) en la consola elegida. En los combates en pareja es el lado 0, y ss-link le pone los puestos `0, 1, 2, 3` (`become`, `duel.ts:479-482`) [deducido: mismo mecanismo con dos jugadores].

### Qué se reutiliza de `duo-battle/` y qué cambia [deducido, salvo lo citado]

| Pieza | Hoy (combate en pareja) | En un combate entre jugadores |
|---|---|---|
| Conector (8 funciones), `tick`, llamadas a funciones del juego, `connect` (monte 15, `syncInit`) | `program.ts`, `duel.ts` | Tal cual |
| `isSafe`, `readOut`, `takeIn` | `wire.ts` | Tal cual (los tipos son los mismos) |
| Entrada | El retado retiene un combate del juego (`asChallenged`); el compañero monta uno desde el mapa (`asPartner`, `duel.ts:416-466`) | **Las dos consolas por `asPartner`**: tarea quieta, `newSetup`, `fillLinkSetup`, `transition`, `music`, `newEncounter`, cambiar la tarea por `encounter` |
| Tipo y modo | `DUO_TYPE` = `0x8F`, modo 14 | 5 o 7, modo 0 o 7 |
| Entrenadores | `loadTrainers`, `split`, `addSpare`, `allySide` | Sobran: el rival es el otro jugador |
| Equipo | Los 3 primeros que pueden luchar (`TEAM`, `remember`) | Entero: huecos a 0 en `fillLinkSetup` |
| Equipo propio en el `setup` | `settle` y el cierre lo toman de `parties[side * 2]` (`program.ts:327` y `:491`, `lsls r0, r0, #3`): el sitio del compañero en un combate de cuatro | En un 1 contra 1, el del cliente está en `parties[1]`. El combate copia a `setup->party[i]` el equipo del luchador `i` al acabar (`ov12_0223843C`, `asm/overlay_12_022378C0.s:884-911`) |
| Al perder, el lado 1 | Va al Centro Pokémon (`program.ts:524-537`, salta a `Task_Blackout`) | Por conexión el juego no lleva a nadie al Centro (`Task_020508B8`) |
| Pantalla táctil | `calmTouchScreen` | Sobra |

**Huellas nuevas** (ninguna está en `PRINTS`; todas en el código fijo, donde busca `CodeFinder`, salvo lo del combate): `Task_020508B8` (estática en `src/encounter.c`) y `sub_02052444` si se quiere el cierre del juego, y los campos de `BattleSystem` de la sección 5 (`+0x2420`, `+0x23FC`, `+0x23FE`), que están en el overlay 12. No se ha comprobado que sean únicas ni que los desplazamientos sean los mismos en todas las versiones.

### Formato de red [confirmado en el ADR 0040]

- El canal `friend-panel.battle` **solo habla con la pareja mutua** y sus mensajes son los de un combate de la historia: `invite` lleva entrenadores, sus nombres y el escenario. Un reto con cualquiera de la sala y con opciones (apuesta, EXP, doble) no cabe en ellos. Cambiar el formato de red pide un ADR (CLAUDE.md, «Cuándo hace falta un ADR»).
- Lo que sí sirve: `data` (paquetes `[de quién, tipo, base64]` con `n` y `ack`), el ritmo de 12 mensajes por segundo y «el retado pone el orden», que aquí sería el servidor.
- `DuoBattle` (`capabilities.ts:169-200`) se organiza alrededor de un entrenador del juego que reta (`challenge`, `fightTogether`, `join`). Una capacidad nueva o cambiada también pide ADR.

## 2. Al acabar con EXP

### Lo que hace el juego [confirmado]

- Con `LINK` no hay experiencia (`BATTLE_TYPE_NO_EXP`), ni Pokérus (`ov12_0224D504`), ni desobediencia, ni mochila (#47).
- **`BattleSystem_CheckEvolution` solo mira las evoluciones si `winFlag` es ganar, capturar o huir el jugador** (1, 4 o 5; `src/battle/battle_system.c:701-723`). Con perder (2) o empate (3), **nadie evoluciona** aunque haya subido de nivel. Mira `setup->party[0]` y `setup->levelUpFlag`.
- La evolución (`BSTATE_EVOLUTION_*`, `battle_022378C0.c:137-163`) se hace **sobre la copia del combate** (`setup->party[0]`), antes de volver al mapa.

### Lo que hace ss-link en pareja, y qué cambia

- **`gains.ts`** cuenta quién se enfrenta a quién con las órdenes que el servidor manda a los clientes (`from === 0`, tipo 23, `gains.ts:79`). En un combate entre jugadores el servidor también es el lado 0, así que eso sirve [deducido]. Pero:
  - `mine = side * 2` y `FOES = [1, 3]` (`gains.ts:44`, `:67`) son los sitios de un combate de cuatro. En un 1 contra 1, el cliente es el luchador 1 y su rival el 0. En un doble sin `MULTI`, cada uno tiene dos a la vez en el campo (servidor 0 y 2, cliente 1 y 3) [deducido], y `Gains` sigue solo uno (`active`).
  - Multiplica ×1,5 «es de un entrenador» (`:123`), y suma Huevo Suerte, intercambiados, Repartir Experiencia y el reparto de experiencia del ADR 0044. Es lo que pide #55.
  - El rival que cae lo lee del combate en marcha (`foeAt`, `duel.ts`): en un combate entre jugadores, el equipo del otro.
  - **El freno es el nivel 100 y el nivel de antes del combate** (`gains.ts:120`, `Fighter.level`). El tope de nivel necesita el freno propio que ya describió #60, que corte a mitad de combate. `train` no dobla los EVs con Pokérus (observación de #60).
- **`settle`** (`program.ts:316-450`) suma experiencia y EVs, sube niveles (`tryLevelUp`, `calcStats`) y apunta los movimientos sin hueco para la app (`missed`), **sobre la copia del combate**. Después pone el equipo propio en `parties[0]` y escribe `levelUps` en `setup->levelUpFlag` (`+0x178`) para que el juego mire las evoluciones. Sirve si se arregla el sitio del equipo propio (sección 1). Por la regla de `BattleSystem_CheckEvolution`, **las evoluciones solo llegan a quien gana**.
- **El cierre** (`encounter`, en el paso 3 de `Task_StartEncounter`, `program.ts:469-545`) hace `merge` (`:577-610`): copia a la partida **el Pokémon entero** del combate, por su PID. Luego pone la partida delante y el juego la copia (`sub_0205239C`). Así la partida se queda con los PS, los PP, el estado y los objetos gastados del combate. **#55 pide lo contrario** (el equipo vuelve como estaba, más la EXP).
- **La tarea del juego para los combates por conexión** (`Task_020508B8`, `src/encounter.c:193-223`) **no copia nada del equipo**: solo la Pokédex (`sub_02052444`, `battle_setup.c:449-461`). Con ella el equipo vuelve como estaba, pero también se pierden la experiencia, los niveles y las evoluciones que se hicieron sobre la copia del combate [deducido].
- **`Task_StartEncounter`** (la que usa hoy ss-link, `src/encounter.c:115-172`), si el resultado no es ganar y el tipo no es `CAN_LOSE`, **acaba sin volver al mapa** (`Encounter_Delete; return TRUE`). Lo arregla el guion del entrenador, o en el lado 1 el salto de ss-link a `Task_Blackout`. `Task_020508B8` vuelve al mapa con cualquier resultado.

## 3. El dinero

- **Dónde [confirmado]:** `PlayerProfile` (`include/player_data.h:12-25`): nombre (16 bytes), `id` (`+0x10`), **`money` (`+0x14`, `u32`)**. Está en el bloque de la partida, en `+0x74` (`PROFILE_AT`, `index.ts:63`; `PROFILE.money = 20`, `duel.ts:35`). No va cifrado. El juego calcula la suma de comprobación al guardar, así que escribir en memoria basta para que llegue a la partida cuando el jugador guarde (como en el ADR 0030).
- **Funciones del juego [confirmado]** (`src/player_data.c:162-205`): `PlayerProfile_SetMoney` y `PlayerProfile_AddMoney` recortan a `MAX_MONEY` (999 999). `PlayerProfile_SubMoney` deja 0 si no llega. Ninguna está en `PRINTS`.
- **Lo que hace ya ss-link [confirmado]:** `pay` (`duel.ts:591-596`) escribe directo `min(MAX_MONEY, dinero + premio)` en la ficha de la partida cuando el combate ya ha acabado y se ha comprobado la partida (`check`). No hace falta ninguna huella ni dato de la versión.
- **Por conexión el juego no mueve dinero [confirmado]:** los guiones de ganar y perder saltan a `BATTLE_SUBSCRIPT_LINK_WIN_LOSE` antes de `PayPrizeMoney`, y Día de Pago (`_PAY_DAY_PICKUP`) solo se alcanza sin `TRAINER` (`subscript_0004_BattleWin.s:14-16`).
- **La cuenta de mamá [confirmado]:** `sub_0205239C` (`battle_setup.c:418-447`) llama a `sub_0205230C`, que, si está activado el ahorro, **pasa a mamá un cuarto de lo que haya subido** el dinero de la ficha del `setup` respecto a la partida. El cierre de ss-link pone antes la ficha de la partida en el `setup`, así que no sube nada. `Task_020508B8` no llama a `sub_0205239C`.

## 4. Quién ganó

- **Sin `FRONTIER`, cada consola calcula su resultado [confirmado]:** `BattleIOCmd_SetBattleResult` (`src/battle/battle_io_command.c:754-793`) suma los PS de los Pokémon que no son huevo de cada lado. Con los dos a 0, empate (3). Con el propio a 0, perder (2). Si no, ganar (1). Lo provoca `SetLinkBattleResult` (`subscript_0283_LinkWinLose.s`), al que llevan los guiones de ganar y perder con `LINK`. Con `FRONTIER` se copia el resultado que manda el servidor (`:765-766`).
- «Su lado» es el de cada consola (`BattleSystem_GetBattlerSide`, el bit 0 del tipo de luchador de esa consola, `battle_system.c:273-275`). Por eso las dos ven resultados opuestos, o empate las dos [deducido].
- **Dónde queda [confirmado]:** al acabar, `winFlag = battleOutcomeFlag & 0x3F` (`BattleSystem+0x2420` → `setup+0x14`, `ov12_0223843C`, `asm/overlay_12_022378C0.s:962-968`). ss-link ya lo lee en el cierre (`BOX.result`, `program.ts:485-486`). Constantes: `include/constants/battle.h:113-131`.

### Huir [confirmado]

- Con `TRAINER | LINK` (sin `FRONTIER`), elegir «Huir» **no pregunta** («¿Abandonar?» solo sale con `FRONTIER`) ni mira `CantEscape`, que devuelve falso con `LINK` (`battle_controller_player.c:538-565`; `overlay_12_0224E4FC.c:2716-2728`). `BattleTryRun` siempre sale con `LINK` (`:2794-2827`). Va antes que todo lo del turno (`battle_controller_player.c:655-664`). En un doble sin `MULTI`, huye todo el lado (`:577-580`).
- El guion de huida con `LINK` (`subscript_0003_RunAway.s`, `_076`) enseña el mensaje y quita `TRY_FLEE_WAIT`. En cada consola, `ov12_022619E4` (`asm/overlay_12_battle_controller_opponent.s:16085-16180`) mira quién ha huido:
  - solo los suyos: `0xC2` → **perder**;
  - solo los del otro: `0xC1` → **ganar**;
  - los dos: `0xC3` → **empate**.
- Con `TRY_FLEE`, el combate va directo al final (`ov12_0224D464`, `battle_controller_player.c:3372-3390`) **sin los guiones de ganar o perder** ni `SetLinkBattleResult`. El `winFlag` queda en 1, 2 o 3 por el `& 0x3F`. **Huir es perder, en las dos consolas**, como pide #55.

## 5. Irse a mitad

- **El servidor puede acabar el combate en cualquier momento [confirmado el código; sin probar]:** `BattleContext_Main` (`battle_controller_player.c:159-170`), en cada fotograma, si `battleOutcomeFlag` (`BattleSystem+0x2420`) no es 0 y no tiene `0x40`, salta al final (`CONTROLLER_COMMAND_42`, `ov12_0224D464`).
  - Con `1` (ganar), pasa por el guion de ganar: `LINK_WIN_LOSE` → `SetLinkBattleResult`, que hace que el cliente vuelva a calcular por PS.
  - Con `0x81` (`TRY_FLEE | WIN`), va directo a mandar el 22 y acabar, sin guiones, y el `winFlag` queda en 1.
  - ss-link ya sabe dónde está el `BattleSystem`: `[commandsPointer] + 8` (`COMMANDS_OWNER`, `duel.ts`).
- **El cliente acaba cuando le llega el paquete 22 [confirmado el código]:** el 22 es el primero de la tabla de paquetes del combate (`_020FFE30`, `asm/unk_02074E5C.s:9-45`). Su función, `sub_02075534` (`:1056-1070`), llama a `ov12_0223BC2C(…, 1)`, que pone `BattleSystem+0x23FE` (`battle_system.c:1030-1032`), y con eso acaba `ov12_02238358` (`asm/overlay_12_022378C0.s:780-812`). El cliente no ejecuta `BattleContext_Main`: su `winFlag` es lo que haya en `+0x2420` en ese momento. Para acabar como victoria en el cliente haría falta poner allí el resultado y entregarle un 22 «del 0» [deducido].
- **Después vienen las esperas [confirmado]:** sin `FRONTIER`, la pantalla del resultado espera a la otra consola (punto `0x3E`, sección 1). Si el otro se ha ido, alguien tiene que contestar por él, como hace `StandIn` con `arrived` (`stand-in.ts`).
- **Lo que hay hoy en ss-link [confirmado]:**
  - `StandIn` contesta solo por el lado 1 y como el luchador 2 (`PARTNER = 1`, `PARTNER_BATTLER = 2`, `stand-in.ts:9-12`), y elige luchar con el primer movimiento: no acaba el combate. Para huir, la respuesta a la orden 14 sería 4 (`BATTLE_INPUT_RUN`, `include/constants/battle_menu.h:87-90`) en vez de 1 [deducido].
  - Si se va el lado 1, el lado 0 sigue con `StandIn` (`gone`, `answerAlone`). Si se va el lado 0, el lado 1 vuelve a su punto de retorno (`wayBack`, ADR 0039; `duel.ts:220-230`) **sin resultado** (`void`): sin EXP y sin victoria.
  - Antes de cerrar, espera a que salga todo lo que el juego tenía por mandar (`untilBack`, `duel.ts:548-560`).

## 6. Libre y quieto

- **Lo que ya se usa [confirmado]:**
  - `Field.busy` es «el mapa tiene una tarea en marcha»: `FieldSystem->taskman != 0`, un menú, un diálogo, una puerta o un combate que empieza (`overworld/field.ts`). Lo vigila `watchField` (`field-watch.ts`), compartido con los amigos del mapa y la historia.
  - `Duel.inBattle()` (`duel.ts:134-140`) mira si la tarea del mapa es la de un combate (`battleTask`). Con él, `phase()` da `busy`.
  - `asPartner` espera a `field && !field.busy` hasta 60 s (`JOIN_MS`).
- **Quieto [confirmado]:** `asPartner` crea con `createFieldTask` una tarea que no hace nada (`wait`, `program.ts:457-467`) mientras la fase es `held`, solo si el mapa sigue sin tarea (la llamada lleva la condición `FIELD.task == 0`). Con una tarea del mapa en marcha el jugador no anda. Esa misma tarea pasa a ser la del combate (`duel.ts:459-462`).
- **Durante el combate** se sale del mapa (`CallTask_LeaveOverworld`) y la posición guardada en el bloque no cambia. Los demás, que leen esa posición (`POSITION`), lo ven quieto donde estaba [deducido].

## 7. La Pokédex y la ficha de entrenador

### Pokédex [confirmado]

- **En el combate no se apunta nada con `LINK`:** `BattleSystem_SetPokedexSeen` y `…Caught` no hacen nada si el tipo tiene `LINK` o `FRONTIER` (`battle_system.c:1331-1353`). Lo único que escapa es que un Burmy del propio lado apunta su forma como capturada (`:1340-1342`).
- Ninguna otra función del combate llama a `Pokedex_SetMonSeenFlag` (solo `battle_system.c`, `scrcmd_c.c`, `pokedex.c` y el overlay 112).
- `sub_02052444` solo hace `Pokedex_Copy(setup->pokedex, partida)`: **devuelve la misma Pokédex que se copió al montar** (`sub_020520B0`).
- **Conclusión:** en un combate entre jugadores, «lo que hace el juego solo» no apunta como vistas las especies del otro. Ya lo decía #47 («no se apunte nada en la Pokédex»).

### Ficha de entrenador [confirmado]

- La ficha (`asm/unk_02068FC8.s:104-160`) lee de `GameStats` los combates por conexión ganados (22 local + 27 Wi-Fi) y perdidos (23 + 28), y los intercambios (20 + 25) (`include/constants/game_stats.h`).
- **El combate los suma solo:**
  - `BSTATE_LINK_INIT` suma `GAME_STAT_LOCAL_LINK_BATTLES` (21) (`battle_022378C0.c:57-66`).
  - Al acabar, `ov12_0223A3F0` suma 22 si `winFlag` es 1, 23 si es 2, y 24 (empates y rendiciones) si es 3 o 5 (`asm/overlay_12_022378C0.s:4700-4766`). Solo con `LINK`, sin `FRONTIER` y sin grabación (`:4668-4680`). Usa Wi-Fi o local según `sub_02039998`, que sin conexión del juego da local.
  - Lo suma en `setup->gameStats`, **que es el de la partida** (`sub_020520B0`), así que llega a la partida cuando el jugador guarde.
- Los combates en pareja de hoy no lo suman: llevan `FRONTIER`.
- **Lo demás del cierre del juego:**
  - `Task_020508B8` suma además `SCORE_EVENT_LINK_BATTLE`.
  - Llama a `sub_0205087C` → `sub_02034AC0`, que apunta la victoria en la estructura de la conexión `_021D4130` (`asm/unk_02034354.s`). `sub_02034960` no hace nada si no existe.
  - Pero `sub_02034A20` recorre `sub_02037454` (`connectedCount`, que ss-link sustituye) y `sub_0203484C`, que **lee `_021D4130` sin mirar si existe** (`:706-720`). Con el `connectedCount` de ss-link a 2 leería fuera de sitio [deducido; sin probar].

## Lo que no se ha mirado o no se ha comprobado

- **Nada se ha comprobado con la ROM**: ni el montaje en las dos consolas, ni las pantallas de «VS» y resultado con el conector de ss-link, ni el final forzado escribiendo `+0x2420`, ni el 22 inyectado al cliente.
- Los desplazamientos de `BattleSystem` (`0x2420`, `0x23FC`, `0x23FE`) son de HeartGold US. ss-link ya da por iguales en todas las versiones otros de la misma estructura (`0x68`, `0x34`), pero estos no se han comprobado.
- Qué luchador y qué `setup->party[i]` le tocan a cada uno en un doble sin `MULTI`: deducido, no seguido instrucción a instrucción.
- `sub_02005BEC` y `sub_0203A880`, a los que llaman las pantallas de la conexión.
- Si `ov12_0223A664` elige como servidor al lado 0 con dos jugadores, como en los combates en pareja.
- Que las huellas nuevas (`Task_020508B8`, `sub_02052444`, `PlayerProfile_AddMoney`/`SubMoney`) sean únicas.
