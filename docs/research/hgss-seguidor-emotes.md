# HG/SS: el Pokémon que sigue y los bocadillos sobre un personaje

Investigación del issue #48 (mapa #45). Solo hechos, con su fuente; no propone diseño.

- **pret**: `github.com/pret/pokeheartgold`, commit `cc6319b4efcdd98a80d9e13f38849f9e1150dacb`. Las direcciones que se citan (`sub_0206…`, `ov01_022…`) son las de pret, que compila HeartGold y SoulSilver **en inglés de EE. UU.** (`heartgold.us/`, `soulsilver.us/`). No valen como direcciones de otra versión: solo para identificar la función.
- **ss-link**: `packages/engines/pokemon-hgss/src/overworld/` y los ADR 0028, 0029 y 0036.
- No se ha ejecutado el juego. Lo marcado como **sin comprobar** necesita la ROM.

## 1. Cómo crea y mueve el juego al Pokémon que te sigue

### Se crea con la misma función que usa ss-link

- `FollowMon_CreateMapObject` (`src/follow_mon.c`, `static`) llama a `MapObject_Create(manager, x, y, direction, FollowMon_GetSpriteID(species, form, gender), 0x30, MAP_NOTHING)`. Es la misma función que ss-link llama para cada amigo (`create` en `overworld/game-code.ts`, con `movement` 0 y el mapa en marcha).
- Después, sobre el personaje recién creado:
  - `MapObject_SetID(…, obj_partner_poke)`: número **253** (`include/constants/scrcmd.h`). El protagonista es el 255; los de ss-link, del 232 al 238 (`overworld.ts`).
  - `MapObject_SetScriptID(…, std_following_mon)`: el guion que se ejecuta al hablarle.
  - `MapObject_SetEventFlag(…, 0)` y `MapObject_SetType(…, 0)`.
  - `FollowMon_SetObjectParams`: `param[0]` = especie, `param[1]` = datos de tamaño de `fielddata/tsurepoke/tp_param` (`FollowMon_SetObjectForm`), `param[2]` bit 0 = variocolor (`FollowMon_SetObjectShiny`).
  - Marcas `MAPOBJECTFLAG_UNK13 | MAPOBJECTFLAG_KEEP` (bits 13 y 10), quita `UNK7` y `UNK8`, `SetFlag29`, y `sub_02069DC8(…, TRUE)`.
- `MAPOBJECTFLAG_KEEP` hace que el personaje no se borre al cambiar de mapa (`sub_0205E104`, `src/map_object.c`). Los amigos de ss-link se crean sin ella.
- En `LocalMapObject` (`include/map_object.h`) los `param[3]` están en `+0x38`, `+0x3C` y `+0x40`: son campos normales del personaje, como la orden de movimiento (`+0xA4`) que ss-link ya escribe en `field.ts`.

### Qué dibujo lleva

- `FollowMon_GetSpriteID(species, form, gender)` (`src/follow_mon.c`): `SPRITE_FOLLOWER_MON_BULBASAUR` (428) + desplazamiento de la especie (`sModelIndexLUT`), +1 si tiene forma hembra (`sFemaleFlagLUT`) o + forma (`sFormMaxLUT`). Con una especie fuera de rango, o pasado de `SPRITE_FOLLOWER_MON_ARCEUS_DARK` (993), devuelve 428.
- Los dibujos del 428 al 993 están en la tabla general de dibujos del mapa (`asm/overlay_01_sprite_data.s`), cada uno con su modelo `MMODEL_FOLLOWER_MON_*` (`include/constants/mmodel.h`). Para el juego, crear un personaje con uno de esos números es igual que con cualquier otro dibujo. Los del protagonista son `SPRITE_HERO` = 0 (`include/constants/sprites.h`), los mismos que usa ss-link.
- **Variocolor y tamaño solo con el número 253.** `ov01_0220553C` y `ov01_02205808` (`asm/overlay_01_022053EC.s`) solo miran el bit de variocolor de `param[2]` si el número del personaje es 253, 250 o 251 (los dos de la guardería). `ov01_02205584`, `ov01_022055B0` y `ov01_022055DC` solo leen los datos de tamaño de `param[1]` si el número es 253; con cualquier otro devuelven 0. Un personaje con un dibujo de Pokémon y otro número se dibuja sin esas dos cosas.
- Para el juego, «el Pokémon que sigue» es **el primer personaje activo con el número 253**: `MapObjectManager_GetFirstActiveObjectByID(…, 253)` en `FollowMon_ChangeMon` (`src/follow_mon.c`) y `ov01_021F771C` (`asm/overlay_01_021F72DC.s`).

