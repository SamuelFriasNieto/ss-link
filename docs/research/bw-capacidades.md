# Blanco/Negro frente a las capacidades del MVP

Investigación para el issue #49 (mapa #45). Pregunta: ¿qué tiene **Pokémon Blanco/Negro** (BW) equivalente a cada capacidad que usa o va a usar el MVP, y qué hay hoy en los contratos de la familia `pokemon` que da por hecha la Gen 4?

Solo hechos, cada uno con su fuente. Lo que no se ha podido comprobar va marcado **[sin confirmar]**. No se propone diseño.

## Fuentes

Leídas el 2026-12-16. Las de terceros son datos, no se ha ejecutado nada de ellas.

| Clave | Fuente | Qué es |
| --- | --- | --- |
| **[DEC]** | [squiddonaut/pokeblack](https://github.com/squiddonaut/pokeblack), commit `67d91a78` | Decompilación (en curso) de Pokémon Black (EE. UU.). Casi todo es todavía ensamblador, con nombres `FUN_…`: da la forma del código (Thumb/ARM, trozos, direcciones), no nombres de funciones. |
| **[PKX]** | [kwsch/PKHeX](https://github.com/kwsch/PKHeX), commit `95a9d431` | `PKM/PK5.cs`, `PKM/PK4.cs`, `PKM/Util/PokeCrypto.cs`, `PKM/Strings/StringConverter5.cs`, `Saves/SAV5.cs`, `Saves/Access/SaveBlockAccessor5BW.cs`, `Saves/Substructures/Gen5/*` (`PlayerData5`, `PlayerPosition5`, `Misc5`, `EventWork5`, `KeySystem5`), `Legality/Legal.cs`. |
| **[PP-PK5]** | Project Pokémon, [BW PK5 Structure](https://projectpokemon.org/home/docs/gen-5/bw-save-structure-r60/) | Formato PK5. |
| **[PP-SAV]** | Project Pokémon, [BW Save Structure](https://projectpokemon.org/home/docs/gen-5/bw-save-structure-r73/) | Bloques de la partida. |
| **[PP-BP]** | Project Pokémon, [Notable Breakpoints](https://projectpokemon.org/home/docs/other/notable-breakpoints-r31/), tabla «Pokémon BW (U)» | Direcciones de RAM y de funciones encontradas por la comunidad (sobre todo Bond697). No dice si son de Black o de White. |
| **[PP-FS]** | Project Pokémon, [B2W2 File System](https://projectpokemon.org/home/docs/gen-5/b2w2-file-system-r8/) | Archivos de la ROM de **Black 2/White 2**, no de BW. |
| **[UPR]** | [Ajarmar/universal-pokemon-randomizer-zx](https://github.com/Ajarmar/universal-pokemon-randomizer-zx), commit `7f00eb86` | `config/gen5_offsets.ini`, `constants/Gen5Constants.java`, `pptxt/PPTxtHandler.java`: archivos de la ROM y trozos de código por versión de BW, con sus CRC32. |
| **[MDS]** | [JesseTG/melonds-ds](https://github.com/JesseTG/melonds-ds), commit `f394adba` (el mismo que fija `tools/core/melonds/source.env`) | `config/definitions/system.hpp`, `config/console.cpp`, `core/core.cpp`. |
| **[BP]** | Bulbapedia, vía resultados de búsqueda (la web devuelve 403 a las descargas automáticas): [Experience](https://bulbapedia.bulbagarden.net/wiki/Experience), [Walking Pokémon](https://bulbapedia.bulbagarden.net/wiki/Walking_Pok%C3%A9mon), [Cheren](https://bulbapedia.bulbagarden.net/wiki/Cheren) | Mecánicas de juego. Fiabilidad menor: no se ha leído la página entera. |
| **[SS]** | Este repositorio (`origin/main`, `3ee8071`) | `packages/families/pokemon/src/{capabilities.ts,wire/,gen4/,family.ts,…}`, `packages/systems/nds`, `packages/engines/pokemon-hgss`, `packages/adapters/libretro-desktop`. |

## 1. La consola y la ROM

- **BW es un juego «DSi Enhanced»**, no exclusivo de DSi. [DEC] (README: «Version 1.0 USA/EUR NDSi Enhanced»; lleva `twl_tail.bin`). [PP-BP] cita una «DSi Detection Routine» (`0x02085D54`) y un «DSi library overlay» en `0x0272E9E8`, una dirección **por encima de los 4 MiB** de la RAM de una DS.
- **melonDS DS arranca BW en modo DS, con 4 MiB.** La opción `melonds_console_mode` vale `auto` por defecto, y `auto` elige DSi solo si la cabecera dice «solo DSi» (código de unidad `03h`) o hace falta instalarlo en la NAND. Si no, DS. En modo DS, `RETRO_MEMORY_SYSTEM_RAM` mide 4 MiB; en DSi, 16 MiB. [MDS] ss-link no cambia esa opción [SS: no aparece `console_mode` en `packages/`]. Que el código de unidad de BW sea `02h` es lo que se deduce de «DSi Enhanced», **[sin confirmar]** en una cabecera real.
- **Código de juego**: `IRBO` es Black EE. UU. y `IRAO` es White EE. UU. ([DEC] `lib/syscall/asm/_secure_IRBO.s` e `_IRAO.s`). Los de España son `IRBS` (Black) e `IRAS` (White), y los de Black 2/White 2 empiezan por `IRE`/`IRD`. [UPR]
- **Trozos de código (overlays)**: hay 237, del 0 al 236 (`main.lsf`; el 93 es el combate entero). Todos van comprimidos (BLZ) menos el 1, 2, 7, 37, 79, 80, 95 y 228 ([DEC] `black.us/overlay_compression.txt`). Todos se cargan en la RAM principal, entre `0x021542C0` y algo más de `0x02212560`, **menos el 95, que se carga en VRAM** (`0x06898020`). El ARM9 lleva también cargas automáticas a ITCM (`0x01FF8000`), DTCM (`0x02FE0000`), `0x02400000` («MAINEX») y VRAM (`0x06898000`). Las dos últimas solo ocupan unos cientos de bytes de ensamblador ([DEC] `main.lsf` y el árbol del repositorio). Qué carga `MAINEX` en modo DS **[sin confirmar]**.
- **Trozos conocidos de BW1** (`IRBO`, [UPR]): campo `21`, combate `93`, música del combate `94`, evolución `195`, recogida `92`, legendarios errantes `10`. El combate es el overlay 93, en `0x021B6100` ([DEC] `main.lsf`: `battle_server`, `battle_client`, `battle_net`, `battle_pokeparam`, `battle_calc`, `battle_field`…). Según [PP-BP], el GTS es el `114`, el combate por Wi-Fi el `175` y el Regalo Misterioso el `121` (estos tres, de White EE. UU.).
- **Black y White no tienen las mismas direcciones.** Respecto a Black EE. UU., White EE. UU. desplaza el código del ARM9 a partir de varios puntos (como mucho `0x20` bytes) y los overlays 21, 88, 172 y 181 ([DEC] `white.us/addr_shift.txt`, `white.us/overlay_shift.txt`). [PP-BP] dice para BW (J): «Black offsets are White offset minus 0x20». Y cada idioma tiene su propio ARM9 y sus overlays: [UPR] da CRC32 distintos del ARM9 y de los overlays 10, 21, 88, 92, 93, 94, 195, 204 y 223 para White EE. UU. y Black España.
- **Archivos de la ROM de BW1** ([UPR], `IRBO`): textos `a/0/0/2` y `a/0/0/3`, sprites `a/0/0/4`, zonas `a/0/1/2`, datos personales `a/0/1/6`, movimientos por nivel `a/0/1/8`, evoluciones `a/0/1/9`, movimientos `a/0/2/1`, objetos `a/0/2/4`, guiones `a/0/5/7`, entrenadores `a/0/9/2`, equipos de entrenador `a/0/9/3`, mapas `a/1/2/5`, salvajes `a/1/2/6`.
- **El texto de la ROM de Gen 5 va cifrado** con una clave de 16 bits que gira 3 bits en cada carácter. El juego lo descifra con una tabla propia (`Generation5.tbl`). [UPR] `PPTxtHandler.java`.

## 2. Las capacidades de hoy

### `PARTY` (equipo)

- **Formato PK5**: 136 bytes guardados más 84 de combate, **220 en total** (PK4: 236). Cifrado, suma de comprobación y orden de los bloques A-D son **los mismos que en PK4**: PKHeX usa la misma función (`PokeCrypto.Decrypt45`/`Encrypt45`) para PK4 y PK5. La zona de combate se cifra con el PID, sin barajar. [PKX] [PP-PK5]
- **Campos que cambian frente a PK4** [PKX `PK5.cs`] [PP-PK5]:
  - **Naturaleza**: byte propio en `0x41`. En PK4 es el PID módulo 25. Al pasar un PK4 a PK5, PKHeX la copia aparte («Disassociate Nature and PID, pk4 getter does PID%25»).
  - `0x42`: bit 0 = habilidad oculta (del Dream World), bit 1 = Pokémon de N.
  - **Mote** (`0x48`, 11 unidades) y **nombre del entrenador original** (`0x68`, 8 unidades): **UTF-16**, terminados en `0xFFFF`, con algunos caracteres propios del juego (lista en [PP-PK5]). En Gen 4 se usa la tabla propia del juego. Máximos: 10 letras de mote y 7 de entrenador. [PKX `SAV5.MaxStringLengthNickname = 10`]
  - Zona de combate: estado `0x88`, nivel `0x8C`, PS `0x8E`, PS máximos `0x90`, y Ataque, Defensa, Velocidad, At. Esp. y Def. Esp. en `0x92`–`0x9A`: **las mismas posiciones que lee hoy `gen4/pk4.ts`**. Lo que cambia es lo que viene después: carta (`0x9C`–`0xD3`) y nada más hasta `0xDB`.
  - Siguen igual: especie `0x08`, objeto `0x0A`, ID `0x0C`, experiencia `0x10`, habilidad `0x15`, idioma `0x17`, EVs `0x18`, movimientos `0x28`, IVs, huevo y mote `0x38`, forma `0x40` (bits 3-7).
- **Números más altos** [PKX `Legal.cs`]: especies ≤ 649 (Gen 4: 493), movimientos ≤ 559 (467), habilidades ≤ 164 (123), objetos ≤ 632 en BW (HG/SS: 536). PKHeX usa **una sola numeración** de especies, movimientos, habilidades y objetos para las dos generaciones: al pasar a PK5 copia el objeto tal cual si BW lo tiene, y si no lo quita (`PK4.ConvertToPK5`).
- **Equipo en la partida**: bloque `0x18E00` (`0x534` bytes). Cantidad en `+4` (PKHeX la lee como un byte) y los seis Pokémon desde `+8`, de 220 en 220. [PKX `SAV5.cs`] [PP-PK5: «party … at offset 0x18e08»]. Qué hay en `+0` **[sin confirmar]**. En HG/SS, `gen4/party.ts` exige un u32 `6` en `+0`.
- **Equipo en la RAM**: [PP-BP] (BW U) da `0x0221BBD0` como «Start of save data in RAM (when saving, all relevant data is written here, then cart RAM, then .sav)», y la guardería en `0x0223C9D0`. La diferencia es exactamente `0x20E00`, el bloque de la guardería en la partida [PKX]: la copia en RAM sigue la forma del archivo. Por cuenta propia, el equipo estaría en `0x0221BBD0 + 0x18E00` **[sin confirmar]**. Un mensaje antiguo de un foro da `0x022349B4` para el primer Pokémon de Black (solo visto en el resumen de un buscador: la página devuelve 403) **[sin confirmar]**, que no cuadra con esa cuenta (`0x022349D8`). Si esa dirección es fija o va con un puntero, como en HG/SS, **[sin confirmar]**.

### `POSITION` (con su `world`)

- **En la partida**: bloque «Trainer Position», `0x19500`. Mapa como int32 en `+0x80`, y X `+0x86`, Z `+0x8A`, Y `+0x8E` como u16. [PKX `PlayerPosition5.cs`] Son **tres coordenadas**, no dos como en HG/SS (`mapId`, `x`, `y`). PKHeX no dice cuál es la altura.
- **Zonas**: `a/0/1/2` tiene la tabla de zonas ([UPR] «MapTableFile», [PP-FS] «zonedata» en B2W2). BW es una sola región: qué valor de `world` usarían BW y B2W2, y si comparten números de mapa, **[sin confirmar]**.
- Dónde está en la RAM la posición en vivo **[sin confirmar]**. Según [PP-BP] solo está la copia de la partida.

### `BATTLE` (rivales en el campo)

- El combate es el overlay 93 ([DEC], [UPR]), con hasta **4 clientes** (`BTL_CLIENT_MAX 4`, [DEC] `include/battle_common.h`). [PP-BP] da algunas direcciones dentro del combate (contadores de movimientos de un combate salvaje y de uno de entrenador, en `0x0226…`) y «Battle routine(setup)» en `0x021C0A6C`.
- Una estructura de combate con punteros a los equipos, como la de HG/SS (`+0x68`…`+0x74`), **[sin confirmar]** en BW. El código está sin descompilar.

### `OVERWORLD` (amigos en el mapa)

- Campo: overlay 21 ([UPR] `FieldOvlNumber=21`). Gestor de guiones en `0x02011298` [PP-BP]. Sprites de personajes en `a/1/2/6` en B2W2 [PP-FS]; en BW1 **[sin confirmar]**.
- BW tiene mapas en 3D con altura (ver `POSITION`). Las funciones para crear, mover y quitar personajes **[sin confirmar]**: no hay nombres en [DEC].
- Guarda en la partida un bloque «Overworld State» (`0x1E200`, `0x1400` bytes) [PKX]. Si ahí entran personajes del mapa (el riesgo del ADR 0028/0036) **[sin confirmar]**.

### `STORY` (historia compartida)

- **Perfil** (bloque `0x19400`, «Trainer Data») [PKX `PlayerData5.cs`]: nombre en `+0x04` (`0x10` bytes, UTF-16), ID de 32 bits en `+0x14` (TID abajo, SID arriba), idioma `+0x1E`, juego `+0x1F`, sexo `+0x21`.
- **Medallas**: **no están en el perfil**, sino en el bloque «Misc» (`0x21200`), un byte de bits en `+0x04`, detrás del dinero (`+0x00`, u32). En `+0x58` guarda las especies con las que se ganó cada medalla. [PKX `Misc5.cs`] Fechas de las medallas desde `0x1C704` [PP-SAV].
- **Banderas y variables** (bloque `0x20100`, «EventWork»): `0x13E` variables u16 y, detrás, `0xB60` banderas de un bit (B2W2: `0x1AF` y `0xBF8`). [PKX `EventWork5.cs`] Qué banderas son las de entrenador vencido **[sin confirmar]**.
- **Mochila**: bloque `0x18400` (`0x9C0` bytes) [PKX]. Cómo van los bolsillos **[sin confirmar]**.
- **Entrenadores** en `a/0/9/2`, equipos en `a/0/9/3`, guiones en `a/0/5/7`. Alto Mando y campeón de Black EE. UU.: entrenadores 228–232 y 587 (White: 586). [UPR]
- **Partida en el cartucho**: 512 KiB. La principal empieza en `0x0`, la copia en `0x24000`; cada bloque lleva su CRC16-CCITT y una tabla de sumas al final (`0x23F00`). [PP-SAV] [PKX `SAV5.cs`, `SaveBlockAccessor5BW.cs`]

### `DUO_BATTLE` (combates de la historia en pareja)

- El juego tiene **combates múltiples con un compañero controlado por el juego**: Cheren lucha a tu lado contra dos soldados del Equipo Plasma [BP, Cheren]. El combate admite cuatro participantes (`BTL_CLIENT_MAX 4`, [DEC]).
- Tiene código de combate por conexión (`battle_net` en el overlay 93, [DEC]) y combates inalámbricos por varios jugadores [Serebii, «Wonder Launcher» en los combates multijugador](https://www.serebii.net/blackwhite/battle.shtml). Las funciones de comunicación que cambia hoy HG/SS (`sendData`, `netId`…) **[sin confirmar]** en BW: no hay nombres en [DEC].
- Hay más formatos que en HG/SS: combates triples y rotatorios [Serebii, mismo enlace].

### `SPRITES` (icono del menú de equipo)

- Iconos de Pokémon en `a/0/0/7` en **B2W2** [PP-FS]. Para BW1 solo lo dicen fuentes comunitarias de baja confianza (comentarios de código en GitHub, que además no coinciden en la numeración interna) **[sin confirmar]**. En HG/SS están en `a/0/2/0` [SS].
- Una de esas fuentes dice que en Gen 5 hay iconos distintos para hembra en algunas especies. `MonLook` no lleva sexo **[sin confirmar]**.

### `EXP_SHARE` (experiencia para el resto del equipo)

- **La fórmula de la experiencia es distinta en Gen 5**: depende de la diferencia de nivel entre el rival y el que gana la experiencia, y el divisor pasa de 7 a 5. Según Bulbapedia, solo la Gen V usó esa fórmula escalada en su momento (luego volvió en la VII y la VIII). El reparto con el Repartir Experiencia (mitad para los que combaten, mitad para los que lo llevan) es el mismo de la Gen III a la V. [BP, Experience, solo vista en el resumen del buscador]
- El contrato `ExpShare.share(percent)` no dice qué fórmula se usa. El motor HG/SS calcula una parte fija (`benchExp(exp, percent)`) de lo que gana cada participante [SS `exp-share/code.ts`]. Si esa cuenta sirve con la fórmula escalada **[sin confirmar]**.

## 3. Las funciones nuevas del MVP

| Función | Qué tiene BW | Fuente |
| --- | --- | --- |
| **Intercambios** | Entre juegos de Gen 5 (C-Gear, Sala Unión, GTS). De Gen 4 a Gen 5 solo se pasa **en un sentido**: PKHeX tiene `PK4.ConvertToPK5` y no tiene `PK5 → PK4`. Al convertir quita las MO de Gen 4, los objetos que BW no tiene y la tabla de Arceus, recalcula PP, cambia la codificación del texto y separa la naturaleza del PID. | [PKX `PK4.cs`] |
| **Combate 1v1 entre jugadores** | Combates por conexión individuales, dobles, triples, rotatorios y múltiples, con el «Wonder Launcher» como opción. | [Serebii](https://www.serebii.net/blackwhite/battle.shtml), [DEC] `battle_net` |
| **Salvajes en pareja** | Combates dobles salvajes en la hierba oscura: [UPR] tiene un tipo de encuentro «Doubles Grass» y [PP-BP] cita «Double battle test» (`0x021A948C`). Con un compañero humano **[sin confirmar]**. | [UPR `Gen5Constants.java`], [PP-BP] |
| **Tope de nivel** | No hay tope en el juego. Lo único parecido es la obediencia de los Pokémon de otro entrenador según las medallas, **[sin confirmar]** cómo es en Gen 5. | — |
| **Dificultad** | BW1 no tiene modos. B2W2 sí (fácil y reto, con las «llaves» del Sistema de Llaves; PKHeX solo tiene `KeySystem5` para B2W2). | [PKX `KeySystem5.cs`] |
| **Pokémon que sigue** | BW no lo tiene: no sale en la lista de juegos con Pokémon que te siguen (sí HG/SS). | [BP, Walking Pokémon] |
| **Emotes** | No hay datos en las fuentes leídas. Si el juego tiene globos de emoción que se puedan usar sobre un personaje **[sin confirmar]**. | — |

## 4. ¿Sirve el método de ss-link en BW?

- **El código es Thumb compilado, como el de HG/SS.** En el combate (overlay 93), las 209 funciones de `battle_server.s` son Thumb (190 alineadas y 19 no) y ninguna ARM. [DEC] El compilador es Metrowerks (la decompilación usa `metroskrew`, un envoltorio de mwcc). Así que **buscar funciones por su huella y escribir código Thumb** (ADR 0037, 0038) es técnicamente lo mismo. Pero **las huellas de HG/SS no valen**: es otro código (con su propia biblioteca, `gfl_font.dat`), y habría que encontrar cada función de nuevo.
- **Las direcciones cambian entre Black y White y entre idiomas** (sección 1): solo funciona algo que no dependa de las direcciones, como la búsqueda por huella o los datos por versión (ADR 0008).
- **Memoria**: en modo DS todos los overlays menos el 95 (VRAM) están en los 4 MiB de la RAM principal que lee ss-link (`ndsSystem.memoryMap`: `main`, `0x02000000`, `0x400000`; el adaptador solo lee `SYSTEM_RAM`) [SS]. El código de la VRAM y lo que solo se carga en modo DSi (por encima de `0x02400000`) queda fuera.
- **Leer overlays de la ROM** (`openOverlay`, ADR 0044) ya entiende la marca de comprimido de la tabla [SS `overlays.ts`]. Que el formato de compresión de BW sea el mismo que el de HG/SS lo dice [DEC] (`blz.py`, «BLZ compressed by compstatic»). Que `openOverlay` lo abra sin cambios **[sin confirmar]**.
- **Sitio libre en la RAM** para el código propio (el que en HG/SS va delante del bloque de los combates en pareja): **[sin confirmar]**.

## 5. Lo que hoy da por hecha la Gen 4

Hechos del código de `packages/families/pokemon` [SS] frente a lo de arriba:

- **`PartyMon`** (`gen4/pk4.ts`), que usan los contratos `PARTY` y `BATTLE` y la interfaz:
  - `nature`: «en Gen 4, el PID módulo 25». En PK5 es un byte propio.
  - `ability`: «número de Gen 3-4». En Gen 5 llega hasta 164 y no lleva la marca de oculta (`0x42`).
  - `item`: «por su número en los juegos de la cuarta generación». La numeración es la misma, pero BW llega hasta 632.
- **`MAX_SPECIES = 493`** (`gen4/pk4.ts`): lo usan `parseWirePartyMon` y `isLook` (`sprites.ts`). Un Pokémon de Unova (494–649) que llega por la red se descarta entero.
- **`ITEM_MAX`** sale de `data/items-es.json` (objetos de HG/SS): `itemOf` quita de la red cualquier objeto > 536.
- **`abilityName`** (1–123), **`speciesName`** (1–493) y **`baseStats`** (`data/base-stats-gen4.json`) solo tienen datos de Gen 4. Si las stats base de las especies de Gen 1-4 cambian en Gen 5 **[sin confirmar]**.
- **`WirePokemon`** (intercambios): `format: 'pk4'`, y `fromWire` exige 236 bytes (`PK4_PARTY_SIZE`). Un PK5 mide 220. El campo `format` existe, pero solo se acepta `'pk4'`.
- **`gen4/text4.ts`**: tabla de caracteres de Gen 4 para el mote y los nombres. Gen 5 usa UTF-16 con algunos caracteres propios.
- **`gen4/party.ts`** (`readParty`, `findParties`): cabecera u32 `6` + u32 cantidad + 6 × 236 bytes. En BW los huecos miden 220, y la cantidad se lee como un byte en `+4` [PKX].
- **`pokemonFamily`** (`family.ts`) se aplica a **cualquier ROM de DS** (`appliesTo: rom.systemId === 'nds'`) y ofrece como respaldo de `PARTY` el `scanParty` de Gen 4. Con la forma de BW no encontraría el equipo.
- **`Actor` / `WirePosition`**: `mapId`, `x`, `y`. BW guarda una tercera coordenada (`PlayerPosition5`: X, Z, Y). `outdoors` («el mapa grande de exteriores, donde las coordenadas siguen») describe el mapa de HG/SS. Si BW tiene algo parecido **[sin confirmar]**.
- **`StoryRun.story`**: en HG/SS es `'hgss'`. El contrato ya lo trata como dato de cada juego.
- **`DuoChallenge.scene`**: «el fondo y, en el byte de arriba, el suelo», como lo codifica HG/SS.
- **`MonLook`** (`species`, `form`, `egg`): sin sexo. Ver la nota de iconos de hembra en `SPRITES`.
- Lo que **no** da por hecha la Gen 4: `NICKNAME_MAX = 12` y `TRAINER_NAME_MAX = 12` (BW: 10 y 7), `FORM_MAX = 31` (forma en 5 bits, igual en PK5), `TRAINER_NUMBER_MAX = 1023` (el entrenador más alto citado de BW es el 587), IVs, EVs y estadísticas (mismos topes), `trainerId` de 32 bits, y las naturalezas: mismo orden de 0 a 24 [PP-PK5, PKX].

## 6. Sin confirmar, en resumen

1. Qué hay en `+0` del equipo de BW, y dónde está (y si es fijo) el equipo en la RAM.
2. Posición en vivo en la RAM, y qué es la altura entre X, Z e Y.
3. Estructura del combate en la RAM (equivalente a `BATTLE` de HG/SS).
4. Funciones del campo y de la comunicación (huellas): nada de BW tiene nombre todavía en la decompilación.
5. Banderas de entrenador vencido y forma de los bolsillos de la mochila.
6. Iconos de BW1 en `a/0/0/7` y si hay iconos distintos para hembra.
7. Si la cuenta de `benchExp` sirve con la fórmula escalada de Gen 5.
8. Sitio libre en la RAM para el código propio; qué carga `MAINEX` en modo DS.
9. Código de unidad `02h` en la cabecera de BW.
10. Combate doble salvaje con dos humanos, emotes y obediencia en Gen 5.
