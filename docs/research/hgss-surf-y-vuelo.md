# HG/SS: ver a un amigo haciendo Surf o usando Vuelo

Investigación del issue #133 (parte 1 de #71, mapa #45). Solo hechos, con su fuente; no propone diseño.

- **pret**: `github.com/pret/pokeheartgold`, commit `da82c9d3c31ead534cc587721d8ab383fc608006`. Las direcciones `ov01_…`, `sub_0…` son las de pret (HeartGold y SoulSilver de EE. UU.); solo identifican la función.
- **ss-link**: `packages/engines/pokemon-hgss/src/overworld/`, `packages/features/friends-on-map/` y los ADR 0028, 0029, 0036 y 0049.
- **Comprobado con el juego** en SoulSilver ES (`IPGS`) y EN (`IPGE`), con una copia de `totodile-segundo` (mapa 35, al aire libre), con el motor de la app y unos scripts que no se publican. HeartGold no se ha probado: no hay ROM en los recursos.

## 1. Surf

### Cómo dibuja el juego a alguien haciendo Surf

Son dos cosas distintas:

- **El protagonista sentado**: un dibujo del personaje, `SPRITE_SWIMHERO` (178) o `SPRITE_SWIMHEROINE` (179) (`include/constants/sprites.h`). Son los números que ss-link ya mira (`SURFING` en `overworld.ts`). El juego se lo pone con `ov01_021F3084` en la tarea de subir al agua (`ov01_021F2118`, `asm/overlay_01_021F1AFC.s`).
- **El Pokémon sobre el que va**: un **efecto del mapa**, no un personaje. Lo crea `ov01_021FE7DC(objeto, x, z, dirección, sigue)` (`asm/overlay_01_021FE780.s`, `include/overlay_01_021FE780.h`):
  - Recibe **cualquier personaje** (`LocalMapObject *`), no al protagonista. Lo llaman la tarea de subir al agua y `PlayerAvatar_InitMapFeatures` (`src/player_avatar.c`), al cargar un mapa con el jugador haciendo Surf (`ov01_021FE7DC(mapObject, x, z, direction, 1)`).
  - Con `sigue` = 1 se pone donde está el personaje y, en cada fotograma (`ov01_021FE8C8`):
    - lo sigue;
    - sube y baja (de `0x400` a `0x4000`);
    - levanta el dibujo del personaje: escribe su desplazamiento en `+0x88` del personaje (`sub_0205F9A0`, `unk88` en `src/map_object.c`);
    - gira con él (`ov01_021FE970`, por la dirección del personaje).
  - Con `sigue` = 0 se queda en la casilla `x, z` sin seguir a nadie. La tarea de subir al agua lo crea así en la casilla del agua y luego lo engancha (`ov01_021FE9F4(efecto, 1)`).
  - Es el efecto número 4 (`ov01_02208C5C`, `asm/overlay_01_data_02208BFC.s`), que está en la lista que el mapa carga siempre (`defaultFieldEffectRenderers`). No hace falta cargar nada.
- **Se quita solo si el personaje deja de ser él.** En cada fotograma comprueba con `sub_0205F0A8(objeto, número, mapa)` que el personaje sigue activo, con el mismo número y en el mismo mapa. Si no, se borra (`ov01_021F1640` → `sub_02068B48`). Al borrarse pone a cero el desplazamiento `+0x88` del personaje que tenía guardado (`ov01_021FE8B0`). Al bajar del agua, el juego lo borra él mismo con `ov01_021F1640` (en `ov01_021F23B8`).
- El efecto no es un personaje: `FieldSystem_SyncMapObjectsToSaveEx` (ADR 0036) no lo ve. **Sin comprobar** que guardar la partida con un amigo haciendo Surf no deje nada.

### Lo comprobado con el juego

Con el mapa en marcha, con `GameCaller` (ADR 0028) enganchado a la tarea del jugador:

1. `MapObject_Create` con el dibujo 178 y un número nuestro: sale el protagonista sentado, sin nada debajo.
2. `ov01_021FE7DC(personaje, x, z, 1, 1)`: aparece el Pokémon de Surf debajo y el personaje sube. Su `+0x88` pasa a `(0, 0x7800, 0x4000)`.
3. Con las órdenes de andar y de mirar que ya usa ss-link (`giveOrder`), el Pokémon de Surf le sigue, sube y baja, y gira con él.
4. `MapObject_Delete` del personaje: el Pokémon de Surf desaparece en el fotograma siguiente.
5. Otro personaje a pie con el mismo número, en el mismo hueco: sale sin Pokémon de Surf y con `+0x88` a cero. El jugador sigue andando.

Igual en ES y en EN. Se hizo en tierra: **sin comprobar** sobre el agua (la altura la calcula el juego por la casilla en las dos cosas, `MapObject_RecalculatePositionHeight` y la del personaje).

### Huellas (trozo 1, el del mapa)

Las funciones están en el trozo 1 (`ov01`), fuera de `CODE_PART`. ss-link ya busca huellas ahí, leyendo el trozo de la ROM (`follower-look.ts`, ADR 0049). El trozo en la RAM es igual al de la ROM con el mapa en marcha (comprobado byte a byte en las dos).

| Función | Huella | ES | EN |
| --- | --- | --- | --- |
| `ov01_021FE7DC` (crear) | `b570 b08c 1c0c 1c16 aa05 2100 6011 6051 1c05 6091 9308 .... .... 2104 9009 .... .... 900a 9810 950b 2800` | `0x021FE81C` | `0x021FE7DC` |
| `ov01_021FE8C8` (cada fotograma) | `b570 b086 1c0d 6b2c 68e9 1c06 692a 1c20 .... .... 2800 .... 1c30 .... ....` | `0x021FE908` | `0x021FE8C8` |
| `ov01_021F1640` (borrar) | el salto en `+26` de la anterior | `0x021F1680` | `0x021F1640` |