### Cómo se mueve: sigue solo a tu protagonista

- El movimiento `0x30` (entrada 48 de `_020FD1F4`, `asm/unk_data_020FCBD8.s` → `_020FD0A8` → `sub_020658D4`, `sub_02065900`, `sub_02065998`, en `asm/unk_020658D4.s`) es el de seguir.
- Ese código lee **al protagonista local**: `FieldSystem_GetPlayerAvatar`, `PlayerAvatar_GetXCoord`/`GetZCoord`, `PlayerAvatar_GetPreviousXCoord`/`GetPreviousZCoord`, `PlayerAvatar_GetFacingDirection`. También escribe el estado único `fieldSystem->followMon` (`sub_020659CC`: `effectTimer`, `duration`, `parentData`).
- Un segundo personaje con el movimiento `0x30` seguiría a tu protagonista y compartiría ese estado. Los amigos de ss-link se crean con el movimiento 0 y se mueven con órdenes escritas en su memoria (`giveOrder`, `field.ts`).

### El estado del Pokémon que sigue (uno por partida)

- `FieldSystem` + `0xE4` es `FollowMon` (`include/field_system.h`): `mapObject` (`+0x00`), `species` (`+0x10`), `gender` (`+0x14`), `active` (`+0x16`), `shiny` (`+0x17`), `form` (`+0x18`). ss-link lee hoy los primeros `0x70` bytes de `FieldSystem` (`FIELD.size`, `field.ts`).
- `FollowMon_IsVisible` es cierto cuando el bit 9 de las marcas está **quitado** (`MapObject_CheckVisible`, `src/map_object.c`). pret lo llama `MAPOBJECTFLAG_VISIBLE`, pero puesto significa oculto. ss-link ya lo usa así (`FLAG.hidden`, `field.ts`).
- Si se puede ver en un mapa lo decide `FollowMon_GetPermissionBySpeciesAndMap(species, mapNo)` (`src/follow_mon.c`), con datos de la ROM:
  - `MapHeader_GetFollowMode(mapNo)`: `MAP_FOLLOWMODE_PREVENT` (no), `MAP_FOLLOWMODE_HEIGHT_RESTRICT` (solo si `tp_param` dice que no es grande) o `MAP_FOLLOWMODE_ALLOW` (sí).
  - Diglett y Dugtrio, nunca en la Torre Campana (`FollowMon_DiglettPermissionCheck`).
- En bici o haciendo Surf se oculta: `sub_0206A054` en `FollowMon_InitMapObject` y `sub_0206A040` en `FollowMon_ChangeMon`.

### Las funciones públicas del juego no sirven tal cual para un amigo

- `FollowMon_InitMapObject` (al entrar en el mapa, `sub_0205316C` de `src/field_warp_tasks.c`) y `FollowMon_ChangeMon` (al cargar la partida, `sub_0205323C`):
  - leen el **equipo local** (`GetFirstAliveMonInParty_CrashIfNone`);
  - reescriben `fieldSystem->followMon`;
  - escriben en la partida (`Save_FollowMon_SetUnused2bitField`, sección `SaveFollowMon` de `include/save_follow_mon.h`);
  - y, vía `FieldSystem_UnkSub108_Set`, ponen a 0 el ánimo (`MON_DATA_MOOD`) del Pokémon del equipo si cambia la especie o el `personality`.
- `FollowMon_SetObjectParams` y `sub_02069F0C` solo tocan los `param` del personaje que reciben.
- `FollowMon_CreateMapObject` es `static`. **Sin comprobar**: si existe en la ROM como función aparte o el compilador la mete dentro de `FollowMon_InitMapObject`.

## 2. Los bocadillos del juego

Hay dos efectos del mapa que dibujan algo encima de **cualquier** personaje (reciben un `LocalMapObject *`). Los dos están en la lista de efectos que el mapa carga siempre (`defaultFieldEffectRenderers`, `asm/overlay_01_data_02208BFC.s`, usada en `ov01_021E64A4` de `src/field/fieldmap.c`): el 9 y el 18 (`0x12`).

### «!» y «?»: efecto 9, con una orden de movimiento

- `ov01_02200540(obj, tipo, sonido)` (`asm/overlay_01_022001E4.s`): `tipo` 0 = «!», 1 = «?» (dos contadores aparte, `ov01_02200238`). Con `sonido` = 1 suena `SEQ_SE_DP_DECIDE` (`ov01_0220059C`).
- Lo lanzan las órdenes de movimiento, el mismo mecanismo con el que ss-link ya mueve a los amigos (escribir la orden en `+0xA4`):
  - orden **75** `MOVEMENT_EMOTE_EXCLAMATION` («!»): `MapObjectMovementCmd075_Step0` → `sub_02062F48(obj, 0)`;
  - orden **103** `EmoteQuestionMark` («?»): `MapObjectMovementCmd103_Step0` → `sub_02062F48(obj, 1)`;
  - las dos con `sonido` = 1 (`asm/unk_02062108.s`, `include/constants/movements.h`, `asm/macros/movement.inc`).
