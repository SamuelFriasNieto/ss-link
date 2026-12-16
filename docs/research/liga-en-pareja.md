# La Liga en pareja: qué hay que cambiar para que un combate cuente como ganado en las dos partidas

Investigación del issue #62 (mapa #45), a partir de la resolución de #50. Fecha: 2026-12-16.

- **Fuentes:** [pret/pokeheartgold](https://github.com/pret/pokeheartgold) en el commit `cc6319b4` (todos los enlaces van a ese commit) y el código del motor en `packages/engines/pokemon-hgss/src/` (`duo-battle/`, `story/`, `overworld/`).
- **Sin comprobar con la ROM:** en esta sesión no había ninguna (`SS_LINK_RECURSOS` vacía). Todo lo que sale de pret es lo que dice el código fuente reconstruido, no lo que se ha visto en el juego.
- En cada apartado, **Confirmado** es lo que está escrito tal cual en la fuente. **Deducido** es lo que se concluye juntando varias fuentes y hay que comprobar con el juego.

## Respuesta corta

**Es viable y con un solo código para todas las versiones.** La clave es que **el juego del compañero también esté retenido en su propio `TrainerBattle`** ante el mismo miembro. Si ese combate retenido, el que lanzó su propio guion, se convierte en el lado 1 del combate en pareja (en vez de crear uno nuevo desde el mapa, como hace hoy `asPartner`), el resultado vuelve a **su** guion por el camino normal del juego: `CheckBattleWon`, la marca del miembro, la puerta abierta y, con Lance, el Salón de la Fama con su equipo y los créditos. No hay que escribir ninguna marca ni dar nada desde fuera.

| Punto del ticket | Respuesta corta |
| --- | --- |
| Dar por ganado su propio combate | Convertir **su** combate retenido en el lado 1. Al acabar, `Task_StartEncounter` copia el resultado a la variable de su guion y el guion sigue solo. Cambios: un guion nuevo en `Duel` (un «compañero retenido») y que el código del juego **no** lleve al compañero al Centro si tiene guion. |
| Saber dónde está cada uno y si ya ganó la Liga | Mapa 300–306 (posición), las marcas 0xE4–0xE7 (miembros ya vencidos en este intento), `FLAG_GAME_CLEAR` (0x964 = 2404) y la variable 0x4135 (medallas de Kanto). Todo está en el bloque de la partida y `story.ts` ya lee marcas y variables. El miembro exacto lo dice el número de entrenador del combate retenido. |
| Perder juntos | Cada guion hace su propio `WhiteOut`: vuelve al último Centro (el de la Meseta Añil), se cura, y al volver a entrar en la Liga el propio juego borra las marcas del Alto Mando. Hay que quitar nuestro salto al Centro para el compañero con guion, o se haría dos veces. |
| Equipos de revancha | Los elige el guion de cada miembro: si la variable 0x4135 (medallas de Kanto) es 8 o más, usa otro número de entrenador (`…_2`). Como el combate del que decide ya trae su número, sus equipos salen solos: no hay que hacer nada. |

## 1. Cómo da el juego del compañero por ganado su propio combate

### Confirmado (pret)

- **Los guiones de los cuatro del Alto Mando son iguales.** Al hablar con el miembro, `TrainerBattle` (con el número normal o el de revancha), luego `CheckBattleWon VAR_SPECIAL_RESULT`. Si ha ganado: `SetFlag FLAG_DEFEATED_<miembro>`, mensaje, y `HidePerson` de la puerta y de las barreras. Si ha perdido: `WhiteOut`.
  - Mento: [scr_seq_0820_T10R0201.s#L44-L82](https://github.com/pret/pokeheartgold/blob/cc6319b4efcdd98a80d9e13f38849f9e1150dacb/files/fielddata/script/scr_seq/scr_seq_0820_T10R0201.s#L44-L82)
  - Koga: [scr_seq_0821_T10R0301.s#L48-L80](https://github.com/pret/pokeheartgold/blob/cc6319b4efcdd98a80d9e13f38849f9e1150dacb/files/fielddata/script/scr_seq/scr_seq_0821_T10R0301.s#L48-L80)
  - Bruno: [scr_seq_0822_T10R0401.s#L48-L81](https://github.com/pret/pokeheartgold/blob/cc6319b4efcdd98a80d9e13f38849f9e1150dacb/files/fielddata/script/scr_seq/scr_seq_0822_T10R0401.s#L48-L81)
  - Karen: [scr_seq_0823_T10R0501.s#L48-L81](https://github.com/pret/pokeheartgold/blob/cc6319b4efcdd98a80d9e13f38849f9e1150dacb/files/fielddata/script/scr_seq/scr_seq_0823_T10R0501.s#L48-L81)
- **Lance** tiene el mismo esquema ([scr_seq_0824_T10R0601.s#L70-L80](https://github.com/pret/pokeheartgold/blob/cc6319b4efcdd98a80d9e13f38849f9e1150dacb/files/fielddata/script/scr_seq/scr_seq_0824_T10R0601.s#L70-L80)). Si gana, la escena con Kurumi y Oak y `Warp MAP_POKEMON_LEAGUE_HALL_OF_FAME` ([#L156-L166](https://github.com/pret/pokeheartgold/blob/cc6319b4efcdd98a80d9e13f38849f9e1150dacb/files/fielddata/script/scr_seq/scr_seq_0824_T10R0601.s#L156-L166)). Si pierde, `WhiteOut` ([#L168-L170](https://github.com/pret/pokeheartgold/blob/cc6319b4efcdd98a80d9e13f38849f9e1150dacb/files/fielddata/script/scr_seq/scr_seq_0824_T10R0601.s#L168-L170)). Lance **no tiene marca**: lo que cuenta es que su guion siga.
- **El Salón de la Fama** ([scr_seq_0825_T10R0701.s#L15-L88](https://github.com/pret/pokeheartgold/blob/cc6319b4efcdd98a80d9e13f38849f9e1150dacb/files/fielddata/script/scr_seq/scr_seq_0825_T10R0701.s#L15-L88)) acaba en `HOFCredits 0`, que llama a `CallTask_GameClear` ([scrcmd_c.c#L2024-L2028](https://github.com/pret/pokeheartgold/blob/cc6319b4efcdd98a80d9e13f38849f9e1150dacb/src/scrcmd_c.c#L2024-L2028)). Esta usa el equipo **de la partida** (`SaveArray_Party_Get`), pone `FLAG_GAME_CLEAR` y la marca de la ficha ([game_clear.c#L263-L300](https://github.com/pret/pokeheartgold/blob/cc6319b4efcdd98a80d9e13f38849f9e1150dacb/src/game_clear.c#L263-L300)). Luego cura, **guarda la partida** y apunta el equipo en el Salón ([#L195-L201](https://github.com/pret/pokeheartgold/blob/cc6319b4efcdd98a80d9e13f38849f9e1150dacb/src/game_clear.c#L195-L201), [`AddHallOfFameEntry` #L138-L152](https://github.com/pret/pokeheartgold/blob/cc6319b4efcdd98a80d9e13f38849f9e1150dacb/src/game_clear.c#L138-L152)). Después vienen los créditos y **reinicia la consola** (`OS_ResetSystem(0)`, [#L245-L253](https://github.com/pret/pokeheartgold/blob/cc6319b4efcdd98a80d9e13f38849f9e1150dacb/src/game_clear.c#L245-L253)).
- **Cómo llega el resultado al guion.** `TrainerBattle` pasa a `SetupAndStartTrainerBattle` un puntero a la variable de resultado del guion (`SCRIPTENV_BATTLE_WIN_FLAG`, [scrcmd_battle.c#L99-L115](https://github.com/pret/pokeheartgold/blob/cc6319b4efcdd98a80d9e13f38849f9e1150dacb/src/scrcmd_battle.c#L99-L115)). `CheckBattleWon` la lee ([#L205-L210](https://github.com/pret/pokeheartgold/blob/cc6319b4efcdd98a80d9e13f38849f9e1150dacb/src/scrcmd_battle.c#L205-L210)). Quien la llena es `Encounter_GetResult`, con el `winFlag` del `BattleSetup`, en el paso 3 de `Task_StartEncounter` ([encounter.c#L102-L108](https://github.com/pret/pokeheartgold/blob/cc6319b4efcdd98a80d9e13f38849f9e1150dacb/src/encounter.c#L102-L108), [#L135-L160](https://github.com/pret/pokeheartgold/blob/cc6319b4efcdd98a80d9e13f38849f9e1150dacb/src/encounter.c#L135-L160)). **El guion no mira nada más.**
- **El combate de un miembro se retiene ya.** `SetupAndStartTrainerBattle` con un solo entrenador y sin «se puede perder» da `BATTLE_TYPE_TRAINER` a secas ([encounter.c#L701-L714](https://github.com/pret/pokeheartgold/blob/cc6319b4efcdd98a80d9e13f38849f9e1150dacb/src/encounter.c#L701-L714)). Nuestro código lo retiene: `enc_start` en `duo-battle/program.ts`, y `NOT_OURS` no lo excluye.
- **En un combate por conexión el juego no apunta nada más:** `sub_02051660` sale enseguida con `BATTLE_TYPE_LINK` ([encounter.c#L855-L862](https://github.com/pret/pokeheartgold/blob/cc6319b4efcdd98a80d9e13f38849f9e1150dacb/src/encounter.c#L855-L862)).

### Confirmado (motor)

- Hoy el compañero se une **desde el mapa** (`asPartner`, `duo-battle/duel.ts`): crea un `BattleSetup` y un `Encounter` nuevos con `newEncounter(setup, entrada, música, 0)`, es decir, **sin puntero de resultado**. Ningún guion se entera del resultado. Si pierde, nuestro código lo lleva al Centro (`program.ts`, el bloque «Al compañero, nosotros: no tiene guion», con `jumpTask` a `blackout`).
- Al cerrar, nuestro `encounter` pone delante, en el lado 0 del `BattleSetup`, el equipo y la ficha de la propia partida. Lo hace para los dos lados (`BOX.side`). Después, el `Task_StartEncounter` del juego copia esos datos a la partida ([battle_setup.c#L418-L435](https://github.com/pret/pokeheartgold/blob/cc6319b4efcdd98a80d9e13f38849f9e1150dacb/src/battle/battle_setup.c#L418-L435)). **El compañero ya vuelve por `Task_StartEncounter`.** Lo único que le falta es que ese encuentro sea el que creó su guion.

### Deducido: lo que hay que cambiar

1. **Un tercer papel en `Duel`: el compañero retenido.** Cuando los dos tienen retenido un combate con **el mismo miembro**, el que no decide no ejecuta `asPartner`. Convierte su propio combate retenido igual que `asChallenged`, pero como lado 1:
   - equipo de tres en su lado 0;
   - el mismo entrenador en los dos lados (los equipos de verdad llegan del que decide);
   - `connect()`, `become(setup, 1)` y `PHASE.fight`.

   Su `Task_StartEncounter` sigue desde el paso 0 con el `winFlag` de su guion. Al acabar, `Encounter_GetResult` escribe la victoria en la variable de su guion, y el guion pone `FLAG_DEFEATED_*`, abre la puerta o, con Lance, lo lleva al Salón de la Fama.
2. **En `program.ts`, el salto al Centro solo para el compañero sin guion.** Hace falta un dato más en el buzón (por ejemplo, `BOX.ownScript`) o mirar si la tarea es la que creamos nosotros (`wait`). Si el compañero tiene guion y pierde, se deja seguir a `enc_game`: `Task_StartEncounter` acaba sin volver al mapa y el guion hace `WhiteOut`. Con nuestro salto **además**, serían dos `Task_Blackout`.
3. **El punto de retorno (ADR 0039) se toma con el combate retenido.** Si el que decide se va antes de empezar, el compañero retenido no vuelve al mapa: pasa a `PHASE.alone` y pelea él solo, como el retado de hoy con «Pelear a solas». Si se va a mitad del combate, vuelve a ese punto (retenido ante el miembro) y de ahí, a solas.
4. **La red (ADR 0040) tiene que llevar más:** que los dos están retenidos ante el mismo miembro, y lo que hace falta para elegir quién decide (ha ganado la Liga o no, quién llegó primero). Hoy un `invite` a quien también está retenido no se atiende (`join` exige `idle`). Esto **cambia el formato de red**: pide ADR.
5. **No hace falta ninguna función nueva del juego.** Se usan las mismas que en `asChallenged` (`allySide` si hiciera falta, `createHeap`, `syncInit`). Tampoco hay que escribir en la partida: la marca, la puerta, el Salón y `FLAG_GAME_CLEAR` los pone el juego.

## 2. Cómo saber dónde está cada uno, sin datos de la versión

### Confirmado (pret)

- **Mapas** ([maps.h#L304-L310](https://github.com/pret/pokeheartgold/blob/cc6319b4efcdd98a80d9e13f38849f9e1150dacb/include/constants/maps.h#L304-L310)):
  - 300, entrada con el Centro Pokémon (`MAP_POKEMON_LEAGUE_ENTRANCE`);
  - 301 Mento, 302 Koga, 303 Bruno, 304 Karen y 305 Lance;
  - 306, el Salón de la Fama.
- **Miembros ya vencidos en este intento:** `FLAG_DEFEATED_WILL/KOGA/BRUNO/KAREN` = 0xE4–0xE7 ([flags.h#L247-L250](https://github.com/pret/pokeheartgold/blob/cc6319b4efcdd98a80d9e13f38849f9e1150dacb/include/constants/flags.h#L247-L250)). Lance no tiene marca.
- **Ha ganado la Liga:** `FLAG_GAME_CLEAR` = 0x964 ([flags.h#L1710](https://github.com/pret/pokeheartgold/blob/cc6319b4efcdd98a80d9e13f38849f9e1150dacb/include/constants/flags.h#L1710)). La pone `CallTask_GameClear` ([game_clear.c#L293-L294](https://github.com/pret/pokeheartgold/blob/cc6319b4efcdd98a80d9e13f38849f9e1150dacb/src/game_clear.c#L293-L294)), que también pone la marca de la ficha.
- **Ante qué miembro, en el momento del reto:** el número de entrenador del combate retenido ([trainers.h#L249-L252](https://github.com/pret/pokeheartgold/blob/cc6319b4efcdd98a80d9e13f38849f9e1150dacb/include/constants/trainers.h#L249-L252), [#L423](https://github.com/pret/pokeheartgold/blob/cc6319b4efcdd98a80d9e13f38849f9e1150dacb/include/constants/trainers.h#L423), [#L706-L710](https://github.com/pret/pokeheartgold/blob/cc6319b4efcdd98a80d9e13f38849f9e1150dacb/include/constants/trainers.h#L706-L710)):

  | Miembro | Normal | Revancha |
  | --- | --- | --- |
  | Lance | 244 | 701 |
  | Mento | 245 | 702 |
  | Karen | 246 | 705 |
  | Koga | 247 | 703 |
  | Bruno | 418 | 704 |

  (El 733, `LANCE_3`, es el de la Guarida del Dragón.) Hay que comparar **por miembro**, no por número: uno puede llevar la revancha y el otro no.

### Confirmado (motor)

- `story.ts` ya lee las marcas y las variables del bloque de la partida (`+0xDF4`), sin datos de la versión. `bosses.ts` ya usa `FLAG_GAME_CLEAR` (2404) y la variable 0x4135 (16693).
- `Duel.hold()` ya lee los números de entrenador del combate retenido.
- La posición (mapa) sale del bloque de la partida, encontrado sin datos (ADR 0018). Los números de mapa son los mismos en todas las versiones (ADR 0015).

### Deducido

- «Los dos ante el mismo miembro» = los dos retenidos (`challenged`) con un entrenador del mismo miembro según la tabla.
- «En la Liga pero aún no ha llegado» = mapa 300–305, y el miembro de su sala, o el siguiente sin marca, va antes que el del otro.
- «Fuera o ya lo ha pasado» = el resto.
- La tabla de miembros es un dato del juego sacado de pret, como `bosses.ts`. Vale para todas las versiones porque los números de entrenador y de mapa no cambian entre idiomas. Comprobado en SoulSilver España y Europa para los demás jefes; **falta HeartGold**.

## 3. Qué pasa al perder juntos

### Confirmado (pret)

- Si se pierde, `Task_StartEncounter` acaba **sin volver al mapa** (`Encounter_Delete; return TRUE`, [encounter.c#L145-L152](https://github.com/pret/pokeheartgold/blob/cc6319b4efcdd98a80d9e13f38849f9e1150dacb/src/encounter.c#L150-L157)). El guion del miembro hace `WhiteOut`, que es `CallTask_Blackout` ([scrcmd_battle.c#L200-L203](https://github.com/pret/pokeheartgold/blob/cc6319b4efcdd98a80d9e13f38849f9e1150dacb/src/scrcmd_battle.c#L200-L203)).
- `Task_Blackout` lleva al punto de reaparición guardado (el último Centro), cura al equipo y lanza el guion de la enfermera ([blackout.c#L189-L241](https://github.com/pret/pokeheartgold/blob/cc6319b4efcdd98a80d9e13f38849f9e1150dacb/src/blackout.c#L189-L241)). La entrada de la Liga es un Centro para el juego (`MapHeader_MapIsPokemonLeagueLobby`, [map_header.c#L238-L240](https://github.com/pret/pokeheartgold/blob/cc6319b4efcdd98a80d9e13f38849f9e1150dacb/src/map_header.c#L238-L240)).
- **La Liga empieza otra vez sola.** Cada vez que se entra en el mapa 300, su guion de entrada (`OnTransition`, [scr_seq_0592_T10R0101_hdr.s#L8](https://github.com/pret/pokeheartgold/blob/cc6319b4efcdd98a80d9e13f38849f9e1150dacb/files/fielddata/script/scr_seq/scr_seq_0592_T10R0101_hdr.s#L8)) borra `FLAG_DEFEATED_*` y vuelve a cerrar las salas ([scr_seq_0819_T10R0101.s#L18-L30](https://github.com/pret/pokeheartgold/blob/cc6319b4efcdd98a80d9e13f38849f9e1150dacb/files/fielddata/script/scr_seq/scr_seq_0819_T10R0101.s#L18-L30)).

### Deducido

- **Los dos dentro, ante el mismo miembro:** cada guion hace su `WhiteOut`. Cada uno aparece en su último Centro, que será el de la Meseta Añil si se curó allí antes de entrar, y su Liga empieza de nuevo. No queda nada a medias, porque las únicas marcas que deja la Liga se borran al volver a entrar. Hace falta el cambio 2 del apartado 1, o el compañero se desmayaría dos veces.
- **El de fuera** (se unió desde el mapa) vuelve a su último Centro, como hoy. **Ojo:** si ese «de fuera» estaba **dentro de la Liga**, en otra sala, al perder también pierde su intento, porque al volver a entrar se borran sus marcas. Es lo que pasaría en el juego, pero conviene que el aviso lo diga.
- **El dinero:** en este modo el juego no cobra ni paga. Nuestro código pone delante la ficha de antes del combate, y con ella el dinero. El «pagan» de #50 no lo hace hoy nadie en los combates en pareja. No es propio de la Liga, pero hay que decidirlo antes (¿la mitad del dinero, como `CalcMoneyLoss`?).

## 4. De dónde salen los equipos de revancha

### Confirmado (pret)

- Cada miembro elige su número de entrenador en el guion: `Compare VAR_UNK_4135, 8` y, si es 8 o más, `TRAINER_…_2` (por ejemplo, [scr_seq_0820_T10R0201.s#L51-L57](https://github.com/pret/pokeheartgold/blob/cc6319b4efcdd98a80d9e13f38849f9e1150dacb/files/fielddata/script/scr_seq/scr_seq_0820_T10R0201.s#L51-L57), y Lance en [scr_seq_0824_T10R0601.s#L70-L76](https://github.com/pret/pokeheartgold/blob/cc6319b4efcdd98a80d9e13f38849f9e1150dacb/files/fielddata/script/scr_seq/scr_seq_0824_T10R0601.s#L70-L76)).
- `VAR_UNK_4135` (0x4135, [vars.h#L324](https://github.com/pret/pokeheartgold/blob/cc6319b4efcdd98a80d9e13f38849f9e1150dacb/include/constants/vars.h#L324)) es la cuenta de medallas de Kanto. Cada gimnasio de Kanto hace `AddVar VAR_UNK_4135, 1` justo tras `GiveBadge`; por ejemplo, Azulona ([scr_seq_0743_T02GYM0101.s#L54-L55](https://github.com/pret/pokeheartgold/blob/cc6319b4efcdd98a80d9e13f38849f9e1150dacb/files/fielddata/script/scr_seq/scr_seq_0743_T02GYM0101.s#L54-L55)) y Isla Canela ([scr_seq_0015_D11R0106.s#L91-L92](https://github.com/pret/pokeheartgold/blob/cc6319b4efcdd98a80d9e13f38849f9e1150dacb/files/fielddata/script/scr_seq/scr_seq_0015_D11R0106.s#L91-L92)). **No mira las medallas**: mira la variable.
- `EnemyTrainerSet_Init` carga los equipos por el número de entrenador que hay en el `BattleSetup` ([encounter.c#L719-L723](https://github.com/pret/pokeheartgold/blob/cc6319b4efcdd98a80d9e13f38849f9e1150dacb/src/encounter.c#L719-L723)).

### Deducido

- **No hay que hacer nada.** El combate retenido del que decide ya trae su número de entrenador, normal o de revancha, y sus equipos cargados. En el combate por conexión los equipos de los rivales llegan del que decide, igual que hoy (`asPartner`: «Los equipos de verdad llegan del retado»). El número que cargó el compañero solo sirve para la entrada y la música: conviene ponerle el del que decide.
- La historia compartida ya suma 0x4135 al dar a los líderes de Kanto (`bosses.ts`, `add: [16693]`). Con el tiempo las dos partidas tienden a la misma cuenta, pero no tienen por qué coincidir en un momento dado.

## Riesgos

1. **Los amigos del mapa y el guardado del Salón de la Fama (importante, y también sin pareja).** `HOFCredits` (orden 0xA3, [script_cmd_table.h#L169](https://github.com/pret/pokeheartgold/blob/cc6319b4efcdd98a80d9e13f38849f9e1150dacb/src/data/fieldmap/script_cmd_table.h#L169)) **guarda la partida** con `SaveGameNormal` desde `Task_GameClear`. `overworld/script.ts` no la tiene en `SAVES`: solo `SaveGameNormal` (0xFE) y `ScrCmd_579`. Con la Liga en pareja los dos llegan **a la vez** al Salón (mapa 306), donde cada uno vería al otro como personaje. No está comprobado si `Task_GameClear` copia los personajes del mapa a la partida (no llama a `FieldSystem_SyncMapObjectsToSave`, pero puede hacerlo el paso a la aplicación del Salón). Hay que comprobarlo con la ROM, o añadir 0xA3 a `SAVES` sin más.
2. **El juego se reinicia tras los créditos** (`OS_ResetSystem`). Nuestro código desaparece y los dos juegos se reinician en momentos distintos. `keepAlive` ya lo vuelve a poner al ver el mapa, pero hay que probar que la sala, la pareja y `DUO_BATTLE` aguantan un reinicio de la consola en mitad de una sesión.
3. **Esperar retenido sin límite** (#50). El combate se retiene en el paso 0 de `Task_StartEncounter`, antes de dejar el mapa: el mapa queda quieto y el diálogo, cerrado. Es lo mismo que hoy durante un minuto, pero sin límite no está probado: estados de guardado, cerrar la app, el `stand-in`…
4. **Que ninguno de los dos se quede sin su combate.** Si el que decide se va antes de empezar, el compañero retenido tiene que pasar a pelear solo (`PHASE.alone`). Si se va a mitad, el compañero vuelve a su punto de retorno: con el cambio propuesto, retenido ante el miembro, y de ahí a solas. Tiene que estar en `tools/duo-battle`.
5. **Equipos de tres para el Salón.** En el combate luchan tres, pero en el Salón de la Fama va el equipo entero de la partida (`SaveArray_Party_Get`). Es lo que se quiere («con su propio equipo»), pero quien espere ver solo a los tres que lucharon se sorprenderá.
6. **Movimientos por aprender tras Lance.** `toLearn` se pregunta después, con el mapa libre. Tras Lance viene el Salón, que guarda, y luego el reinicio: lo aprendido después no queda guardado si el jugador no guarda. Igual pasa con el premio, si se escribe tarde: hay que asegurarse de que `pay()` llega antes del guardado del Salón. Se hace al ver `PHASE.done`, mucho antes, pero está sin medir.
7. **El formato de red cambia** (punto 4 del apartado 1) **y hay un caso de pareja nuevo**: pide ADR (formato de red), y quizá sustituir parte del ADR 0032 («El Alto Mando y Lance no se comparten» sigue valiendo: no se comparte nada, cada juego gana el suyo).
8. **HeartGold y otros idiomas, sin probar.** Las huellas de `duo-battle` solo se han comprobado en SoulSilver España y Europa (ADR 0038). Los números de mapa, marcas y entrenadores son los de pret, iguales en todas; las variables, también.

## Qué falta comprobar con la ROM

- Que el lado 1, convertido desde su propio combate retenido, deja `winFlag` = 1 en su `BattleSetup` y su guion sigue: marca puesta, puerta abierta y, con Lance, el Salón con su equipo y los créditos. `tools/duo-battle` con dos copias de una partida colocadas ante el mismo miembro: `story-scenes` sabe llevar una partida a un punto de la historia.
- Perder juntos: un solo `WhiteOut` en cada juego, el Centro de la Meseta, y las marcas 0xE4–0xE7 borradas al volver a entrar.
- El riesgo 1: tras el Salón en pareja, abrir la partida guardada y buscar personajes que no son del mapa.
- El reinicio tras los créditos con la app en marcha.
- Las huellas de `duo-battle --huellas` en HeartGold.
