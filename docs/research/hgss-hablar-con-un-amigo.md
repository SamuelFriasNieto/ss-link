# Pulsar A ante el personaje de un amigo en HG/SS

- Fecha: 2026-12-18
- Ticket: #67 (mapa #45)
- Fuentes: el desensamblado [pret/pokeheartgold](https://github.com/pret/pokeheartgold) en el commit `9091ec2360d113897e05cfcca6c89189289cd717` (las direcciones `sub_XXXXXXXX` y `ov01_XXXXXXXX` son las de HeartGold US), y el código y los ADR de ss-link en `main` (`3ee8071`).
- Solo hechos, sin diseño. No se ha ejecutado el juego: lo marcado **sin comprobar** necesita la ROM.

## Resumen

- **Hoy, pulsar A ante un amigo en el mapa no hace nada visible, y no se cuelga.** El juego encuentra al personaje y lanza su guion, el número 0. El 0 lleva a un guion vacío (`scr_seq_0140`: solo `End`). La tarea se crea y se acaba en el mismo fotograma, antes de que ss-link pueda leer la memoria.
- **El juego ya dice a quién se habla, pero solo mientras dura el guion.** Al lanzarlo apunta el personaje (`lastInteracted`, en `+0x2C` del entorno del guion) y su número (`VAR_SPECIAL_LAST_TALKED`, el 232–238 de cada amigo). Con el guion 0 esa información se borra en el mismo fotograma.
- **El número de guion es un campo del personaje** (`scriptId`, `+0x20` de `LocalMapObject`). Se escribe igual que el número y las marcas que ss-link ya escribe, sin llamar al juego. El juego lo usa así para el Pokémon que sigue (`std_following_mon`). Pero el número solo elige guiones que ya están en los archivos de la ROM: del 1 al 1999, los del mapa en marcha, que cambian con el mapa, y del 2000 en adelante, los comunes.
- **Mientras haya cualquier tarea del mapa, el jugador no se mueve ni puede hacer nada más** (`FieldSystem_IsPlayerMovementAllowed`). No hay entrenadores que te vean, ni encuentros, ni llamadas, ni menú. Un guion que no guarda no escribe nada en la partida, y los amigos siguen en el mapa durante ese guion (ADR 0036). Con otra tarea, desaparecen todos, también el amigo con el que se habla.
- **El juego tiene su propia versión de «hablar con otro jugador»: la Sala Unión.** Allí los personajes de los demás jugadores tienen un guion del mapa que bloquea a todos, gira al otro y saca un menú (combatir, intercambiar…). Ese guion solo existe en el mapa de la Sala Unión.
- **Todo lo que haría falta encontrar está en el código fijo**, donde busca `CodeFinder`, salvo `FieldInput_Process`, que está en el overlay del campo. No se ha comprobado ninguna huella nueva.
- **Blanco/Negro:** no se ha leído su código. Hoy no tiene ni personajes de amigos en el mapa (`OVERWORLD`).

## 1. Qué hace hoy el juego al pulsar A ante un amigo

### Cómo se crea un amigo (ss-link)

- `overworld.ts` llama a `MapObject_Create(manager, x, z, facing, sprite, 0, map)` con `GameCaller`. Después, el propio código del enganche le pone el número del amigo (`objeto.id`, 232–238) y la marca `noCollision` (bit 18) (`game-call.ts`, `tag`).
- En pret, `MapObject_Create` → `MapObject_CreateWithParams` (`src/map_object.c`) monta un `ObjectEvent` con **`type` 0, `eventFlag` 0 y `scriptId` 0**, y crea el personaje con él. ss-link no toca después ni el tipo ni el guion.

### Qué pasa al pulsar A (`src/field/field_control.c`, overlay `field`)

1. `FieldInput_Update`: con el protagonista parado (`PLAYER_MOVE_STATE_END` o `NONE`) y sin X, Y ni el menú táctil, la A pone `fieldInput->interact`.
2. `FieldInput_Process`: antes de mirar la A hace otras cosas (guiones del mapa, entrenadores que te ven, pasos, Concurso de Bichos, Fuerza/Cascada, encuentros, carteles). Si ninguna lanza nada y hay `interact`:
   - `sub_0203DC64(fieldSystem, &objeto)` (`asm/unk_0203DB6C.s`, código fijo) busca al personaje de delante:
     - `FieldSystem_GetFacingObject`: la casilla de delante (una más allá si es un mostrador, `sub_0205B700`) y `MapObjectManager_GetFirstObjectWithXAndZ(manager, x, z, FALSE)`: **el primer personaje activo** del gestor con esa casilla actual (`src/map_object.c`).
     - Además, el personaje no puede tener el bit 19 (`MapObject_CheckFlag19Disabled`), y su altura (`MapObject_GetPositionVectorYCoordUInt`) tiene que ser igual a la del protagonista (`sub_0203DBD4`).
   - Si lo encuentra: si el tipo no es 9, `StartMapSceneScript(fieldSystem, MapObject_GetScriptID(objeto), objeto)`; con tipo 9, el guion 0. Devuelve 1.
3. `FieldSystem_Control` (`src/field_system.c`), al ver ese 1: quita el nombre del mapa y el cartel, y llama a `sub_0205CF44`, `ov01_021F2F24` y `ov01_021F6830`.
4. `StartMapSceneScript` (`src/script_manager.c`) crea el entorno del guion (`ScriptEnvironment_New`) y `SetupScriptEngine` apunta:
   - `env->lastInteracted = objeto` y `env->activeScriptNumber = guion`;
   - `specialVars[VAR_SPECIAL_LAST_TALKED]` = `MapObject_GetID(objeto)`, el número del personaje.

   Después crea la tarea del mapa `Task_RunScripts` con `FieldSystem_CreateTask`.
5. **En el mismo fotograma** `FieldSystem_Main` llama a `FieldSystem_RunTaskFrame` después de `FieldSystem_Control`. `Task_RunScripts`, en su estado 0, crea el contexto y sigue sin esperar al estado 1, que ejecuta órdenes hasta que una pide esperar.
6. El guion 0: `LoadScriptsAndMessagesByMapId` lleva el 0 a `scr_seq_0140` con los textos `msg_0184`. Ese archivo (`files/fielddata/script/scr_seq/scr_seq_0140.s`) solo tiene `scr_seq_0140_000: End`. `ScrCmd_End` para el guion, `Task_RunScripts` libera todo (`env->check = 0`, `Heap_Free(env)`) y devuelve TRUE. `FieldSystem_RunTaskFrame` borra la tarea.

**Resultado (leído en el código, sin comprobar con la ROM):** el jugador no ve nada. No hay bocadillo, nadie gira (el guion no tiene `LockAll` ni `FacePlayer`) y no se cuelga. El juego carga y libera el archivo 140 del NARC de guiones. Entre fotogramas no queda ninguna tarea ni ningún entorno de guion que ss-link pueda leer.

### Casos en los que no encuentra al amigo (sin comprobar)

- **Si en la casilla hay otro personaje antes en la lista**, devuelve ese. Los amigos son atravesables (bit 18) y pueden pisar la casilla de un personaje del juego. Su hueco en la lista del gestor depende de cuándo se crearon.
- **Mientras el amigo anda**, cuenta su casilla actual (`currentX`/`currentZ`), no la anterior (`checkPrevious` = FALSE).
- **Altura:** el amigo tiene que estar a la misma altura que el protagonista. No se ha comprobado que la de los amigos coincida en mapas con desniveles. Se crean con `y` = 0 en el `ObjectEvent`.
- En la Sala Unión, el Coliseo y la Torre Batalla el juego usa otras funciones de entrada (`FieldInput_Process_UnionRoom`, `_Colosseum`, `_BattleTower`, según `fieldSystem->mapLoadType`). Las tres también lanzan `MapObject_GetScriptID` del personaje de delante.

## 2. Cómo enterarse de que el jugador habla con ese amigo

Datos del juego que dicen con quién se habla:

| Qué | Dónde | Cuánto dura |
|---|---|---|
| Número del personaje (232–238) | `env->specialVars[VAR_SPECIAL_LAST_TALKED - 0x8000]` (`0x800D`) | mientras exista el entorno del guion |
| Puntero al personaje | `env->lastInteracted`, `+0x2C` de `ScriptEnvironment` (`include/script.h`: `check` 0, `activeScriptNumber` `+0xA`, `scriptContexts` `+0x38`, los mismos que ya lee `overworld/script.ts`) | ídem |
| Número del guion | `env->activeScriptNumber` (`+0xA`) | ídem |
| La tarea | `fieldSystem->taskman` (`FIELD.taskman` = `+0x10`, `field.ts`), con `func` = `Task_RunScripts` y `env` en `+12` (`TASK.env`, `script.ts`) | ídem |

Lo que hay en el juego para que ese momento dure o se note:

- **El guion del personaje es un dato.** `scriptId` está en `+0x20` de `LocalMapObject` (`include/map_object.h`). `MapObject_SetScriptID` solo lo escribe (`object->scriptId = scriptId`). `type` está en `+0x18`. ss-link ya escribe `id` (`+0x08`) y `flags` (`+0x00`) de sus personajes.
- **Qué guion elige cada número** (`LoadScriptsAndMessagesByMapId`, `sScriptBankMapping`):
  - 0: `scr_seq_0140`, el vacío;
  - del 1 al 1999: el guion `n − 1` del **archivo del mapa en marcha** (`MapHeader_GetScriptsBank`). Cambia de un mapa a otro;
  - del 2000 en adelante, por tramos: archivos comunes (`_std_misc` 2000 → `scr_seq_0003`, `_std_bookshelves` 2500 → `scr_seq_0001`, `_std_following_mon` → `scr_seq_0163`, …, hasta `_std_scratch_card` → `scr_seq_0263`).

  Un número de guion **solo puede elegir guiones que ya están en la ROM**. Todos se copian del NARC `fielddata/script/scr_seq` al montón.
- **El precedente del Pokémon que sigue:** `FollowMon_CreateMapObject` (`src/follow_mon.c`) crea su personaje con `MapObject_Create` y le pone `MapObject_SetScriptID(…, std_following_mon)`. Su guion (`scr_seq_0163.s`) empieza con `PlaySE`, `LockAll`, `FollowMonFacePlayer` y `FollowMonInteract`.
- **El intérprete ejecuta bytecode desde cualquier dirección.** `SetupBytecodeScript(ctx, ptr)` y `ScriptRunByIndex` solo mueven `ctx->script_ptr` (`src/script.c`, `src/script_manager.c`), y hay 853 órdenes (`COMMANDS` en `script.ts`). Pero `CreateScriptContext` siempre parte de un archivo del NARC.
- **El juego espera de forma nativa con `Wait frames, var`** (orden 3, `ScrCmd_Wait` en `src/scrcmd_c.c`): pone `var` = `frames` y, en cada fotograma, `RunPauseTimer` le resta 1 hasta llegar a 0. La variable sale de `GetVarPointer`: las `0x8000+` están en el entorno del guion y las `0x4000+` en los datos de la partida.
- **Llamar al juego:** `GameCaller` (`game-call.ts`, ADR 0028) llama a cualquier función con hasta 7 datos, enganchado a la tarea del protagonista. `StartMapSceneScript(fieldSystem, guion, objeto)` tiene 3. `FieldSystem_CreateTask` exige que no haya otra tarea (`GF_ASSERT(fieldSystem->taskman == NULL)`).
- **Cambiar código:** `Memory.writeCode` (ADR 0037) cambia funciones ya ejecutadas, con una pausa de unos 55 ms. ADR 0028 dice que `GameCaller` no se exporta: otra funcionalidad que lo necesite pasa por una capacidad del motor, con su ADR.
- **La A la pone la app.** `Emulator.setInput` (`packages/core/src/ports.ts`) recibe los botones en cada fotograma, así que la app sabe cuándo se pulsa A. Lo que no sabe sin leer el juego es si había un amigo delante ni si el juego lo ha aceptado (pasos 1 y 2).
- **El contrato de hoy no tiene nada para esto.** `Overworld` (`packages/families/pokemon/src/capabilities.ts`) solo tiene `self()` y `show(friends)`, que devuelve a quién se ve.

**Dónde están las funciones** (`main.lsf.in`): `sub_0203DC64`, `FieldSystem_GetFacingObject`, `StartMapSceneScript`, `SetupScriptEngine`, `Task_RunScripts`, `LoadScriptsAndMessagesByMapId`, `ScrCmd_*` (`scrcmd_c.c`) y `MapObject_*` están en el **código fijo** (`Static main`), donde busca `CodeFinder` (`CODE_PART`, `0x02000000`–`0x02110000`). `FieldInput_Process` está en el **overlay `field`** (`src/field/field_control.c`), que solo está cargado con el mapa en marcha. No se ha comprobado que ninguna huella nueva sea única.

## 3. Dejar al jugador quieto y devolverle el control

- **Con una tarea del mapa, el jugador no hace nada.** `FieldSystem_IsPlayerMovementAllowed` es `!processManager->isPaused && runningFieldMap && !FieldSystem_TaskIsRunning` (`src/field_system.c`). Sin ella no se llama a `FieldInput_Update`, `FieldInput_Process` ni `PlayerAvatar_MoveControl`. Por eso, mientras dura la tarea, no hay entrenadores que te ven, encuentros, carteles, menú START, objeto registrado ni llamadas del Pokégear: todo eso sale de `FieldInput_Process`.
- **La otra forma de pararlo** es `processManager->isPaused`: `sub_0203E2F4` lo pone y `sub_0203E30C` lo quita. También llaman a `sub_02037504`/`sub_020374E4`, que no se han seguido (por los nombres vecinos, de la comunicación). Las tareas siguen corriendo (`FieldSystem_Main` no mira `isPaused`).
- **Los personajes del juego:** `LockAll` (`ScrCmd_LockAll`) con `lastInteracted` llama a `ScrCmd_LockLastTalked`. Este para a todos (`MapObjectManager_PauseAllMovement`) y espera a que el protagonista y el personaje con el que se habla acaben su paso. `ReleaseAll` los suelta (`MapObjectManager_UnpauseAllMovement`). A los amigos ss-link les quita la marca de pausa en cada fotograma (`overworld.ts`, ADR 0036).
- **Un guion que no guarda no escribe en la partida.** Los personajes del mapa solo se copian a la partida con el menú START, `SaveGameNormal` y `ScrCmd_579` (ADR 0036). `Task_RunScripts` libera su entorno al acabar, y no deja nada a medias en la partida.
- **Qué hace ss-link con esa tarea** (`overworld.ts`, `script.ts`):
  - **Amigos en el mapa:** siguen si la tarea es un guion empezado directamente (`caller` 0, como con `FieldSystem_CreateTask`), con la marca de guion, y cuyos archivos no guardan. El guion 0 (archivo 140) cumple eso. Con cualquier otra tarea se quitan todos, también aquel con el que se habla.
  - **Historia compartida** (ADR 0030): no escribe en la partida mientras haya cualquier tarea (`field.busy`).
- **Estados:** si el jugador guarda un estado con el guion en marcha, al cargarlo el juego sigue en ese guion. ADR 0037 ya lo avisa para lo que cambie código («quien lo use tiene que reconocer lo suyo al cargar uno»).

## 4. Ofrecer otras cosas al hablar con un amigo (un menú «Combatir / Intercambiar»)

- **Lo que se entera de con quién se habla** (sección 2) da el número del amigo, y no depende de lo que se ofrezca después.
- **Un menú dentro del juego** sale de un guion. Usa `MenuInitStdGmm`/`MenuItemAdd` o `ScrCmd_064`/`ScrCmd_066` con **textos del archivo de mensajes que va con ese guion** (`ctx->msgdata`).
- **La Sala Unión es el precedente.** En su mapa, al hablar con otro jugador, `FieldInput_Process_UnionRoom` pausa la comunicación (`sub_020380B0`) y lanza el guion del personaje (`scr_seq_0957_UNION.s`, `scr_seq_UNION_003`). Ese guion hace `LockAll` y `FacePlayer`. Después **sabe qué jugador es por el número del personaje**: `ScrCmd_268` y `ScrCmd_274` (`src/scrcmd_c.c`) leen `MapObject_GetID(lastInteracted)` y lo buscan en el estado de la Sala Unión (`fieldSystem->unk80`, `sub_0205A200`/`sub_0205A284`). Al final saca un menú: `ScrCmd_064` abre la ventana y cada `ScrCmd_066 texto, valor` añade una opción con un texto de `msg_0738_UNION`. De ahí salen el intercambio (`ScrCmd_161`) y el combate (`ScrCmd_350`, `ScrCmd_230`) (ver `docs/research/hgss-conexion.md` en la rama `research/hgss-conexion`).
  - Esos guiones solo se pueden elegir con un número del 1 al 1999 **en el mapa de la Sala Unión**: fuera de él, el mismo número es otro guion. `ScrCmd_268` y compañía leen el estado de la Sala Unión (`fieldSystem->unk80`), que fuera de ella no se ha mirado si existe.

## 5. Qué tendría que aportar otro motor (Blanco/Negro)

- No se ha leído código de BW para este informe. Lo que se sabe sale de `docs/research/bw-capacidades.md` (rama `research/bw-capacidades`, #49):
  - Su código es Thumb, como el de HG/SS, y la búsqueda por huella y `writeCode` sirven. Pero hay que volver a encontrar cada función.
  - El campo es el overlay 21, y su gestor de guiones está en `0x02011298` según los puntos de ruptura de Project Pokémon.
  - Las funciones para crear y mover personajes están **[sin confirmar]**: la decompilación de BW aún no tiene nombres.
  - BW no tiene todavía `OVERWORLD`.
- Lo que usa HG/SS para esto, y que otro motor tendría que tener o sustituir:
  - un personaje por amigo en el mapa;
  - saber cuándo el juego atiende la A ante uno de ellos y cuál es;
  - una forma de dejar al jugador quieto sin guardar, y de soltarlo.

  En HG/SS las tres salen del gestor de personajes (`LocalMapObject`), del gestor de guiones y de la tarea del mapa. Si BW las tiene con la misma forma es **[sin confirmar]**.
- Platino, Diamante y Perla no se han mirado. pret los tiene en `pokeplatinum` y `pokediamond`.

## Sin comprobar con la ROM

- Que pulsar A ante un amigo no haga nada visible y no cuelgue el juego (sección 1). Todo sale de leer pret.
- Que la altura de un amigo coincida con la del protagonista en mapas con desniveles, y qué pasa con un amigo encima de un personaje del juego.
- Que escribir `scriptId` en un amigo haga que el juego lance ese guion.
- Ninguna huella nueva (`sub_0203DC64`, `StartMapSceneScript`, `Task_RunScripts`…).
- Las direcciones y desplazamientos son los de HeartGold US en pret. Los de `LocalMapObject` y `ScriptEnvironment` coinciden con los que ss-link ya usa con SoulSilver ES/EN (`field.ts`, `script.ts`).