- `MapObjectMovementCmd075_Step1` espera a que el efecto acabe (`ov01_022003F4`), lo borra (`sub_02068B48`) y la orden termina (`MapObjectMovementCmd098_Step2`). El efecto sube, se queda 30 fotogramas (`0x1e`, `ov01_02200614`) y acaba. Mientras dura, sigue la posición del personaje en cada fotograma.
- En los guiones de pret (`files/fielddata/script/scr_seq/*.s`), `EmoteExclamationMark` sale 222 veces y `EmoteQuestionMark` ninguna.
- `EmoteExclamation2` (153, `asm/macros/movement.inc`) **no es una orden válida**:
  - la tabla `gMovementCmdTable` tiene 113 entradas (0 a 112);
  - `MapObject_RunMovementCommand` (`asm/unk_02062108.s`) indexa sin comprobar el límite;
  - ningún guion la usa.

### Los 14 bocadillos de emoción: efecto 18 (`0x12`), con una llamada

- Es el bocadillo que sale sobre el Pokémon que sigue al hablarle. `Task_FollowMonInteract` (`asm/overlay_02_02248728.s`) lee de `a/2/2/1` (`NARC_a_2_2_1`, `ov02_0224F880`) hasta 5 pasos de 8 bytes. En cada paso, el byte 6, del 1 al 14, elige el bocadillo (`ov02_0224FB54`: `ov01_02203AB4(fieldSystem, obj, byte6 − 1)`).
- `ov01_02203AB4(fieldSystem, obj, tipo)` (`asm/overlay_01_02203A18.s`, `include/overlay_01.h`) solo abre una tarea (`TaskManager_Call` sobre `fieldSystem->taskman`). `TaskManager_Call` (`src/task.c`) usa la tarea en marcha, así que **necesita que haya una**. Esa tarea llama a `ov01_02203A48(obj, tipo)`.
- `ov01_02203A48(obj, tipo)` crea el efecto directamente, sin tarea:
  - **Solo uno a la vez en todo el mapa**: si ya hay uno, devuelve 0 sin hacer nada (campo `+4` del efecto 18).
  - Suena siempre `SEQ_SE_DP_DECIDE` (`ov01_02203BB4`).
  - Sigue al personaje en cada fotograma (`ov01_02203CB8`), espera a que termine su animación y se borra solo (`ov01_021F1640`).
- Los 14 tipos (0 a 13) son pares de recursos de `a/1/0/3` (`NARC_a_1_0_3`, efectos del mapa; `NARC_New(0x67)` en `asm/overlay_01_021F1348.s`): de `2, 0x96` a `15, 0xA3` (tabla `ov01_02209544`). **Sin comprobar** qué dibujo es cada uno: el código no lo dice; hay que mirarlo en la ROM.

### Si el personaje desaparece con un bocadillo encima

- Los dos efectos guardan el número y el mapa del personaje y comprueban en cada fotograma que sigue siendo él (`sub_0205F0A8`, `src/map_object.c`, en `ov01_02200614` y `ov01_02203CB8`).
- Si no lo es, llaman a `GF_AssertFail` y siguen leyendo ese hueco.
- `GF_AssertFail` (`src/error_handling.c`) solo reinicia el juego si `sub_02037D78()` es cierto; en otro caso no hace nada. `sub_02037D78` también decide en `src/communication_error.c`. **Sin comprobar**: si es cierto durante los combates en pareja de ss-link, que usan el modo por conexión del juego (ADR 0038).

## 3. Qué puede acabar en el `.sav` (ADR 0036)

