# Dificultad e igualación de niveles en HeartGold y SoulSilver: qué hay que cambiar

Investigación del issue #64 (mapa #45), que sigue a la resolución de #52. Solo hechos con su fuente. Lo deducido va marcado como *Deducido*. No propone diseño: donde hay varias formas de hacerlo, se enumeran.

**Fuentes:**

- **[pret]** El desensamblado [pret/pokeheartgold](https://github.com/pret/pokeheartgold), commit `cc6319b` (14-12-2026). Se cita por archivo y línea. Por ejemplo, `trainer_data.c:271` es [src/trainer_data.c#L271](https://github.com/pret/pokeheartgold/blob/cc6319b4efcdd98a80d9e13f38849f9e1150dacb/src/trainer_data.c#L271). Los guiones, por su archivo en `files/fielddata/script/scr_seq/`.
- **[ROM-ES]** SoulSilver España (`IPGS`, SHA-1 `beaae88b…`). **[ROM-EN]** SoulSilver en inglés (`IPGE`, SHA-1 `27a25c23…`; es la misma ROM que las investigaciones anteriores llaman «Europa»). Se han leído copias, sin ejecutar el juego: el código fijo (`arm9`, descomprimido) y los archivos `a/0/5/5`, `a/0/5/6` (entrenadores) y `a/0/3/4` (evoluciones).
- **[LC]** La guía [HeartGold & SoulSilver Co-op](https://linkcable.app/guide/heartgold-soulsilver-coop) de LinkCable, descargada el 16-12-2026, apartado «Extra Pokémon».
- **[repo]** ss-link en `origin/main` (`3ee8071`). Las rutas son relativas a `packages/engines/pokemon-hgss/src/` salvo que digan otra cosa.

## Resumen

- **Dónde:** en `duel.ts`, `asChallenged`, entre `this.write(own, this.teamParty())` y `split`/`addSpare`, ya dentro de lo que `undo` deja como estaba si algo falla. Los Pokémon de más van **antes** de `split`/`addSpare`; la igualación, **después**, porque `addSpare` vuelve a crear los equipos de los entrenadores (`loadTrainers`). Solo lo hace el retado: el compañero recibe esos equipos en los paquetes del juego.
- **Funciones nuevas, por su huella, sin datos de la versión:** `CreateMonWithFixedIVs` (crea un Pokémon con los movimientos de su nivel), `InitBoxMonMoveset` (pone los movimientos de un nivel) y, si se quiere, `GetMonExpBySpeciesAndLevel`. Las tres aparecen **exactamente una vez** en el código fijo de las dos ROMs. `CreateMon` también, pero recibe 8 datos y nuestras llamadas admiten 7.
- **Movimientos propios:** el bit 0 del primer byte de cada entrenador en `a/0/5/5` (`trainerType`). El juego lo copia también al combate (`BattleSetup.trainer[i].data.trainerType`). **Todos los jefes que se suben llevan movimientos propios**, salvo Protón en el pozo y Petrel en la guarida. Los entrenadores corrientes, en su mayoría, no: 493 de 737 los sacan del nivel.
- **Forma de un nivel:** `a/0/3/4`, 7 evoluciones de 6 bytes por especie (método, dato, especie a la que llega). No guarda la especie anterior: hay que buscarla al revés. Para las que van por nivel, el dato es el nivel. Las demás (piedra, amistad, intercambio, movimiento…) no tienen nivel.
- **La tabla:** los números de entrenador salen iguales en pret, ROM-ES y ROM-EN. Con la regla de #52 tal cual («saltando las líneas evolutivas que ya lleva»), **16 de las 26 filas comparables difieren de LinkCable**. Saltando solo la **misma especie** y bajando también las evoluciones que no van por nivel por debajo de un nivel entre 26 y 34, coinciden 25 de 26.
- **Dos choques con #52 que piden decisión:** con «líneas evolutivas», las chicas kimono **no traen nada** (todas las eeveeluciones son de la línea de Eevee), en contra de «cada chica kimono apunta a la siguiente»; y #52 no dice qué hacer con las evoluciones que no van por nivel.
- **El nivel de la pareja:** en el juego del retado, el equipo del compañero llega después de montar el del rival. En la app ya está: el compañero manda su equipo (nivel, PS, huevo) en `FriendState`. Pero `DuoBattle.fightTogether()` no recibe nada, y los ajustes de la pareja no viajan en `friend-panel.duo`. **Hace falta un ADR**: cambia la capacidad `DUO_BATTLE` y el formato del ADR 0031. El de la invitación (ADR 0040) no hace falta tocarlo.

## 1. Dónde se monta el equipo del rival

### Lo que hace hoy `asChallenged`

En `duo-battle/duel.ts:391-414`, el retado:

1. Guarda en `undo` el `BattleSetup` y los tres equipos que va a tocar: el suyo (`own`), el del rival (`foes`, hueco 1) y el del otro lado (`others`, hueco 3). Si algo falla antes de empezar, `abandon` los vuelve a escribir (`:358-366`).
2. Escribe su equipo con los tres que luchan (`teamParty`).
3. Si el reto es de un solo entrenador: con un Pokémon, `addSpare` le presta otro de un colega; con más, `split` los reparte entre los dos lados (`:689-721`).
4. Llama a `allySide`, conecta y convierte el combate en uno de pareja.

**El compañero no monta equipos:** llama a `loadTrainers` solo para la entrada y la música, y «los equipos de verdad llegan del retado» (`duel.ts:452-453`). *Deducido:* lo que cambie el retado en `foes` y `others` llega al compañero como ya llega hoy lo que hacen `split` y `addSpare`. No hay que mandar nada nuevo para eso.

### Dónde cabe lo nuevo

- **Los Pokémon de más:** tras `this.write(own, …)` (`:403`) y antes de `split`/`addSpare`. Así `split` reparte el equipo ya completo, y un jefe con un Pokémon que gana alguno ya no pasa por `addSpare`. El equipo (`Party`) tiene siempre sitio para 6 (`PARTY`, `program.ts:84`: `8 + 6 × 236` bytes; `Party_InitWithMaxSize(…, PARTY_SIZE)` en `trainer_data.c:284`). Con 6, `split` deja 3 y 3.
- **La igualación:** después de `split`/`addSpare`, sobre `foes` y `others`.
  - `addSpare` llama a `loadTrainers` (`EnemyTrainerSet_Init`), que **vuelve a crear los cuatro equipos** desde la ROM (`trainer_data.c:28-41`).
  - Lo que se cambie antes en `foes` se perdería.
  - #52 también lo pide en ese orden: «la igualación se aplica después, a todo el equipo».
- **Todo dentro de la ventana de `undo`:** las copias se hacen en `:399` y `this.undo = null` llega en `:411`.
- **Saber si es un jefe:** hoy `DuoChallenge` solo lleva los números de entrenador (`hold`, `duel.ts:382-389`). `story/bosses.ts` **no tiene números de entrenador**: sus claves son de la historia. La tabla de la §4 tendría que ir por número de entrenador.

### Cómo se crea un Pokémon como lo hace el juego

`CreateNPCTrainerParty` (`trainer_data.c:271-435`) monta el equipo de un entrenador. Para cada Pokémon:

- **Personalidad:** una semilla con `dificultad + nivel + especie + número de entrenador`, una tirada por cada número de su clase, y el sexo de su entrenador en el byte bajo (`:324-329`). La ajusta el byte de sexo y habilidad (`TrMon_OverridePidGender`, `:437-455`).
- **IV:** los seis iguales, `dificultad × 31 / 255` (`:333`).
- `CreateMon(mon, especie, nivel, iv, TRUE, personalidad, OT_ID_RANDOM_NO_SHINY, 0)` (`:334`), y luego, según el tipo: objeto (`SetMonData(…HELD_ITEM…)`), movimientos propios (`MonSetMoveInSlot` en los cuatro huecos), cápsula, forma y amistad (`:335-347`, `:367-374`).
- `CreateMon` llama a `CreateBoxMon`, que pone la experiencia del nivel (`GetMonExpBySpeciesAndLevel`, `pokemon.c:209-210`) y **los movimientos de ese nivel** (`InitBoxMonMoveset`, `:254`). Sin movimientos propios, se quedan esos.

### Las funciones, por su huella

Buscadas en el código fijo descomprimido (`0x02000000` a `0x02110000`, el mismo trozo que `CODE_PART`, `code-finder.ts:7`) de **ROM-ES y ROM-EN**. Cada huella aparece **exactamente una vez**, y en las dos en la misma dirección:

| Función (pret) | Huella (`....`: un salto `bl`) | Dirección | Datos |
|---|---|---|---|
| `CreateMonWithFixedIVs(mon, especie, nivel, ivs, personalidad)` (`pokemon.c:300`) | `b40f b510 b084 2301 9300 9b0a 1c04 9301 2300 9302 9303 .... .... 1c20 21af aa09` | `0x0206E21C` | 5 |
| `CreateMon(…)` (`pokemon.c:168`) | `b40f b578 b08b 1c05 1c0c 1c1e .... .... 9814 1c21 9000 9815` | `0x0206DE38` | **8** |
| `InitBoxMonMoveset(boxMon)` (`pokemon.c:3035`) | `b5f8 b082 1c05 2000 212c .... .... 9000 1c28 .... .... 9001 1c28 2105` | `0x020712D8` | 1 |
| `GetMonExpBySpeciesAndLevel(especie, nivel)` (`pokemon.c:1894`) | `b510 1c0c 2115 .... .... 1c21 .... .... bd10` | `0x0206FD00` | 2 |

- **Cómo se han identificado:** `CreateMonWithFixedIVs` va justo antes de `CalcMonLevelAndStats`, que ya está en `functions.ts` (`calcStats`, `0x0206E250`), y llama a `0x0206DE38` (`CreateMon`). Al final de `CreateBoxMon` están los saltos a `GetBoxMonGender`, `SetBoxMonData`, `InitBoxMonMoveset` (`0x020712D8`) y `ReleaseBoxMonLock`, en el orden de `pokemon.c:252-255`. `GetMonExpBySpeciesAndLevel` es la llamada de `pokemon.c:209`: lee `BASE_GROWTH_RATE` (`movs r1, #0x15`) y llama a `GetExpByGrowthRateAndLevel`.
- Las huellas que ya usa `functions.ts` (`calcStats`, `getMon`, `setMove`, `loadTrainers`) aparecen también una vez en ese mismo trozo, en las mismas direcciones en las dos ROMs.
- **`CreateMon` no se puede llamar tal cual:** nuestras llamadas admiten 7 datos (`MAX_ARGS`, `program.ts:66`; `tick_call` pasa 4 en registros y 3 en la pila, `:274-301`). `CreateMonWithFixedIVs` cabe y hace lo mismo con `hasFixedPersonality = 1` y `otIdType = 0`. Después pone los seis IV con `MON_DATA_COMBINED_IVS` (`pokemon.c:1318-1325`: 5 bits cada uno) y recalcula (`:300-304`).
  - *Deducido:* con `otIdType = 0` el ID del entrenador original es 0, no uno al azar que evite el variocolor (`OT_ID_RANDOM_NO_SHINY`, `pokemon.c:198-203`). Un Pokémon de más podría salir variocolor si los 16 bits altos y bajos de su personalidad se parecen.
- *Deducido:* un Pokémon del equipo está en el propio `Party`, y un `Pokemon` empieza por su `BoxPokemon` (`pokemon_types_def.h:181-184`). Así que se le puede pasar a `CreateMonWithFixedIVs` la dirección del hueco y a `InitBoxMonMoveset` la del Pokémon, y luego subir `count`, como hace `Party_AddMon`.
- **Lo que ya hay sirve para el resto:** `setMon` (`SetMonData`: objeto, forma, experiencia), `getMon`, `calcStats` y `setMove` (`MonSetMoveInSlot_ResetPpUp`) están en `PRINTS` (`functions.ts:73-85`).
- *Deducido:* cada función nueva en `PRINTS` se busca como las demás. Si falta, hoy no hay combates en pareja en esa versión (`findBattleCode`). Las direcciones encontradas se guardan en el bloque (`FOUND_AT = 0x900`, 64 palabras, `program.ts:17`); hoy ocupan 39 (36 funciones y 3 punteros), así que caben 3 más.

### Subir de nivel a uno que ya está

*Deducido de pret; no se ha probado.* Dos formas, las dos con funciones del juego:

1. **Cambiar su experiencia y recalcular:** `SetMonData(mon, MON_DATA_EXPERIENCE, exp)` con la del nivel nuevo y `CalcMonLevelAndStats(mon)` (`calcStats`).
   - Esa experiencia la da `GetMonExpBySpeciesAndLevel`. También se puede calcular en la app: la tabla está en `a/0/0/3` (`growtbl.narc`, pret `heartgold.us/filesystem.csv:100`) y el ritmo de crecimiento, en los datos de la especie (`a/0/0/2`, que ya lee `yields.ts`).
   - `CalcMonStats` (`pokemon.c:314`) suma a los PS lo que crecen los PS máximos: uno con todos sus PS sigue con todos.
   - Sin movimientos propios: vaciar los cuatro huecos (`setMove` con 0) y llamar a `InitBoxMonMoveset`. *Deducido:* sin vaciarlos, `InitBoxMonMoveset` añade sobre los que tiene (`TryAppendBoxMonMove`, y si está lleno quita el primero, `pokemon.c:3049-3057`), y el resultado puede no ser el de un Pokémon nuevo de ese nivel.
2. **Volver a crearlo** con `CreateMonWithFixedIVs` (misma especie, personalidad e IV, nivel nuevo), y devolverle su objeto, su forma y, si los tiene, sus movimientos propios.

## 2. Movimientos de un nivel

- **La función:** `InitBoxMonMoveset(BoxPokemon *)` (`pokemon.c:3035-3060`). Lee la lista de movimientos de la especie y su forma (`LoadLevelUpLearnset_HandleAlternateForm`, `a/0/3/3`, `wotbl.narc`). Recorre los que se aprenden hasta su nivel, y si no caben quita el primero. Se queda con los **cuatro últimos**.
- **Es la que usa el juego con los entrenadores sin movimientos propios:** `CreateNPCTrainerParty` → `CreateMon` → `CreateBoxMon` → `InitBoxMonMoveset` (`pokemon.c:254`). Con movimientos propios, el juego los pone encima, hueco a hueco (`trainer_data.c:368-370`).
- **Por su huella:** sí. Aparece una vez en las dos ROMs (tabla de la §1). Recibe un dato.
- **Si un entrenador trae movimientos propios:**
  - Es el bit 0 de `trainerType`, el primer byte de su entrada en `a/0/5/5`. `TRTYPE_MON` es 0, `TRTYPE_MON_MOVES` 1, `TRTYPE_MON_ITEM` 2 y `TRTYPE_MON_ITEM_MOVES` 3 (`constants/trainers.h:759-765`; `trainer_data.h`, `TrainerData`).
  - `duo-battle/trainers.ts:17` ya lo lee para saber el tamaño de cada Pokémon, pero no lo devuelve.
  - El juego lo copia al combate: `EnemyTrainerSet_Init` pone el `Trainer` entero en `battleSetup->trainer[i]` (`trainer_data.c:30-31`). En memoria es el byte 0 de `SETUP.trainers + i × TRAINER_SIZE` (`program.ts:81` y `:86`; `duel.ts:33` ya lee la clase en el byte 1). *Deducido:* se puede leer ahí sin la ROM.
- **Cuántos [ROM-ES]:** de los 737 entrenadores (sin el 0), 486 son tipo 0, 7 tipo 2, 177 tipo 1 y 67 tipo 3. Es decir, **493 sacan los movimientos del nivel y 244 los traen propios**.
  - Todos los líderes, el Alto Mando, Lance, Rojo, las chicas kimono, Atlas (Archer) y el rival desde Pueblo Azalea en adelante traen movimientos propios.
  - Protón en el pozo (486) y Petrel en la guarida (488) no.

## 3. Forma de un nivel

### Dónde está

- **`a/0/3/4`** (`evo.narc`, pret `heartgold.us/filesystem.csv:131`): una entrada por especie (508 en las dos ROMs), de 44 bytes. Son 7 evoluciones de `{método, dato, especie}`, de 16 bits cada uno (`struct Evolution`, `struct_defs/personal_narc_structs.h:41-47`), y 2 de relleno. La lee `LoadMonEvolutionTable` (`pokemon.c:3929`).
- **Comprobado:** las de las 493 especies coinciden con `files/poketool/personal/evo.json` de pret, en ROM-ES y ROM-EN, y las dos ROMs son idénticas en este archivo.
- **No guarda la especie anterior:** para bajar de Staraptor a Starly hay que buscar qué especie tiene una evolución que llega a Staraptor. En HG/SS cada especie tiene una sola especie anterior.
- *Deducido:* lo lee la app con el puerto `ROM` y `openNarc`, como `trainers.ts` y `yields.ts`. No hay que llamar a nada del juego.

### Los métodos

`EvoMethod` (`constants/pokemon.h:565-592`):

- **Por nivel** (el dato es el nivel): `LEVEL`, `LEVEL_ATK_GT_DEF`, `LEVEL_ATK_EQ_DEF`, `LEVEL_ATK_LT_DEF`, `LEVEL_PID_LO`, `LEVEL_PID_HI`, `LEVEL_NINJASK`, `LEVEL_SHEDINJA`, `LEVEL_MALE`, `LEVEL_FEMALE`. Staraptor (Staravia a 34, Starly a 14) a nivel 13 es Starly.
- **Sin nivel:** `FRIENDSHIP` (también de día y de noche), `TRADE`, `TRADE_ITEM`, `STONE` (también solo macho o solo hembra), `ITEM_DAY`, `ITEM_NIGHT`, `BEAUTY`, `HAS_MOVE`, `OTHER_PARTY_MON`, `CORONET`, `ETERNA` y `ROUTE217`. El dato es un objeto, un movimiento, una especie o nada.

### Qué hace LinkCable con las que no van por nivel

*Deducido de su tabla:* las baja a niveles bajos y las deja a niveles altos.

- **Las baja:** Honchkrow a Murkrow a nivel 13 (piedra), Yanmega a Yanma a 17 (movimiento), Lickilicky a Lickitung y Delcatty a Skitty a 19 (movimiento y piedra), Dusknoir a Duskull a 25 (intercambio).
- **Las deja:** Froslass a 34, Magnezone a 35, las eeveeluciones a 38, Gallade a 55, Shiftry y Tangrowth a 56.
- Con un umbral único, el que encaja con todo está **entre 26 y 34** (§4).
- La guía solo dice «at an earlier stage if they wouldn't have evolved yet» [LC]. No se ha encontrado el valor en su código.

## 4. La tabla «jefe → entrenadores de los que salen»

### Números de entrenador

De `include/constants/trainers.h`, los equipos de `files/poketool/trainer/trainers.json` y los guiones donde se lucha [pret]. **Los 73 entrenadores usados coinciden en especie, nivel y tipo** con `a/0/5/5` y `a/0/5/6` de ROM-ES y de ROM-EN. Además, las dos ROMs tienen los 738 entrenadores idénticos byte a byte.

- **Líderes y su revancha:** las revanchas son los `_2`, en el Dojo Karate de Azafrán (`scr_seq_0832_T11R0101.s`):

  | Líder | Su número | Revancha |
  |---|---|---|
  | Pegaso | 20 | 712 |
  | Antón | 21 | 713 |
  | Blanca | 30 | 714 |
  | Morti | 31 | 715 |
  | Fredo | 32 | 716 |
  | Yasmina | 33 | 717 |
  | Aníbal | 34 | 718 |
  | Débora | 35 | 719 |
  | Brock | 253 | 720 |
  | Misty | 254 | 721 |
  | Lt. Surge | 255 | 722 |
  | Erika | 256 | 723 |
  | Sachiko | 257 | 724 |
  | Sabrina | 258 | 725 |
  | Blaine | 259 | 726 |
  | Azul | 261 | 727 |

  El 734 de Débora es su equipo en el combate múltiple de la Guarida del Dragón, no una revancha.
- **Alto Mando y Campeón:** Mento 245 → 702, Koga 247 → 703, Bruno 418 → 704, Karen 246 → 705 y Lance 244 → 701. Cada sala elige el `_2` o el normal según una condición (`scr_seq_0820` a `0824`). Rojo: 260, sin otro equipo.
- **Rival:** el guion elige según la inicial del jugador (`GetStarterChoice`; `scr_seq_0023_D18R0101.s:22-35`): 152 (Chikorita), 155 (Cyndaquil) o la otra.

  | Combate (guion) | Jugador con Chikorita (rival con Cyndaquil) | Con Cyndaquil (rival con Totodile) | Con Totodile (rival con Chikorita) |
  |---|---|---|---|
  | Pueblo Azalea (`0866_T23`) | 266 | 269 | 1 |
  | Torre Quemada (`0023_D18R0101`) | 267 | 270 | 263 |
  | Túnel Trigal (`0096_D37R0104`) | 289 | 271 | 288 |
  | Calle Victoria (`0110_D43R0103`) | 268 | 272 | 264 |
  | Mt. Moon (`0007_D02R0101`) | 286 | 287 | 285 |
  | Meseta Añil (`0819_T10R0101`) | 490 | 491 | 489 |

  En cada combate, la fuente es la columna de la fila siguiente.
- **Chicas kimono**, en el orden del teatro (`scr_seq_0928_T27R0501.s:749-797`): Zuki 162 (Umbreon), Naoko 160 (Espeon), Miki 164 (Flareon), Sayo 161 (Jolteon) y Kuni 163 (Vaporeon). Cada una apunta a la siguiente. **Kuni es la última:** #52 no dice de quién saca.
- **Team Rocket:**
  - Protón: 486 en el pozo; 706 en la Torre Radio.
  - Petrel: 488 en la guarida; 487 en la Torre Radio.
  - Atenea (Ariana): 479 en la guarida; 478 en la Torre Radio.
  - Atlas (Archer): 485, sin otro equipo.

  Los de la Torre Radio son entrenadores del mapa (`zone_event/181_D23R0104.json`, `182_D23R0105.json`). Por #52 ninguno es fuente: «los que no tienen fuente (Archer, Ariana…)». **Pero Protón, Petrel y Atenea sí tienen un equipo posterior.**
- *Deducido:* el combate de Atenea en la guarida es múltiple, con Lance a tu lado (`MultiBattle`, `scr_seq_0090_D35R0103.s:369`). Lleva `MULTI | AI` (`encounter.c:696-712`) y hoy no se retiene para la pareja (`NOT_OURS`, `program.ts:93`). LinkCable sí lo hace: «Where Lance or your rival fights beside you (the Rocket Hideout, the Dragon's Den), your partner takes their place» [LC].

### Lo que sale, y LinkCable

Cada jefe recorre su fuente en orden, a nivel de su Pokémon más alto y en la forma de ese nivel. Hard añade los 2 primeros y Harder sigue hasta 6. Se ha calculado sobre ROM-ES; ROM-EN da lo mismo, porque sus archivos son idénticos.

- **#52:** salta las líneas evolutivas que ya lleva, contando también las que va añadiendo. Las evoluciones que no van por nivel se quedan como están.
- **Especie, umbral 30:** salta solo la misma especie, tras bajarla de forma. Las que no van por nivel también bajan por debajo del nivel 30.
- **LinkCable:** su tabla [LC]. Para el rival, enseña el equipo del jugador que eligió Cyndaquil. El resto de líneas del rival no las da.

| Jefe | N.º | Lleva (el más alto) | Fuente | #52: Hard / Harder | Especie, umbral 30: Hard / Harder | LinkCable: Hard / Harder |
|---|---|---|---|---|---|---|
| Rival, Azalea | 266 / 269 / 1 | 3 (18) | 267 / 270 / 263 | Magnemite / Magnemite | Magnemite / Magnemite | Magnemite, Gastly / + Zubat |
| Pegaso | 20 | 2 (13) | 712 | Starly, Hoothoot / + Taillow, **Honchkrow** | Starly, Hoothoot / + Taillow, Murkrow | = especie |
| Antón | 21 | 3 (17) | 713 | Nincada, **Yanmega** / + Pinsir | Nincada, Yanma / + Pinsir | = especie |
| Blanca | 30 | 2 (19) | 714 | Girafarig, **Lickilicky** / + Bibarel, **Delcatty** | Girafarig, Lickitung / + Bibarel, Skitty | = especie |
| Rival, Torre Quemada | 267 / 270 / 263 | 4 (22) | 289 / 271 / 288 | **Sneasel** / igual | Golbat, Sneasel / igual | = especie |
| Morti | 31 | 4 (25) | 715 | Drifloon, **Dusknoir** / igual | Drifloon, Duskull / igual | = especie |
| Chicas kimono | 162, 160, 164, 161 | 1 (38) | la siguiente | **nada** | la eeveelución de la siguiente | = especie |
| Kuni | 163 | 1 (38) | — | nada | nada | «la de la siguiente» |
| Aníbal | 34 | 2 (31) | 718 | Meditite, Hitmonchan / + **Breloom** | Meditite, Hitmonchan / + Hitmonlee, Breloom | = especie |
| Yasmina | 33 | 3 (35) | 717 | Metang, **Skarmory** / + **Bronzong** | Metang, Magnezone / + Skarmory | = especie |
| Fredo | 32 | 3 (34) | 716 | Snover, Snorunt / + **Sealeo** | Snover, Snorunt / + Froslass | = especie |
| Rival, Túnel Trigal | 289 / 271 / 288 | 5 (34; 32 con Totodile) | 268 / 272 / 264 | **Kadabra** | Magneton | = especie |
| Débora | 35 | 4 (41) | 719 | Aerodactyl, Charizard / igual | igual | igual |
| Mento | 245 | 5 (42) | 702 | Bronzong | igual | igual |
| Koga | 247 | 5 (44) | 703 | Skuntank | igual | igual |
| Bruno | 418 | 5 (46) | 704 | Hariyama | igual | igual |
| Karen | 246 | 5 (47) | 705 | Weavile | igual | igual |
| Lance | 244 | 6 (50) | 701 | nada | nada | nada |
| Rival, Calle Victoria y Mt. Moon | 268, 286… | 6 | la siguiente | nada | nada | no sale |
| Lt. Surge | 255 | 5 (53) | 722 | Manectric | igual | igual |
| Sabrina | 258 | 3 (55) | 725 | Jynx, Wobbuffet / + Gallade | igual | igual |
| Misty | 254 | 4 (54) | 721 | Lanturn, Floatzel / igual | igual | igual |
| Erika | 256 | 4 (56) | 723 | Shiftry, **Roserade** / igual | Shiftry, Tangrowth / igual | = especie |
| Sachiko | 257 | 5 (50) | 724 | Toxicroak | igual | igual |
| Brock | 253 | 5 (54) | 720 | **Relicanth** | Golem | = especie |
| Blaine | 259 | 3 (59) | 726 | Torkoal, Camerupt / + Houndoom | igual | igual |
| Azul, Rojo | 261, 260 | 6 | 727, — | nada | nada | nada |
| Protón (pozo) | 486 | 2 (12) | (706) | — | nada | Zubat, Koffing / igual |
| Petrel (guarida) | 488 | 3 (24) | (487) | — | nada | Koffing / igual |

En negrita, lo que la regla de #52 da distinto de LinkCable.

**Comparación:**

- **La regla de #52 tal cual difiere en 16 de las 26 filas comparables.** Son las 23 de la tabla de LinkCable sin Lance, Azul y Rojo, con las cuatro chicas kimono por separado. Las razones:
  - **Las líneas evolutivas** quitan lo que LinkCable añade. Los Golbat del rival (lleva Zubat), Magnezone (Magnemite), Hitmonlee tras Hitmonchan (los dos vienen de Tyrogue), Froslass tras Glalie (Snorunt), Tangrowth (Tangela), Golem (Graveler), Magneton (Magnemite) y las cuatro eeveeluciones (Eevee).
  - **Las que no van por nivel** se quedan como están: Honchkrow, Yanmega, Lickilicky, Delcatty, Dusknoir.
- **Saltando solo la misma especie, ya bajada de forma, y bajando también las que no van por nivel por debajo de un umbral,** coinciden 25 de las 26 con cualquier umbral **entre 26 y 34**. Con 25 o menos falla Morti: Dusknoir se queda en Dusclops y no llega a Duskull. Con 35 o más falla Yasmina: Magnezone baja.
- **Lo que no encaja con ninguna regla simple:**
  - El rival en Azalea: LinkCable añade Gastly y Zubat, que ya lleva.
  - Protón y Petrel: sus Pokémon de más son especies que ya llevan. #52 no los tiene por fuente.

  *Deducido:* son filas de LinkCable hechas de otra forma, o a mano.
- **¿Es el mismo número en todas las versiones?** Comprobado en ROM-ES y ROM-EN: los mismos números y los mismos equipos, byte a byte. pret construye HeartGold y SoulSilver con el mismo `trainers.json`, sin nada propio de cada versión. *Deducido:* también en HeartGold y en los demás idiomas. **No comprobado:** no había ROM de HeartGold.

## 5. El nivel de la pareja, y qué tiene que viajar

### Lo que tiene cada juego

- **En el juego del retado, no:** su equipo se monta en `asChallenged` antes de `connect` (`duel.ts:403-409`). El del compañero llega después, como paquete del propio juego durante el combate. Un equipo ocupa 1424 bytes (ADR 0040).
- **En la app del retado, sí:**
  - El panel manda a todos su `FriendState` cada 10 fotogramas si ha cambiado (`features/friend-panel/src/logic/index.ts:169-179`), con el equipo en `WirePartyMon`: `level`, `hp` y `egg` (`families/pokemon/src/wire/index.ts:38-51`).
  - Los tres que lleva cada uno al combate son los tres primeros que no son huevo y tienen PS (`able` y `remember`, `duel.ts:675` y `:633-641`).
  - *Deducido:* con eso se calcula el más alto de los tres del compañero sin mandar nada nuevo. El suyo lo sabe el `Duel` del retado (`fought`).
- **El orden:** `invite` → `answer` → el compañero se une → `here` → `fightTogether()` → `asChallenged` (`friend-panel/src/logic/duo/battles.ts:140-213`). Cuando se monta el equipo del rival, el compañero ya está quieto en su mapa.
  - *Deducido, sin comprobar:* su `FriendState` ya no cambia. Solo podría llegar tarde si cambió justo antes de unirse: van por canales distintos de la sala.
- **La otra forma es mandarlo:** el compañero lo sabe exacto (`fought`, `duel.ts:639`) y podría ir en `here` o en `answer`. Eso cambia el formato del ADR 0040.

### Qué tiene que cambiar

- **La capacidad `DUO_BATTLE`:** `fightTogether()` no recibe nada (`families/pokemon/src/capabilities.ts:180`). El motor tiene que saber la dificultad, los dos ajustes de niveles y el nivel de la pareja: un dato nuevo en `fightTogether` o un método nuevo. Es **una capacidad cambiada: pide ADR** (CLAUDE.md, «Cuándo hace falta un ADR»).
- **El estado de la pareja (ADR 0031):** los ajustes son de la pareja, los cambia cualquiera, gana el último y se guardan con ella (#52).
  - Hoy `state` de `friend-panel.duo` lleva la partida, la pareja y lo vencido. Habría que añadir los ajustes con su hora, o un mensaje nuevo.
  - El archivo de `STORAGE` (`duo/<historia>-<ID>-<nombre>.json`) tendría que guardarlos.
  - Es **un cambio de formato de red: pide ADR**. Encaja con el 0031, como hicieron el 0033 y el 0043.
- **La invitación (ADR 0040), no:** quien decide el combate es el retado, con su copia de los ajustes. Los equipos llegan al compañero dentro de los paquetes del juego. Solo haría falta tocarla si el nivel de la pareja se mandara en vez de sacarlo de `FriendState`.
- *Deducido:* los Pokémon de más y los subidos cambian lo que se gana. `Gains` mira el nivel y la especie del rival en el combate (`foeAt`, `duel.ts:516-519`), así que reparte más experiencia. El premio no cambia: `prizeOf` se calcula antes de tocar nada (`:397`), con el nivel del último Pokémon del equipo original.

## Preguntas que piden decisión humana

1. **Línea evolutiva o especie.** Con «saltando las líneas evolutivas que el jefe ya lleva» (#52), las chicas kimono no traen nada, y eso choca con «cada chica kimono apunta a la siguiente», también de #52. Además, la tabla difiere de LinkCable en 16 de 26 filas. Saltando solo la misma especie, coincide en 25 de 26.
2. **Las evoluciones que no van por nivel.** Dejarlas como están, o bajarlas por debajo de un nivel, como parece hacer LinkCable (entre 26 y 34).
3. **De quién saca Kuni**, la última chica kimono.
4. **Los Rocket con equipo posterior.** Protón (486 → 706), Petrel (488 → 487) y Atenea (479 → 478) lo tienen. #52 los deja sin fuente y LinkCable da Pokémon de más a Protón y a Petrel.
5. **Qué entrenadores son jefes para la dificultad y para «niveles de jefes».** Hace falta la lista por número de entrenador. `story/bosses.ts` no los tiene, ni tiene al Alto Mando, a Lance, a Petrel ni al rival de la Meseta Añil. Tampoco dice qué pasa con las revanchas del Dojo y del Alto Mando, que son entrenadores aparte.
6. **Solo la siguiente fuente o todas.** Con la siguiente, al rival en Azalea, Torre Quemada y Túnel Trigal le llega uno como mucho, también en Harder. #52 dice «el siguiente equipo del rival».

## Sin comprobar

- **HeartGold y otros idiomas:** ni las huellas nuevas ni los entrenadores. Solo SoulSilver España y SoulSilver en inglés.
- **Nada en marcha:** no se ha llamado a `CreateMonWithFixedIVs`, `InitBoxMonMoveset` ni `GetMonExpBySpeciesAndLevel` con el juego en marcha. Tampoco se ha probado que un combate en pareja acepte un rival con más Pokémon o con niveles cambiados. Las huellas se han buscado en el código fijo de la ROM, que es el que carga el juego en `0x02000000`, no en un volcado de la memoria.
- **Cómo ordena LinkCable** cuando no salta lo repetido (el rival en Azalea, Protón y Petrel), y el valor exacto de su umbral.
