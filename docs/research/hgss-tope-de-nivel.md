# Tope de nivel en HeartGold y SoulSilver: dónde se decide la experiencia de combate

Investigación del issue #60 (mapa #45), que sigue a la resolución de #51. Solo hechos con su fuente. Lo deducido va marcado como *Deducido*. No propone diseño.

**Fuentes:**

- **[pret]** El desensamblado [pret/pokeheartgold](https://github.com/pret/pokeheartgold), commit `cc6319b` (14-12-2026). Se cita por archivo y línea. Por ejemplo, `battle_command.c:6048` es [src/battle/battle_command.c#L6048](https://github.com/pret/pokeheartgold/blob/cc6319b4efcdd98a80d9e13f38849f9e1150dacb/src/battle/battle_command.c#L6048).
- **[ROM-ES]** SoulSilver España (SHA-1 `beaae88b…`). **[ROM-EU]** SoulSilver Europa, en inglés (SHA-1 `27a25c23…`). Su trozo de código 12 (el del combate) se ha leído con `openOverlay` de `system-nds`, y sus entrenadores con `loadTeams` del motor. Solo se han leído las ROMs: no se ha ejecutado el juego.
- **[LC]** `linkcable.app/assets/play-DrMNIv27.js`, descargado el 16-12-2026.
- **[repo]** ss-link en `origin/main` (`3ee8071`). Las rutas son relativas a `packages/engines/pokemon-hgss/src/`.

## Resumen

- **La comparación existe y está en un solo sitio:** `Task_GetExp`, en el trozo 12, comprueba `GetMonData(mon, MON_DATA_LEVEL) != 100` antes de dar experiencia **y** EVs. En la máquina es `cmp r0, #100` seguido de `bne`. Su huella aparece **exactamente una vez** en el trozo 12 de las dos ROMs, a 16 bytes del punto `total` del ADR 0044. Coincide con la dirección que usa LinkCable para cada una.
- **Cambiar solo el 100 no basta:** con `bne`, un Pokémon **por encima** del número sigue ganando. LinkCable cambia también el salto, de `bne` a `bcc` («menor que»).
- **Los combates corrientes y el reparto de experiencia del ADR 0044 pasan por esa comparación.** Los combates en pareja no: en ellos el juego no da experiencia, y la calcula `duo-battle/gains.ts`, que tiene su propio freno en el nivel 100.
- **En la Gen 4, un Pokémon de nivel 100 no gana EVs en combate:** el juego solo los da desde dentro de esa misma comparación. Así que «como si estuviera en el nivel máximo» también frena los EVs.
- **Medallas:** el motor ya las lee (`story/story.ts`, `+0x74` del bloque de la partida: Johto en el byte 26 del perfil y Kanto en el 31), pero solo dentro de la historia. Ninguna capacidad da el número.
- **La tabla de LinkCable coincide entera** con los datos de pret y con las dos ROMs: no hay ninguna diferencia en los 17 valores.

## 1. La comparación de nivel máximo

### En el código del juego

`Task_GetExp` es la tarea que da la experiencia tras debilitar a un rival. Para cada Pokémon que cobra, lo primero que hace es esto [pret `battle_command.c:6048`]:

```c
if (GetMonData(mon, MON_DATA_HP, NULL) && GetMonData(mon, MON_DATA_LEVEL, NULL) != 100) {
    // suma gainedExp y partyGainedExp, los multiplicadores, y lo guarda (6049-6083)
    BattleScript_CalcEffortValues(...);   // 6085: los EVs
}
```

- Es la única tarea que da experiencia en combate. Solo la arranca `StartGetExpTask` (`battle_command.c:1287-1296`), que solo usa el guion `subscript_0276_GrantExp.s`: `CalcExpGain`, `StartGetExpTask`, `WaitGetExpTask` [pret; búsqueda de `StartGetExpTask` en el repositorio].
- La comparación usa el nivel **del momento**, una vez por cada Pokémon y cada rival debilitado. Dentro de una misma entrega, el juego sube niveles en bucle: de `STATE_GET_EXP_CHECK_LEVEL_UP` (`:6133`) vuelve a `STATE_GET_EXP_GAUGE` (`:6293`) mientras `Pokemon_TryLevelUp` diga que sí.
- `Pokemon_TryLevelUp` está en el código fijo (`src/pokemon.c:2762`). Recorta la experiencia a la del nivel 100 y no sube del 100 (`:2767-2774`). Ese tope del 100 vive allí, fuera del combate. *Deducido:* lo usan también los usos fuera de combate (Caramelo Raro…), que #51 deja fuera.
- *Deducido del código:* la comparación no impide que una sola entrega pase de largo. Un Pokémon a un nivel del número comparado puede subir varios niveles con la experiencia de un rival. Con el 100 no se nota, porque `Pokemon_TryLevelUp` recorta en 100.

### En la ROM

Las instrucciones, en el trozo 12 [ROM-ES, ROM-EU]:

| | ROM-ES | ROM-EU |
|---|---|---|
| Dónde carga el juego el trozo 12 | `0x02237900` | `0x022378C0` |
| `cmp r0, #100` (`2864`) | `0x02245A6C` | `0x02245A2C` |
| `bne` +0 (`d100`), y a continuación `b` al final del bloque (`e085`) | `0x02245A6E` | `0x02245A2E` |

El contexto, igual en las dos salvo los saltos a funciones (`bl`):

```
2800        cmp r0, #0              ; ¿PS?
d006        beq → b del final
1c30        movs r0, r6             ; el Pokémon
21a1        movs r1, #161           ; MON_DATA_LEVEL (constants/pokemon.h:324)
2200        movs r2, #0
f628 fd6a   bl GetMonData           ; cambia de una versión a otra
2864        cmp r0, #100            ; ← la comparación
d100        bne +0                  ; si es distinto de 100, entra en el bloque
e085        b → fin del bloque      ; si es 100, no gana nada
```

**Huellas comprobadas en las dos ROMs** (cada una aparece exactamente una vez en el trozo 12):

- `2864 d100`, la comparación sola.
- `2800 d006 1c30 21a1 2200 .... .... 2864 d100 e085`, con el contexto.
- La huella `total` del ADR 0044 (`exp-share/code.ts:32`) empieza 16 bytes después de la comparación, en las dos ROMs (`0x02245A7C` y `0x02245A3C`).

En el trozo 12 hay otras 24 comparaciones con 100, todas con otro contexto [ROM-ES, ROM-EU].

**Sí se puede encontrar por huella, sin datos de la versión, como en el ADR 0044:** el trozo es el mismo que ya lee `exp-share` (`index.ts:25`, `BATTLE_OVERLAY = 12`) con `findSites` y `CodeFinder.only`. *Sin comprobar:* HeartGold y los demás idiomas, porque no había ROMs a mano.

**El trozo 12 se carga con cada combate** (ADR 0044; `exp-share/exp-share.ts`). Lo que se cambie en él tiene las mismas condiciones que el reparto de experiencia: `Memory.write` si está recién cargado, y `writeCode` (ADR 0037) si ya estaba en marcha.

### Cómo lo hace LinkCable

- Por versión, `GetExpTask_maxLevel` vale `35936812`, es decir `0x02245A2C`, en su tabla base de HG/SS. A la ROM española (`beaae88b…`) le suma 64 en su tabla de desplazamientos por SHA-1 (`Y8`): `0x02245A6C`. **Las dos coinciden con lo encontrado por huella** [LC].
- Los bytes: el juego tiene `[100, 40, 0, 209]` (`64 28 00 d1` = `cmp r0, #100; bne`) y LinkCable escribe `[tope, 40, 0, 211]` (`cmp r0, #tope; bcc`). Es decir, **cambia el número y también el salto:** con `bcc` (sin signo, «menor que») solo entran los que están por debajo del tope [LC: `w1e.usual` y `hR`].
- Lo reescribe en cada fotograma: en `frame`, si ahí están los bytes del juego o los suyos con otro tope [LC].
- *Deducido:* con solo el número cambiado (`bne`), un Pokémon por encima del tope seguiría ganando experiencia, en contra de lo decidido en #51 («un Pokémon por encima del tope solo deja de ganar experiencia»).

## 2. Los caminos de la experiencia de combate

### Quién cuenta en el reparto

`BtlCmd_CalcExpGain` calcula cuánto toca a cada uno (`battle_command.c:1222-1271`). Cuenta a todos los que lucharon y tienen PS, y a los que llevan Repartir Experiencia, **sin mirar el nivel**. Un Pokémon de nivel 100 que luchó se queda su parte aunque luego no la reciba. *Deducido:* uno «en el tope» haría lo mismo si se frena en la misma comparación. `gains.ts:107-114` lo copia: solo quita a los debilitados.

### Los caminos

| Camino | Quién da la experiencia | ¿Pasa por la comparación de `Task_GetExp`? | Su freno hoy |
|---|---|---|---|
| **Combates corrientes:** salvajes, entrenadores, dobles, con compañero (`BATTLE_TYPE_AI`/`TAG`), errantes, Concurso de Bichos | El juego: `CalcExpGain` y `Task_GetExp` | **Sí** | `!= 100` en `Task_GetExp` |
| **Reparto de experiencia en un combate corriente** (ADR 0044) | El juego, con los tres saltos de `exp-share/code.ts` | **Sí** (ver abajo) | El mismo |
| **Combate en pareja** (ADR 0038), los tres que luchan | Nuestro código: `duo-battle/gains.ts` calcula y `program.ts` (`settle`) lo escribe | **No** | `gains.ts:120`: `fighter.level >= MAX_LEVEL` (100) |
| **Reparto de experiencia en pareja** (ADR 0044) | Lo mismo: `gains.ts`, con los de fuera en `rest` | **No** | La misma línea `gains.ts:120` |
| **Combate entre jugadores con EXP** | No existe en ss-link: no hay código | — | — |
| Safari, Frontera Batalla, combates por conexión (y `PAL_PARK`) | Nadie: `CalcExpGain` salta (`:1231`; `BATTLE_TYPE_NO_EXP`, `constants/battle.h:164`) | — | No dan experiencia |

**El reparto del ADR 0044 pasa por la comparación:**

- `scan` (en el bucle que elige a quién le toca, `battle_command.c:6009-6017`) solo añade los huecos del banquillo a la lista.
- Después, cada uno pasa por `HP && level != 100` (`:6048`). `total` y `count` cambian cuánto toca, no quién.
- El propio código lo da por hecho: «De los debilitados y los de nivel 100 se encarga el juego» (`exp-share/exp-share.ts:110`). La comparación queda 16 bytes antes de `total`, dentro de la misma rama.

**Los combates en pareja no pasan por ella:**

- Su tipo de combate (`DUO_TYPE`, `duo-battle/program.ts:91`) lleva `link` y `frontier`. Con ellos `CalcExpGain` salta, y el guion no llega a `StartGetExpTask` (`subscript_0276_GrantExp.s`).
- `Gains` reparte con las reglas del juego (`gains.ts:106-128`) y frena en `fighter.level >= MAX_LEVEL`, que deja fuera **la experiencia y los EVs** a la vez (`continue` antes de `train`).
- `program.ts` (`settle`, `:316`) suma la experiencia al acabar el combate y llama a `tryLevelUp` en bucle (`:397-399`).
- *Deducido, diferencias con el juego:*
  - `fighter.level` es el nivel **al empezar el combate** (`duel.ts:502-511`), y todo se suma de una vez al final. En un combate corriente, en cambio, la comparación mira el nivel del momento, en cada rival.
  - Con un tope que no sea 100, un Pokémon que llegue al tope a mitad de un combate en pareja seguiría sumando hasta el final. En uno corriente dejaría de cobrar desde el siguiente rival.

**Los combates entre jugadores con EXP:**

- Un combate por conexión del juego no da experiencia (`BATTLE_TYPE_NO_EXP` incluye `LINK`).
- LinkCable la calcula en la app tras el combate, y da 0 de experiencia y de EVs a los que tienen nivel ≥ tope (`docs/research/linkcable-opciones.md` §2, rama `research/linkcable-opciones`).
- *Deducido:* si llegan a ss-link, la experiencia la daría código nuestro, como en los combates en pareja, y necesitaría su propio freno.

## 3. Los EVs de un Pokémon de nivel 100 en la Gen 4

- **No gana EVs en combate.** `BattleScript_CalcEffortValues` (`battle_command.c:6486`) no mira el nivel. Pero solo se la llama desde un sitio (`:6085`), dentro de la rama `HP && level != 100` de `Task_GetExp` [pret; único uso en el archivo, y es `static`].
- Quien lo decide es la misma comparación de la §1. *Deducido:* frenarla con el tope frena a la vez la experiencia y los EVs del combate, que es «como si estuviera en el nivel máximo» en la Gen 4.
- `gains.ts:120` hace lo mismo en los combates en pareja: sin experiencia, sin EVs.
- *Observación, fuera de la pregunta:* el juego dobla los EVs con Pokérus (`:6549-6552`) y `gains.ts` (`train`, `:130-137`) no lo mira.

## 4. Las medallas y la tabla de niveles

### Dónde están

- En el perfil del jugador (`PlayerProfile`, `include/player_data.h:12-25`). Tras el nombre (16 bytes), el ID, el dinero, el sexo y el idioma, `johtoBadges` va en el byte 26 y `kantoBadges` en el 31. Un bit por medalla.
- El juego las cuenta con `PlayerProfile_CountBadges` (`src/player_data.c:144`), y `PlayerProfile_TestBadgeFlag` usa 0–7 para Johto y 8–15 para Kanto (`:114-130`).
- **El motor:** `story/story.ts:19` (`PROFILE`: `johtoBadges: 26`, `kantoBadges: 31`) en el perfil, en `+0x74` del bloque de la partida (`PROFILE_AT`, `:18`). `badges()` (`:113`) da los 16 bits juntos.
  - Solo lo usa `holds` (`:177`), dentro de la clase privada `Save` de la historia.
  - Ninguna capacidad ni ningún otro módulo da el número de medallas.
- LinkCable suma los bits de los dos bytes (`linkcable-opciones.md` §2).

### La tabla de LinkCable contra pret y las ROMs

El nivel es el del Pokémon más fuerte del primer combate de cada uno. Las fuentes son `files/poketool/trainer/trainers.json` [pret], con los números de `include/constants/trainers.h`, y los archivos `a/0/5/5` y `a/0/5/6` de [ROM-ES] y [ROM-EU]. Pret y las dos ROMs dan los mismos 18 valores.

| Medallas | LinkCable | El siguiente, según el orden del juego | Su Pokémon más fuerte (pret = ROM-ES = ROM-EU) |
|---|---|---|---|
| 0 | 13 | Pegaso (Falkner, n.º 20) | Pidgeotto 13 |
| 1 | 17 | Antón (Bugsy, 21) | Scyther 17 |
| 2 | 19 | Blanca (Whitney, 30) | Miltank 19 |
| 3 | 25 | Morti (Morty, 31) | Gengar 25 |
| 4 | 31 | Aníbal (Chuck, 34) | Poliwrath 31 |
| 5 | 35 | Yasmina (Jasmine, 33) | Steelix 35 |
| 6 | 34 | Fredo (Pryce, 32) | Piloswine 34 |
| 7 | 41 | Débora (Clair, 35) | Kingdra 41 |
| 8 | 50 | Lance (Campeón, 244) | Dragonite 50 |
| 9–15 | 53, 54, 54, 55, 56, 59, 60 | Kanto (ver abajo) | — |
| 16 | 88 | Rojo (260) | Pikachu 88 |

Los ocho líderes de Kanto en pret y en las dos ROMs:

| Líder | Más fuerte |
|---|---|
| Sachiko (Janine, 257) | Venomoth 50 |
| Teniente Surge (255) | Electabuzz 53 |
| Brock (253) | Onix 54 |
| Misty (254) | Starmie 54 |
| Sabrina (258) | Alakazam 55 |
| Erika (256) | Victreebel y Bellossom 56 |
| Blaine (259) | Rapidash 59 |
| Azul (Blue, 261) | Pidgeot 60 |

**No hay ninguna diferencia.** Lo que hay que saber de la tabla:

- **Johto (0–7)** sigue el orden habitual: Aníbal, Yasmina y Fredo. Fredo (34) está por debajo de Yasmina (35), y el máximo acumulado de #51 lo deja en 35.
- **Lance (8 medallas):** el Alto Mando, que va antes, está por debajo: Mento 42, Koga 44, Bruno 46 y Karen 47 [pret, números 245–247 y 418].
- **Kanto (8–15):** *deducido de los valores.* Es la lista de los ocho máximos de Kanto **ordenada de menor a mayor**, no un líder concreto:
  - El 50 de Sachiko coincide con el de Lance (índice 8).
  - Los otros siete van de 9 a 15 medallas: 53, 54, 54, 55, 56, 59, 60.
  - Así, con *n* medallas de Kanto el tope es el (*n*+1)-ésimo más bajo de Kanto, se haya vencido a quien se haya vencido. Encaja con «contar medallas aguanta que se cambie el orden de los líderes» (#51).
- **Las revanchas no cuentan:** los equipos de revancha de los líderes y de Lance son otros entrenadores (`_2`, `_3`, números 701 y siguientes) y no están en la tabla.

## Sin comprobar

- **HeartGold y los demás idiomas:** ni la huella de la comparación ni la tabla de entrenadores. Solo se han leído SoulSilver España y SoulSilver Europa (inglés).
- **Nada se ha probado en marcha:** no se ha cambiado la comparación con el juego en marcha. Lo de `bne` y `bcc` sale del código y de lo que escribe LinkCable, no de una prueba.