- **El Pokémon que sigue se guarda como un personaje más.** `FieldSystem_SyncMapObjectsToSaveEx` (`src/map_object.c`) copia a la partida todos los personajes activos, con sus `param` (`SavedMapObject_InitFromLocalMapObject`). Es la función única de los ADR 0028 y 0036.
- Al cargar, `FieldSystem_RestoreMapObjectsFromSave` (`src/save_local_field_data.c`) los recrea todos, y `FollowMon_ChangeMon` vuelve a enganchar el de número 253.
- Un personaje de ss-link con un dibujo de Pokémon queda en la misma situación que los amigos de hoy: lo cubren las reglas de los ADR 0028 y 0036.
- `MapObject_Delete` (la `remove` de ss-link) pone la bandera del evento del personaje (`FieldSystem_FlagSet`, en la partida). Con la bandera 0 no hace nada: `Save_VarsFlags_GetFlagAddr` devuelve NULL (`src/save_vars_flags.c`). `MapObject_Create` y `FollowMon_CreateMapObject` la dejan en 0.
- Escriben en la partida, así que **no se deben llamar para un amigo**:
  - `FollowMon_InitMapObject`, `FollowMon_ChangeMon` y `FieldSystem_UnkSub108_*`: la sección `SaveFollowMon` y el ánimo del Pokémon del equipo;
  - el guion de hablar con el Pokémon que sigue: `Task_FollowMonInteract` puede dar un accesorio (`FashionCase_GiveFashionItem`), poner la bandera `SetFlag99C` y cambiar datos del Pokémon (`SetMonData`).
- Los bocadillos (efectos 9 y 18) no tocan la partida: en `asm/overlay_01_022001E4.s` y `asm/overlay_01_02203A18.s` no hay ninguna llamada a `Save_*`, `SetMonData` ni `FieldSystem_FlagSet`.
- Las órdenes 75 y 103 cambian la orden en curso del personaje: el mismo campo que ss-link ya escribe.

## 4. Huellas y versiones

- ss-link busca las huellas en `CODE_PART` (`0x02000000`–`0x02110000`, `code-finder.ts`), el código fijo del ARM9. En pret están ahí:
  - `MapObject_Create` y `MapObject_Delete`;
  - `FollowMon_*`: `0x02069xxx`;
  - `MapObjectMovementCmd075_Step0`: `0x02062F94`;
  - `MapObject_RunMovementCommand`: `0x0206245C`.
- **Los bocadillos y los dibujos del Pokémon que sigue están en el trozo 1** (`Overlay field` en `main.lsf.in`, con `src/field/fieldmap.c`). En pret, desde `0x021E5xxx`, **fuera de `CODE_PART`**:
  - `ov01_02200540` («!» y «?»), `ov01_02203A48` y `ov01_02203AB4` (los 14 bocadillos);
  - las comprobaciones de número 253 (`ov01_0220553C`, `ov01_022055DC`…).
- Ese trozo está cargado mientras hay un mapa en marcha. ss-link ya encuentra código en un trozo: el reparto de experiencia lo hace en el 12, leído de la ROM (`exp-share/code.ts`, ADR 0044).
- **Para el «!» y el «?» no hace falta encontrar ninguna función.** Son números de orden (75 y 103) que el código fijo traduce con su tabla, como las de andar que ss-link ya usa (`ORDER` en `overworld.ts`). Lo que sí depende de la versión es que la tabla sea la misma. En pret no hay `#ifdef HEARTGOLD` en `asm/unk_02062108.s` ni en `asm/unk_data_020FCBD8.s`. **Sin comprobar** en otras regiones e idiomas.
- No hay `#ifdef HEARTGOLD` en `src/follow_mon.c`, `src/map_object.c`, `asm/overlay_01_022001E4.s`, `asm/overlay_01_02203A18.s`, `asm/unk_020658D4.s` ni `asm/overlay_01_022053EC.s`. En `asm/overlay_02_02248728.s` sí, pero en otra parte del archivo (líneas 3282 a 3308), lejos de `Task_FollowMonInteract`.
- **Sin comprobar con ROMs**, y solo se puede hacer con ellas:
  - que cada huella nueva aparezca exactamente una vez en cada versión (HG/SS, ES/EN);
  - que los números de dibujo 428 a 993 sean los mismos;
  - que el número 253 sea el mismo.
  pret solo compila las de EE. UU.

## 5. Lo que ya dice ss-link

- ADR 0028: cada amigo es un personaje del juego creado con `MapObject_Create` mediante `GameCaller`, con número del 232 al 238, atravesable y no permanente. Se mueve escribiendo órdenes. Con una tarea del mapa en marcha se quitan.
- ADR 0029: `WireActor` lleva `look` (`boy`, `girl`) y `pace` (`walk`, `run`, `bike`). Según sus consecuencias, «añadir aspectos o pasos (Surf, el Pokémon que sigue) pide subir la versión del mensaje».
- ADR 0036: los amigos siguen durante los guiones que no guardan, y se les quita la marca de quietos (`FLAG.paused`) porque los mueve otro jugador.
- `docs/superpowers/specs/2026-12-13-amigos-en-el-mapa-design.md` dejó fuera «el Pokémon que sigue a cada uno […], los gestos y hablarle con A».