- Cada huella aparece **exactamente una vez** en cada una. El trozo empieza en `0x021E5940` (ES) y `0x021E5900` (EN).
- En EN, las direcciones son las de pret.
- No hay `#ifdef HEARTGOLD` en `asm/overlay_01_021FE780.s`.
- Borrar el efecto a mano no hace falta para lo comprobado: basta con quitar al personaje (punto 4).

### Lo que ya hace el que hace Surf

- `self()` (`overworld.ts`) devuelve `hidden` con el dibujo 178 o 179, y la sala manda `actor: null` («no me dibujes»). Por eso hoy los demás dejan de verlo.
- Mientras hace Surf el juego oculta al Pokémon que le sigue (`sub_0206A054` y `sub_0206A040`, ya citados en `hgss-seguidor-emotes.md`): `followerOf` no lo manda.
- Al subir, la tarea (`ov01_021F2118`) crea el Pokémon de Surf en la casilla del agua, sin seguir a nadie, y más tarde se lo engancha. El dibujo del jugador lo cambia con `ov01_021F3084`, en varios pasos. Al bajar (`ov01_021F23B8`), pone el dibujo a pie, borra el efecto y deja el estado a 0. **Sin comprobar** con el juego en qué fotograma cambia el dibujo a 178 y de vuelta: ninguna partida de prueba tiene Surf.

## 2. Vuelo

### Qué hace el juego

- `Task_UseFlyInField` (`src/start_menu.c`) → `sub_02067C30` (`asm/unk_02067A60.s`):
  - el grito del Pokémon;
  - las órdenes 73, 33 y 74 al jugador (`_020FE7AC`): la 73 y la 74 ponen y quitan `MAPOBJECTFLAG_LOCK_DIRECTION` (bit 8), y la 33 lo pone mirando abajo;
  - el dibujo del Pokémon que vuela, `ov02_02249458` (`asm/overlay_02_02248728.s`), con sus propios gráficos (`SysTask`), no con un personaje;
  - después, el cambio de mapa (`GetFlyWarpData`).

### Lo que dice `self()` mientras vuela

Con Vuelo puesto en la RAM de la copia (el movimiento en el Pokémon, la medalla y tres destinos), volando de la Ruta 31 (mapa 35) a Ciudad Cerezo (mapa 67). Fotogramas de SoulSilver ES (EN, igual con 601 más):

| Fotograma | `self()` | Qué se ve |
| --- | --- | --- |
| 3089 | `35 (524,273)`, el campo ocupado | El grito, el jugador en su sitio |
| 3158–3181 | igual, con las órdenes 73, 33 y 74 | Se gira hacia abajo |
| 3290 | `hidden`: **el juego oculta al jugador** (bit 9) | El dibujo del vuelo se lo lleva |
| 3395 | `away`: no hay mapa | Negro, cambio de mapa |
| 3534 | `67 (564,392)`, **visible** | La pantalla aún en negro |
| 3545 | `hidden` (bit 9) | El pájaro baja con el jugador |
| 3678 | `67 (564,392)`, visible | El jugador en tierra |
| 3697 | igual, el campo libre | Ya se puede mover |

- Hoy la sala manda `actor: null` con `hidden` y nada sin mapa: **el amigo ya desaparece al despegar y vuelve a salir al llegar.**
- Al llegar se ve **11 fotogramas** (`3534`–`3545`) en el sitio de llegada, con la pantalla aún en negro, y luego vuelve a estar oculto **133 fotogramas** (unos 2,2 s). A 15 mensajes por segundo, los demás pueden recibir esos 11 fotogramas: lo verían aparecer, desaparecer y volver a salir.
- En los 11 fotogramas, el campo está ocupado (`busy`), con el dibujo de siempre (0), la orden 255 y las marcas `2000e421`. Al ocultarse cambia solo el bit 9 (`2000e621`).
- **Sin comprobar** si al entrar por una puerta o una escalera también hay fotogramas visibles con la pantalla en negro, ni cuánto tiempo pasa ocupado el campo.

## 3. El mensaje de `friends-on-map` (ADR 0029)

- Una app de hoy toma como `null` («no me dibujes») un mensaje cuya `v` no sea 1 (`parse` en `friends-on-map/src/logic/index.ts`).
- `parseWireActor` (`family-pokemon/src/wire`) toma como `null` todo el personaje si `look` o `pace` no son de su lista. Los campos que no conoce **los ignora**: así llegó `follower` (ADR 0049) sin cambiar de versión.
- Así que, para una app de hoy:
  - un mensaje con `v` 2 deja de dibujar al amigo **también a pie**;
  - un `pace` o un `look` nuevos (`surf`) lo dejan de dibujar solo mientras dure;
  - un campo nuevo aparte lo dibuja como si fuera a pie.

## 4. De paso

- La copia de `totodile-segundo.sav` lleva **un amigo guardado**: un personaje con el número 232 en (523, 270), con el dibujo del protagonista, y a su lado un Quilava con el número 224 (dibujo 586). Se ve al cargarla, sin ss-link, en ES y en EN. El 224 no es de los números de hoy (239 a 245, ADR 0049): parece de una versión anterior de la app. Molesta en las pruebas que buscan el número 232.
