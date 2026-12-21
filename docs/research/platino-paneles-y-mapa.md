# Qué cambia en Platino respecto a HG/SS: los paneles y el mapa

- Fecha: 2026-12-21
- Ticket: #176 (mapa #175)
- Solo hechos, sin diseño. No hay ROM de Platino ni se ha ejecutado el juego: lo que necesita la ROM va como **sin confirmar**.

## Fuentes

| Nombre aquí | Qué es | Commit leído |
| --- | --- | --- |
| **Pt** | [pret/pokeplatinum](https://github.com/pret/pokeplatinum), en C | `27d419a6588771fdef357c8129840139e7d052ab` |
| **Pt-asm** | El mismo repositorio en 2022, cuando era el desensamblado entero de la ROM | `51f8669e138b744c9da3ef45b93948e04392c2ae` |
| **HG** | [pret/pokeheartgold](https://github.com/pret/pokeheartgold) | `da82c9d3c31ead534cc587721d8ab383fc608006` |
| **PKHeX** | [kwsch/PKHeX](https://github.com/kwsch/PKHeX), para la forma de la partida | `64cacb530903be80f5048c866e042cd58bc814ba` |
| **ss-link** | El motor `packages/engines/pokemon-hgss`, en `main` | `d6add8a` |

**Cómo se han comprobado las huellas.** Pt-asm es el desensamblado de Platino US, revisión 0 (`platinum.sha1`: `ce81046e…`), con la dirección de cada función. Se ha convertido a instrucciones Thumb con un programa propio y se han buscado en él las huellas de ss-link, contando cuántas veces salen. Es una comprobación sobre el código de una ROM real, pero **de una sola**. La revisión 1, la europea y la española quedan **sin confirmar**. Las direcciones `0x02…` de este informe son las de US revisión 0.

En las tablas:

- **Igual:** el mismo dato, archivo o código.
- **Números:** la misma forma y otros números.
- **Otra cosa:** hay que leerlo o hacerlo de otra manera.

## Resumen

| Pieza | Veredicto | Qué cambia |
| --- | --- | --- |
| Bloque de la partida, `PARTY`, `POSITION` | Números | equipo en `+0xAC` y posición en `+0x1294` del bloque; cabecera del bloque, `0x14` |
| `BATTLE` | Igual | todos los desplazamientos; solo cambia el puntero fijo |
| `SPRITES` | Números | la ruta del paquete; el número y la paleta de cada icono son los mismos |
| `GAME_TEXT` | Números | la ruta y los números de archivo |
| Sitio de cada mapa | Números | 593 mapas en vez de 540; la huella vale |
| Pokédex | Números | bloque `+0x133C`; las marcas de capturado y visto, en el mismo sitio dentro de ella |
| `WILD_ENCOUNTERS` | **Otra cosa** | dónde está la tabla es igual; por dentro es otra, y la hora solo cambia 2 huecos |
| Salvajes de todos los mapas | Números y **otra cosa** | un solo paquete; el índice va en otro sitio de la cabecera del mapa; las tablas, como arriba |
| `OVERWORLD` | Números, y **otra cosa** al crear | los campos del mapa van 4 bytes antes, un personaje ocupa 296 bytes y la función que los crea es otra |
| Surf | Números | la huella falla por un byte |
| `ON_SCREEN` | Igual | |
| `FRIEND_INTERACTION` | Números | una huella vale y la otra falla por un desplazamiento |
| Diálogos que no guardan | Números | 840 órdenes, dos contextos de guion y otros números para las órdenes que guardan |
| Pokémon que sigue | **Otra cosa** | solo en la Plaza Amistad, 20 especies, hecho con un guion |

## 1. La partida

### El bloque y su puntero

**Igual**, con otros números. `SaveData` se crea una vez al arrancar y su dirección se guarda en una variable fija, `sSaveDataPtr` (Pt `src/savedata.c`, `SaveData_Init` y `SaveData_Ptr`; HG `src/save.c`, `SaveData_New` y `SaveData_Get`). Los datos van detrás de una cabecera:

- HG: 4 campos, `0x10` bytes (HG `include/save.h`, `SaveData.dynamic_region`).
- Pt: 5 campos, `0x14` bytes (Pt `include/savedata.h`, `SaveData.body`). Pt-asm lo confirma: `sub_020245BC` (`SaveData_SaveTable`) suma `0x14`.

El puntero fijo en US revisión 0 es `0x021C0794` (Pt-asm, `sub_020245A4`, que es `SaveData_Ptr`).

Posiciones, sumando los tamaños de Pt (`src/savedata/save_table.c`, `SaveTableEntry_BodySize`) y contrastadas con PKHeX (`SAV4Pt.cs`, `SAV4HGSS.cs`). «Bloque» es lo que usa ss-link: la posición en el cartucho más la cabecera.

| Dato | HG, cartucho | HG, bloque | Pt, cartucho | Pt, bloque |
| --- | --- | --- | --- | --- |
| Perfil (nombre, ID, medallas) | `0x64` | `0x74` | `0x68` | `0x7C` |
| Equipo (capacidad, cuántos y los Pokémon) | `0x90` | `0xA0` | `0x98` | `0xAC` |
| Posición (mapa, entrada, x, z, dirección) | `0x1234` | `0x1244` | `0x1280` | `0x1294` |
| Pokédex | `0x12B8` | `0x12C8` | `0x1328` | `0x133C` |

La búsqueda sin datos (`findBlockPointer`) se apoya en que el equipo empieza por su capacidad, 6, también vacío. En Platino también es así (`Party.capacity`, Pt `include/party.h`). **Sin confirmar:** que en Platino solo señale al bloque bueno un puntero fijo, y que no haya antes en memoria otro puntero que lleve a una copia.

### `PARTY`

**Igual** por dentro: capacidad, cuántos hay y 6 Pokémon de 236 bytes (Pt `include/party.h`, `Party`). Solo cambia dónde empieza.

### `POSITION`

**Igual** por dentro: mapa, entrada, x, z y dirección, de 32 bits cada uno (Pt `include/location.h`, `Location`).

- Se actualiza a cada paso (Pt `src/overlay005/fieldmap.c`, líneas 389-391).
- El mapa 0 (`MAP_HEADER_EVERYWHERE`) no es un sitio real, como en HG.
- Hay 593 mapas, del 0 al 592 (`MapHeader_IDBoundsCheck` compara con `0x251`: Pt-asm, `sub_0203A024`). Son **otros mapas con los mismos números**: el 3 es Ciudad Jubileo.

### La Pokédex

**La parte útil es igual** (Pt `include/pokedex.h`, HG `include/pokedex.h`):

| Campo | Desde el principio de la Pokédex |
| --- | --- |
| Marca `0xBEEFCAFE` | `+0x00` |
| Capturados, un bit por especie (la especie n es el bit n−1) | `+0x04`, 64 bytes |
| Vistos, igual | `+0x44`, 64 bytes |

- Para el juego, una especie está capturada si tiene **las dos marcas**, capturada y vista (Pt `src/pokedex.c`, `Pokedex_HasCaughtSpecies`).
- Al final sí cambia: HG tiene 28 bytes más con las formas de Unown capturadas, y la forma de Pichu. Todo lo que va detrás (idiomas, Pokédex Nacional, Rotom, Shaymin, Giratina) está en otro sitio. En Platino ocupa `0x324` bytes; en HG, `0x340`.
- Los números de especie son los mismos, hasta el 493.

## 2. `BATTLE`

**Igual.** Los desplazamientos de `BATTLE_LAYOUT` y `BATTLE_CONTEXT` valen tal cual:

| Campo | HG y Pt | Fuente en Platino |
| --- | --- | --- |
| Tipo de combate | `+0x2C` | Pt-asm `ov16_0223DF0C` |
| Contexto | `+0x30` | Pt-asm `ov16_0223DF10` |
| Los cuatro equipos | `+0x68` | Pt-asm `ov16_0223DF20` (`BattleSystem_GetParty`) |
| Los cuatro entrenadores, de `0x34` bytes, con el nombre en `+0x14` | `+0xAC` | Pt `include/struct_defs/battle_system.h` y `trainer.h`; Pt-asm `ov16_0223DF00.s` |
| Hueco del equipo de cada combatiente, en el contexto | `+0x219C` | Pt-asm `ov16_02265154` (`selectedPartySlot`) |

- **Tipos de combate:** `trainer` 1, `doubles` 2 y `multi` 8 son los mismos bits (Pt `include/constants/battle.h`; ahí el 8 se llama `BATTLE_TYPE_2vs2`).
- **El puntero fijo.** El valor de HG, `0x021D1110`, es el segundo campo de `gSystem`: los datos que el juego pasa a su rutina de refresco de pantalla. Platino hace lo mismo: `SetVBlankCallback(BattleMain_VBlankCallback, battleSys)` (Pt `src/battle/battle_main.c`, líneas 462 y 911). En US revisión 0 es **`0x021BF680`** (Pt-asm `sub_02017798`: `gSystem` está en `0x021BF67C`).
- Al preparar un combate por conexión, ese puntero señala un rato a otra cosa (`battle_main.c`, línea 1696).
- El código de combate se carga en el trozo **16**, no en el 12.

## 3. Los archivos de la ROM

En Platino los paquetes tienen nombre, no `a/0/2/0` (Pt `platinum.us/filesys.csv`).

| Qué | HG/SS | Platino |
| --- | --- | --- |
| Iconos del equipo | `a/0/2/0` | `poketool/icongra/pl_poke_icon.narc` |
| Textos | `a/0/2/7` | `msgdata/pl_msg.narc` |
| Datos de especie | `a/0/0/2` | `poketool/personal/pl_personal.narc` |
| Salvajes | HG `a/0/3/7`, SS `a/1/3/6` | `fielddata/encountdata/pl_enc_data.narc` |

**La ROM trae también los paquetes de Diamante y Perla**, con casi el mismo nombre: `poke_icon.narc`, `msg.narc`, `personal.narc`, `d_enc_data.narc` y `p_enc_data.narc`. El juego usa los que llevan `pl_` (por ejemplo, Pt `src/map_header_data.c`, `MapHeaderData_LoadWildEncounters`).

### `SPRITES`

**Igual**, salvo la ruta.

- El archivo 0 son las paletas, y el icono de la especie n es el n + 7. El huevo es el 501, y las formas, los mismos números (Pt `src/pokemon_icon.c`, `PokeIconSpriteIndex`; orden en `res/pokemon/meson.build`).
- **La tabla de paletas es idéntica.** Se han comparado las 544 de `icon-of.ts` con `icon_palette` de cada `res/pokemon/*/data.json`.
- **Sin confirmar:** que los dibujos sean los mismos y que la imagen venga en el orden que acepta `ncgr` (baldosas, 4 bits).

### `GAME_TEXT`

**Igual** el formato y el cifrado (Pt `src/message.c`: claves 765, 596947 y 18749, las de `msg.ts`). Cambian los números de archivo (Pt `generated/text_banks.txt`):

| Lista | HG/SS | Platino |
| --- | --- | --- |
| Movimientos | 750 | 647 |
| Habilidades | 720 | 610 |
| Objetos | 222 | 392 |
| Sitios | 279 | 433 |

**Sin confirmar:** que sean los mismos en las ROM europeas.

### El sitio de cada mapa

**La huella `SECTION_OF_MAP` vale**: sale una sola vez, en `0x0203A138` (`MapHeader_GetMapLabelTextID`), con la tabla en su constante de `+10` (`0x020E601C`).

- Cada cabecera ocupa también 24 bytes, con el sitio en el byte bajo de `+0x12` (Pt `include/map_header.h`).
- **Cambia cuántas hay:** 593 en vez de 540 (`MAPS`).
- Se ha leído la tabla de Pt-asm entera: los 593 sitios coinciden con los de Pt.
- Hay 126 textos de sitio. 31 mapas usan el 0, «Mystery Zone»: mapas sin uso, el Subsuelo y otros.

### Los objetos que lleva un salvaje

**Igual**, salvo la ruta: el común en `+12` y el raro en `+14`, con 50 % y 5 %, y siempre si son el mismo (Pt `SpeciesData` en `include/struct_defs`; `src/pokemon.c`, `Pokemon_GiveHeldItem`).

## 4. Los salvajes

### Dónde está la tabla cargada

**Igual:** `FieldSystem + 0x14` → `+0x920`. Pt-asm `sub_0203A640` (`MapHeaderData_GetWildEncounters`) hace esa misma cuenta.

En un mapa sin salvajes el juego deja la tabla a cero (Pt `src/map_header_data.c`, línea 220).

### La tabla por dentro

**Otra cosa.** Ocupa `0x1A8` bytes en vez de `0xC4`, y las especies son de 32 bits (Pt `include/struct_defs/wild_encounters.h`).

| Desde | Qué | Forma |
| --- | --- | --- |
| `0x00` | Tasa de hierba | u32 |
| `0x04` | 12 huecos de hierba | nivel (1 byte y 3 de relleno), especie (u32) |
| `0x64` | Aparición masiva | 2 especies |
| `0x6C` | Día | 2 especies |
| `0x74` | Noche | 2 especies |
| `0x7C` | Poké Radar | 4 especies |
| `0x8C` | Formas de Shellos y Gastrodon | 5 números |
| `0xA0` | Tabla de Unown | u32 |
| `0xA4` a `0xCB` | Con un juego de GBA puesto: Rubí, Zafiro, Esmeralda, Rojo Fuego, Verde Hoja | 2 especies cada uno |
| `0xCC` | Surf | tasa (u32) y 5 huecos de 8 bytes |
| `0xF8` | Sin uso (ningún código lo lee) | igual |
| `0x124` | Caña Vieja | igual |
| `0x150` | Caña Buena | igual |
| `0x17C` | Supercaña | igual |

En los huecos de agua va **primero el nivel máximo y luego el mínimo**, al revés que en HG, y después la especie, en `+4`.

### Qué sale y cuándo

Pt `src/overlay006/wild_encounters.c`:

- **La hora solo cambia los huecos 2 y 3** (10 % cada uno). La lista de base es la de la mañana. HG tiene tres listas enteras.
- **Las franjas son las mismas horas:** mañana de 4 a 9, día de 10 a 19 (el juego llama «atardecer» a las 17-19, pero usa la lista de día) y noche el resto (Pt `src/rtc.c`, `TimeOfDayForHour`).
- **Otras cosas cambian huecos de la hierba:**
  - aparición masiva: 0 y 1;
  - Jardín Trofeo, con la Pokédex Nacional: 6 y 7;
  - juego de GBA puesto, con la Pokédex Nacional: 8 y 9;
  - Gran Pantano: sus Pokémon del día.
- **Probabilidades:**
  - hierba y Surf: las mismas que en HG;
  - Caña Vieja: 60, 30, 5, 4 y 1;
  - Caña Buena y Supercaña: 40, 40, 15, 4 y 1. ss-link usa 40, 30, 15, 10 y 5 para las tres.
- **No hay salvajes de Golpe Roca:** la tabla no los tiene.
- **Fuera de la tabla:** los árboles con miel, Feebas, el Jardín Trofeo y el Gran Pantano salen de `arc/encdata_ex.narc` (Pt `res/field/encdata_ex.order`).

### Todos los mapas

- El número de tabla va en la cabecera del mapa, `+0x0E` (u16), y `0xFFFF` es que no hay (Pt `include/map_header.h`). En HG va en el primer byte.
- Hay 183 tablas, y 154 mapas con una, cada uno la suya (leído de la tabla de cabeceras de Pt-asm).
- El sitio de cada mapa sale de la misma cabecera.

## 5. El mapa: `OVERWORLD`

### Las estructuras

Pt `include/field/field_system.h` y `src/map_object.c`; HG `include/field_system.h` y `include/map_object.h`.

| Dato | HG/SS | Platino | |
| --- | --- | --- | --- |
| Tarea en marcha | `+0x10` | `+0x10` | igual |
| Eventos y salvajes del mapa | `+0x14` | `+0x14` | igual |
| Posición | `+0x20` | `+0x1C` | números |
| Cámara | `+0x24` | `+0x24` | igual |
| Matriz del mapa | `+0x30` | `+0x2C` | números |
| Gestor de personajes | `+0x3C` | `+0x38` | números |
| Avatar del jugador | `+0x40` | `+0x3C` | números |
| Mapa en marcha | `+0x6C` | `+0x68` | números |
| Pokémon que sigue | `+0xE4` | no existe | otra cosa |
| **Tamaño de un personaje** | **300** | **296** | números (Pt-asm `sub_02062120`) |

Es igual todo esto:

- el gestor (cuántos, en `+4`; la lista, en `+0x124`) y sus 64 huecos;
- los campos de un personaje que usa ss-link: marcas, número, mapa, dibujo, dirección, datos libres, casilla, posición 3D, orden y tarea;
- las marcas 0, 1, 4, 5, 6, 9 y 18 (Pt `include/constants/map_object.h`, `map_object_move.c`, `unk_020655F4.c`), con el jugador en el número 255;
- la tarea que mueve a un personaje: su función en `+20` y sus datos en `+16` (Pt `include/sys_task_manager.h`), donde se engancha `GameCaller`;
- la tarea del mapa (Pt `include/field_task.h`).

### Las funciones que hoy se buscan por huella

| Huella de ss-link | En Platino US rev. 0 | ¿Vale? |
| --- | --- | --- |
| `FIELD`, el puntero al mapa | `0x0203D158`, `FieldSystem_GetPoketchSystem` | **sí**, una vez; da `0x021C07DC` |
| `REMOVE`, quitar un personaje | `0x02061B28`, `MapObject_SetFlagAndDeleteObject` | **sí**, una vez |
| `REDRAW`, rehacer el dibujo | `0x02061AD4` | **sí**, una vez |
| `SECTION_OF_MAP` | `0x0203A138` | **sí**, una vez |
| `START`, lanzar un guion | `0x0203E880`, `ScriptManager_Set` | **sí**, una vez |
| `FACE`, el personaje de delante | `0x0203CA40` | **no**: el avatar está en `+0x3C` (`6be8` en vez de `6c28`); con ese cambio, una vez |
| Pokémon de Surf | `0x021F261C`, en el trozo 5 | **no**: un número distinto (`210f` en vez de `2104`); con ese cambio, una vez |
| `CREATE`, poner un personaje | `0x020619DC`, `MapObjectMan_AddMapObject` | **no**: es otro código |
| `GET_SPRITE`, `SET_PARAMS` y las del 253 del trozo 1 | no existen | **no**: son del Pokémon que sigue |

- **Crear.** La función de Platino recibe **los mismos siete datos en el mismo orden** (gestor, x, z, dirección, dibujo, movimiento y mapa) y también deja número 0 y guion 0. En HG es un envoltorio de otra con tres datos más; en Platino lo hace todo ella. Sus diez primeras medias palabras (`b5f8 b088 1c05 1c0c a800 2100 1c16 1c1f` y el salto siguiente) no se repiten en el código fijo.
- **Quitar.** Pone también una marca de la partida, la del personaje. Las de los amigos son la 0, y con la 0 no se escribe nada (Pt `src/vars_flags.c`, `VarsFlags_GetFlagChunk`). Igual que en HG.
- **El trozo del mapa** es el 5, no el 1.
- **Código fijo.** Los dos juegos se compilan con el mismo compilador y opciones (`2.0/sp2p2`, `-O4,p`, Thumb: Pt y HG, `meson.build` y `meson/`), lo que explica que tantas huellas coincidan.
- **La memoria libre**, donde va el código de ss-link. Platino la reparte igual, con otros tamaños. En US revisión 0 van de `0x02270BC0` a `0x023E0000`, y el juego coge `0x13B810` para sus montones (Pt `include/constants/heap.h`, `src/system.c`). Quedan unos 207 KiB antes de restar las tablas del sistema (tareas y archivos), y ss-link usa los últimos 32 KiB. **Sin confirmar** con la ROM.

### Los dibujos y las órdenes

- **Protagonistas: los mismos números.** Chico 0, 21 (bici) y 178 (Surf); chica 97, 98 y 179 (Pt `generated/object_events_gfx.txt`). Los dibujos son los de Platino.
- **Hay lugares donde el protagonista lleva otro número** (Pt `src/player_avatar.c`, `Player_GetSpriteFromStateAndGender`): el Mundo Distorsión (212 y 263; con Surf, 258 y 259) y el gimnasio de Ciudad Corazón (210 y 211). No están en `SPRITES` de `overworld.ts`.
- **Las órdenes de movimiento son las mismas:** mirar 0; andar 12, 16, 20 y 84; correr 88 (Pt `generated/movement_actions.txt`).
- **Los números 232 a 245 están libres.** Los personajes de un mapa llevan su puesto en la lista (51 como mucho), los del Mundo Distorsión empiezan en el 128, los de otras consolas en el 256, y las plataformas del Mundo Distorsión y el gimnasio de Ciudad Rocavelo usan el 253 (Pt `include/constants/distortion_world.h`, `src/comm_player_manager.c`, `src/overlay009/ov9_02249960.c`, `src/overlay008/gym_features.c`).
- **Como dato de un guion**, 241 y 242 significan «la cámara» y «el que te sigue» (Pt `include/constants/scrcmd.h`). En HG también (`src/scrcmd_c.c`, líneas 1201-1203), y ahí ss-link ya usa esos dos.

### Exteriores

**Igual:** la matriz 0 es el mapa grande, y su número va en `+2` (Pt `include/map_matrix.h`). En Platino la usan 84 mapas: ciudades, rutas, lagos y la Zona de Combate. Son exteriores con su propia matriz, entre otros, el Gran Pantano, la Plaza Amistad, el Jardín Trofeo, el Frente Batalla, el Parque Compi, el exterior del Monte Corona y la Columna Lanza (tabla de cabeceras de Pt-asm).

### Surf, bici y Vuelo

- **Surf:** la función del Pokémon de debajo recibe lo mismo (personaje, x, z, dirección y si le sigue) y se usa igual (Pt `src/player_avatar.c`, `PlayerAvatar_InitMapFeatures` → `SurfMountRenderer_HandleSurfBegin`). En el Mundo Distorsión el juego usa otra (`src/overlay005/dist_world_surf_mount_renderer.c`).
- **Bici:** el dibujo y el estado son los mismos.
- **Vuelo:** el mismo esquema que en HG. Al salir y al aterrizar el juego esconde al jugador con la marca 9 (Pt `src/overlay006/hm_cut_in.c`, líneas 1035 y 3055), con un cambio de mapa en medio (`src/field_map_change.c`, `FieldTask_MapChangeFly`). **Sin confirmar:** si también lo enseña unos fotogramas al aterrizar, con la pantalla en negro (#133).

## 6. `ON_SCREEN`

**Igual.** La cámara está en `FieldSystem + 0x24` y sus campos coinciden: perspectiva, posición, objetivo y «arriba» (Pt `include/camera.h`). El mapa se dibuja en la pantalla de arriba.

En los interiores la cámara es **ortográfica**, y `screen.ts` calcula siempre con perspectiva. **Pasa en los dos juegos:** es la cámara 4, con los mismos números (Pt `src/overlay005/field_camera.c`; HG `asm/overlay_01_021EABA8.s`, `ov01_02206478`). La usan 300 de los 593 mapas de Platino y 324 de los 540 de HG. En Platino incluye todo el Mundo Distorsión.

## 7. `FRIEND_INTERACTION`

**Números.** El juego hace lo mismo al pulsar A: busca al personaje de delante, mira la marca 19 y la altura, y lanza su guion (Pt `src/unk_0203C954.c`, `sub_0203CA40`; `src/script_manager.c`, `ScriptManager_Set`).

- `START` vale, y los dos sitios que se leen a partir de ella (`+30` y `+36`) llevan a `0x0203E950` y `0x02050904`, lo esperado.
- `FACE` necesita el cambio de la tabla de arriba. El salto que se cambia sigue en `+6`.
- El código que mete `interaction.ts` lleva escritos dos números de HG: el gestor en `+60` (56 en Platino) y el salto de un personaje a otro, 300 (296).
- El guion 0, el de los amigos, también lleva a un archivo vacío (Pt `src/script_manager.c`, `ScriptContext_LoadAndOffsetID`; `res/field/scripts/unk_0402.s`).

## 8. ¿Puede guardar meter amigos en la partida?

**Sí, igual que en HG.** Al guardar, el juego copia a la partida **todos los personajes activos** del mapa, hasta 64 y sin mirar su número. Al continuar los vuelve a crear (Pt `src/map_object.c`, `MapObjectMan_SaveAll` y `MapObjectMan_LoadAllObjects`; `src/field_overworld_state.c`).

Se llega a esa copia por los mismos caminos (Pt `src/overlay005/save_info_window.c`):

| Camino | HG/SS | Platino |
| --- | --- | --- |
| Menú START, Guardar | sí | sí (guion común 2005) |
| Guiones comunes 2005 y 2006 | sí | **los mismos números** (`res/field/scripts/common.s`) |
| Orden de guion que guarda | `0xFE` | `0x12D`, `TrySaveGame`; siempre con la misma variable, `0x800C` |
| Orden que solo copia los personajes | `0x243` | `0x2B2` |
| **Abrir la mochila** desde el menú, y usar la Videocámara | sí | sí (`FieldSystem_SaveStateIfCommunicationOff`: `src/start_menu.c` línea 1166, `src/item_use_functions.c` línea 1016) |

- Abrir la mochila copia los personajes a la partida **en memoria**, no al cartucho. HG lo hace también (`ov01_021F4440`, desde `src/start_menu.c` línea 1007). Un guardado normal repite la copia.
- **Otras partes guardan sin repetir la copia:** GTS, combates y Plaza Wi-Fi, Frente Batalla, el Salón de la Fama y la Videocámara (`SaveData_Save` y `SaveData_SaveStateInit` en Pt `src/`). Guardan los personajes de la última copia.
- `TrySaveGame` está en `common.s` y, suelta, en los mapas del Frente Batalla y la Torre Batalla. `0x2B2`, solo en la Terminal Global (`res/field/maps/*/scripts.s`).

### Reconocer un diálogo que no guarda (`script.ts`)

| Dato | HG/SS | Platino |
| --- | --- | --- |
| Marca del guion en marcha | 222271 | igual (`0x3643F`) |
| Número del guion, `+10`; primer contexto, `+0x38` | | igual |
| **Contextos** | 3 | **2** (`NUM_SCRIPT_CONTEXTS`); detrás va otra cosa |
| Cuántas órdenes, `+0x60` del contexto; archivo, `+0x7C` | 853 | **840**; mismos sitios |
| `CallStd` | `0x14` | igual |
| Cabecera de la memoria (`BLOCK`) | | igual (`src/heap.c`) |

**Sin confirmar:** cuánto ocupa el archivo de guiones más grande de Platino (`MAX_FILE`).

## 9. El Pokémon que sigue

**Otra cosa.** Platino no tiene el sistema de HG. Un Pokémon te sigue **solo en la Plaza Amistad** (mapa 253), y lo hace el guion del mapa (Pt `res/field/maps/amity_square/scripts.s`).

- **Cuáles:** Pikachu, Clefairy, Psyduck, Pachirisu, Drifloon, Buneary, Happiny y las tres líneas iniciales de Sinnoh (16 especies). Con la Pokédex Nacional, además, Jigglypuff, Torchic, Skitty y Shroomish: **20**.
- **No es el primero del equipo:** la recepcionista ofrece los que valen y el jugador elige.
- **El personaje** ya está en el mapa, escondido. El guion le pone el dibujo, lo enseña y le da el movimiento `FOLLOW_PLAYER` (el 48).
- **Qué sabe el juego de él:** la especie, su hueco en el equipo y que está activo van en variables de la partida (`VAR_FOLLOWER_MON_SPECIES`, `_PARTY_ID` y `_ACTIVE`). El dibujo es un número fijo por especie (71 a 74, 78, 79, 185, 204 a 207 y 220 a 228). No hay variocolor, sexo, forma ni tamaño.
- **El mismo movimiento lo usan los acompañantes humanos** de la historia: Bosque Vetusto, Isla Hierro, Ruta 201, Cueva Extravío, Montaña Dura y Calle Victoria. Que haya alguien siguiendo no quiere decir que sea un Pokémon.
- De las demás especies no hay dibujo de seguidor. Los otros Pokémon del mapa son los de sus escenas.

## 10. El Mundo Distorsión

- Son 10 mapas (573 a 577 y 579 a 583), más uno sin uso (578), cada uno con su matriz. No cuentan como exteriores, no admiten bici ni Vuelo y no tienen salvajes en la tabla.
- **Los pisos comparten coordenadas.** Hay dos pisos cargados a la vez, y los ascensores te cambian de mapa **sin pantalla de carga y sin cambiar de sistema de casillas**: te suman unas casillas (Pt `src/overlay009/ov9_02249960.c`, `DistWorldElevatorPlatform_BeginMovement`). Cada piso guarda su desplazamiento en x, altura y z (`fielddata/tornworld/tw_arc.narc`, `DistWorldMapInfo`): el primero, 21, 288 y 10; el segundo, 0, 256 y 35.
- **La casilla ya no es solo x y z.** Se anda por el suelo, las paredes y el techo. En una pared, arriba y abajo cambian la **altura**, e izquierda y derecha cambian z; x no se mueve (Pt `src/player_move.c`, `sDistortionStepDirection*`). `POSITION` y el personaje de red de ss-link solo llevan x y z.
- **Si estás en una pared o en el techo** lo dicen las marcas del avatar (`PlayerAvatar_MapDistortionState`), no el personaje.
- **La Columna Lanza distorsionada** (mapa 221) es un mapa corriente con otra matriz.
- **Sin confirmar:** cómo se vería en una pared un personaje creado como los de ss-link, y qué altura tomaría.

## Sin confirmar

1. Las huellas en Platino US revisión 1, europea y española, y los punteros fijos de esas ROM.
2. Que la búsqueda sin datos dé con el bloque bueno, y que el equipo y la posición se lean en vivo donde dice la tabla.
3. Los números de los archivos de texto y las rutas en las ROM europeas.
4. Cuánta memoria deja libre Platino, y que no la use nadie.
5. Que crear, mover y quitar personajes con esas funciones funcione en el juego, y cuántos aguanta un mapa.
6. El aterrizaje de Vuelo, y los amigos en el Mundo Distorsión y la Plaza Amistad.
7. El tamaño del archivo de guiones más grande.
8. Que los iconos tengan el orden de baldosas que espera ss-link.
