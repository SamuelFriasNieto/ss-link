# El equipo de los entrenadores en «Rival en combate», con ajustes de qué ver

Fecha: 2026-12-14 · Estado: propuesto

Es la fase 2 de `2026-12-12-pokemon-salvaje-en-combate-design.md` (ADR 0024).

## Objetivo

Al empezar un combate contra un entrenador, ver su equipo entero en el panel «Rival en combate». Lo que se enseña de los salvajes y de los entrenadores se elige por separado en Ajustes → Juego, dato a dato. Para quien no quiera spoilers, los Pokémon del entrenador que aún no han salido al campo pueden quedar tapados hasta que salgan.

## Decisiones

- **Qué se ve de un entrenador:** una lista compacta, como «Tu equipo» (icono, mote, nivel, objeto, PS), con la tarjeta completa al pasar el ratón.
- **Qué datos se ven es una pieza de la familia, reutilizable** por cualquier panel: la lista de datos, su validación y sus casillas no dependen del panel del rival.
- **Sin «Verlos»** en un grupo, el panel no enseña nada en ese tipo de combate.
- **Ajustes por grupo:** Salvajes y Entrenadores, cada uno con «Verlos» y una casilla por dato: Nivel, Objeto, PS, Naturaleza, Habilidad, Estadísticas (con la columna Base), IVs, EVs y Movimientos. Entrenadores tiene además «Ocultar los que aún no han salido». Hay botones Marcar todo y Desmarcar todo.
- **Ocultar especie:** un Pokémon del entrenador que no ha salido se pinta como «?» y «???». Se desvela al salir al campo y queda desvelado hasta el final del combate.
- **Alcance:** todos los combates de entrenador: individuales, dobles de un entrenador, dos entrenadores a la vez y combates en pareja (ADR 0038).
- **Movimientos:** son nuevos en la tarjeta. Salen también en «Tu equipo».
- **El ajuste es del panel, no de la app.** El panel lo guarda y exporta el componente de la pestaña, y la app solo lo coloca en Juego. La app no sabe nada de Pokémon y `FeatureUi` no cambia.
- **El motor da hechos y el panel decide qué enseñar.** El motor dice quién está en el campo. La lógica del panel recuerda lo desvelado y la interfaz aplica los ajustes al pintar. El panel es solo local (no viaja por la sala), así que filtrar al pintar basta.

## Fuera de alcance (para más adelante)

- Desvelar los movimientos del rival a medida que los usa, para retos entre jugadores. Entonces convendría filtrar en la lógica y no en la interfaz.
- Los PP máximos (dependen de los Más PP y de los datos de cada movimiento).
- Mandar los movimientos por la sala: los amigos no los ven.
- Mandar al panel solo lo que cambia, en vez de cada 6 fotogramas.

## 1. Contrato (familia `pokemon`, ADR nuevo)

### `BATTLE` por bandos

```ts
export interface BattleSide {
  /** El nombre del entrenador; null en un salvaje o si no se ha podido leer. */
  trainer: string | null;
  /** Su equipo entero, en el orden del juego. */
  mons: PartyMon[];
  /** Qué huecos de `mons` están ahora en el campo (uno, o dos en un doble de un solo entrenador). */
  active: number[];
}

export interface BattleReader {
  read(): { kind: 'wild' | 'trainer'; foes: BattleSide[]; source: 'engine' | 'scan' } | Unavailable;
}
```

- `foes` tiene un bando en los combates individuales y en los dobles de un entrenador, y dos cuando hay dos entrenadores o en los combates en pareja.
- `opponents` desaparece. Su único consumidor, `encounter-panel`, se adapta en el mismo cambio.
- El ADR 0024 sigue vigente: el nuevo cierra lo que dejó para la fase 2 (`kind`, bandos y quién está en el campo).

### `PartyMon.moves`

```ts
/** Los movimientos que sabe, en su orden (hasta 4, sin huecos vacíos), con los PP que le quedan. */
moves: { id: number; pp: number }[];
```

- Se leen del bloque B del PK4. El nombre sale de `moveName` (`data/moves-es.json`, ya existe).
- Solo local: `WirePartyMon` y `WireMonDetails` no cambian, ni tampoco el formato de red.
- Va en su propio ADR, en el PR 1. Quien construya un `PartyMon` a mano (tests, `testing`) debe dar `moves`.

## 2. Motor HG/SS (`battle.ts`)

### Lo que ya se sabe

- `duel.ts` ya usa, dentro de la estructura del combate, `+0x34` (los combatientes del campo) y `+0x68`…`+0x74` (los cuatro equipos).
- `program.ts` tiene los tipos de combate (`TYPE.trainer`, `doubles`, `multi`…) y la forma del `BattleSetup` con los entrenadores (`TRAINER_SIZE`, el nombre en `+0x14`).
- pret/pokeheartgold dice dónde guarda el combate en marcha su tipo, su contexto (con el hueco de equipo de cada combatiente que está en el campo) y la copia de los entrenadores.

### Lectura

- **Dónde está el combate:** igual que hoy, por `battlePointer` o buscando la estructura, y con tu equipo en el lado del jugador. Nunca vale un PK4 suelto.
- **Los bandos rivales** son los combatientes 1 y 3. Si los dos usan el mismo equipo (un doble de un solo entrenador), sale un bando con dos huecos en `active`. Si usan equipos distintos, salen dos bandos.
- **`kind`** sale del bit `TYPE.trainer` del tipo de combate. Desaparece la restricción de la fase 1 (`NOT_WILD`, «solo si el rival tiene un Pokémon»).
- **El nombre** sale de la copia del entrenador en el combate y se decodifica con `decodeText4`, como `duel.ts`.
- **Cordura:**
  - Un hueco en el campo fuera de rango deja `active` vacío (el Pokémon sigue tapado, no se desvela de más).
  - Un nombre ilegible queda en `null`.
  - Si falla uno de estos datos, los demás siguen valiendo.
  - Si el tipo de combate no se reconoce, no se da el combate: un entrenador nunca pasa por salvaje ni al revés.
- **Iguales en todas las versiones:** las posiciones dentro de la estructura son código del juego, constantes del motor. Si en SoulSilver ES resultan distintas, pasan a `versions/*.json`.

### Investigación con el juego real (antes del código del motor)

1. `tools/headless` dice también qué lee `BATTLE` en cada captura.
2. Con `tools/story-scenes` y `tools/duo-battle` se provocan combates: un entrenador individual, uno doble, dos entrenadores y una pareja. Se comparan volcados antes y después de que el rival cambie de Pokémon, en HeartGold EU y en SoulSilver ES.
3. Se confirma el `battlePointer` de SoulSilver ES (probablemente `0x021D1150`), pendiente desde la fase 1.

### Movimientos (familia, `gen4/pk4.ts`)

Los cuatro números de movimiento y sus PP, del bloque B. Se leen para tu equipo, para los rivales y para cualquier PK4.

## 3. Lógica del panel (`encounter-panel/src/logic`)

```ts
export type EncounterMsg =
  | { reason: string }
  | { kind: 'wild' | 'trainer'; foes: EncounterSide[] };

export interface EncounterSide {
  trainer: string | null;
  mons: PartyMon[];
  /** En el campo ahora mismo. */
  active: number[];
  /** Los que han salido alguna vez en este combate: su especie ya se puede enseñar. */
  seen: number[];
}
```

- Cada 6 fotogramas lee `BATTLE`, como ahora.
- **`seen` acumula los `active`** de cada bando. Un Pokémon que se retira o se debilita sigue desvelado.
- **La identidad del combate** son los PID de los equipos rivales. Lo desvelado se olvida cuando cambia esa identidad o cuando `BATTLE` dice que no hay combate. Una lectura suelta que no cuadra no borra nada.
- Funciona igual con el panel oculto en Disposición o con la columna escondida: la lógica no depende de la ventana.
- En un salvaje, su único Pokémon está siempre en `seen`.
- **Iconos:** el panel sirve los de la ROM por su canal, como «Tu equipo» y Amigos. Usa `SPRITES` si está, sin ponerla en `requires`; sin ella la lista sale sin iconos.

## 4. Interfaz y ajustes

### Qué datos se ven de un Pokémon (familia `pokemon`, reutilizable)

La elección de qué datos ver no es del panel del rival. Es una pieza de la familia que cualquier panel puede usar, el de hoy o uno futuro (por ejemplo, qué ver de los amigos), sin conocer al resto:

- **`src/mon-fields.ts`** (sin React, solo datos):
  - `MON_FIELDS`: la lista de datos que se pueden ocultar, cada uno con su id y su nombre en español (`level` «Nivel», `item` «Objeto», `hp` «PS», `nature` «Naturaleza», `ability` «Habilidad», `stats` «Estadísticas», `ivs` «IVs», `evs` «EVs», `moves` «Movimientos»);
  - `type MonField`, la unión de esos ids;
  - `parseHiddenFields(v: unknown): MonField[] | null`, que valida lo guardado, descarta los ids que no existan y devuelve null si no es una lista.
- **Se guarda lo oculto, no lo visible** (`hidden: MonField[]`), como `hiddenPanels` en la app. Un dato nuevo que se añada más adelante sale visible para todos sin tocar nada, y un id viejo que desaparezca se descarta.
- **`src/ui/MonFieldsPicker.tsx`:** las casillas de `MON_FIELDS` con `hidden`, `onChange` y `disabled`. No guarda nada ni sabe dónde está; quien lo usa decide dónde se guarda. Lo usa la pestaña Juego dos veces, y lo podrá usar cualquier otro ajuste.
- **`MonSummary` y `PartyList`** reciben `hidden?: readonly MonField[]` (sin ella, todo, como hoy). Los componentes de pintar no saben de ajustes ni de `localStorage`: solo reciben qué ocultar.

### Ajustes del panel (`encounter-panel/src/ui/settings.ts`)

```ts
interface EncounterSettings {
  wild:    { show: boolean; hidden: MonField[] };
  trainer: { show: boolean; hideUnseen: boolean; hidden: MonField[] };
}
```

- Se guardan en `localStorage` con su propia clave (`sslink.encounter`). Si un campo está corrupto, solo ese vuelve al valor de fábrica, como en `apps/desktop/src/renderer/settings.ts`; las listas se validan con `parseHiddenFields`.
- `useEncounterSettings` los comparte entre el panel y la pestaña, en la misma ventana: un cambio se ve en el acto, con Ajustes abierta.
- **De fábrica:**
  - Salvajes, se ven y todo marcado, como hoy: nadie nota el cambio al actualizar.
  - Entrenadores, no se ven, y «Ocultar los que aún no han salido» viene marcada.

### Pestaña Juego (`EncounterSettingsTab`, exportado por `./ui`)

```
Rival en combate                       [Marcar todo] [Desmarcar todo]

Salvajes
  [x] Verlos
      [x] Nivel  [x] Objeto  [x] PS  [x] Naturaleza  [x] Habilidad
      [x] Estadísticas  [x] IVs  [x] EVs  [x] Movimientos

Entrenadores
  [ ] Verlos
      [x] Ocultar los que aún no han salido
      [x] Nivel  [x] Objeto  [x] PS  … (las mismas)
```

- Con «Verlos» desmarcado, las casillas de debajo se ven desactivadas.
- Marcar todo y Desmarcar todo cambian «Verlos» y las casillas de datos de los dos grupos. **No tocan «Ocultar los que aún no han salido»**, porque marcarlo ocultaría cosas.
- La app (`App.tsx`) pone `EncounterSettingsTab` como contenido de la pestaña Juego.

### El panel en combate

- **Salvaje:** como hoy, con la tarjeta abierta, pero con solo los datos marcados. Si no hay Estadísticas, IVs ni EVs, no sale la tabla.
- **Entrenador:**
  - Un bloque por bando, con el nombre del entrenador como título («Entrenador» si es `null`).
  - Debajo, `PartyList`, con marcados los que están en el campo y la tarjeta al pasar el ratón, con solo los datos marcados.
- **No desvelado** (con «Ocultar» marcada):
  - «?» en lugar del icono y «???» como nombre.
  - Solo el nivel y los PS, si están marcados.
  - Sin tarjeta ni movimientos, porque delatarían la especie.
- **Con «Verlos» desmarcado,** el panel no enseña nada en ese tipo de combate.

### Componentes de la familia (`family-pokemon/ui`)

- `MonSummary`:
  - `hidden?: readonly MonField[]` (sin ella, todo, como hoy);
  - sección Movimientos, con el nombre y los PP de cada uno.
- `PartyList`, con props opcionales:
  - `hidden?: readonly MonField[]`;
  - `active?: number[]` (marca los que están en el campo);
  - `unseen?: number[]` (los pinta como «?», sin tarjeta).
- «Tu equipo» y Amigos no pasan nada nuevo.
- Los movimientos salen en la tarjeta propia. En la de un amigo no, porque no viajan por la sala.
- `MonFieldsPicker`, nuevo (ver «Qué datos se ven de un Pokémon»).

## 5. Pruebas (TDD)

- **Familia:**
  - los movimientos del PK4 (incluidos los huecos vacíos);
  - `MON_FIELDS` y `parseHiddenFields` (lista válida, ids desconocidos descartados, basura);
  - `MonFieldsPicker` marca y desmarca, y respeta `disabled`;
  - `MonSummary` con y sin `hidden`, y su sección Movimientos;
  - `PartyList` con `hidden`, `active` y `unseen`, sin tarjeta en los no desvelados.
  - «Tu equipo» sigue igual.
- **Motor, con memoria sintética:**
  - un salvaje;
  - un entrenador individual, antes y después de cambiar de Pokémon;
  - uno doble con un solo bando y dos huecos en `active`;
  - dos entrenadores con dos bandos;
  - una pareja;
  - punteros basura, un hueco fuera de rango, un nombre ilegible y un tipo de combate desconocido;
  - la copia vieja del salvaje, que se ignora.
- **Juego real:** una prueba nueva en `tools/` que provoca los combates de arriba y comprueba bandos, `active` y nombres, en HeartGold EU y en SoulSilver ES.
- **Lógica del panel:**
  - `seen` se acumula;
  - se reinicia con otro combate y con «no hay combate»;
  - no se borra con una lectura que no cuadra;
  - dos bandos;
  - un salvaje siempre desvelado.
- **Interfaz:**
  - ajustes de fábrica y corruptos;
  - «Verlos» desactiva las casillas de debajo;
  - Marcar y Desmarcar todo, sin tocar «Ocultar»;
  - cada dato se oculta;
  - «?» sin tarjeta, y se desvela al salir;
  - con «Verlos» apagado no sale nada.

## 6. Orden de trabajo

Son tres PRs. Cada uno se puede unir por separado y deja la app funcionando.

1. **`feat/movimientos-en-la-tarjeta`:** este documento, `PartyMon.moves`, la sección Movimientos, `mon-fields.ts`, `MonFieldsPicker` y `hidden` en `MonSummary` y `PartyList`, y los nombres del juego sacados de la ROM (sección 7). Lleva dos ADR y revisión completa (cambia los datos de `PARTY` y añade la capacidad `GAME_TEXT`). **Se ve:** los movimientos en «Tu equipo» y en el salvaje, con los nombres de tu juego.
2. **`feat/combate-por-bandos`:** la investigación, `tools/headless` con `BATTLE`, el contrato nuevo de `BATTLE` con su ADR, el motor, la lógica con `seen` y la prueba con el juego real. El panel se adapta pero sigue enseñando solo salvajes: **no cambia nada visible**. Necesita las ROMs de HeartGold EU y SoulSilver ES.
3. **`feat/rival-entrenadores`:** los ajustes, la pestaña Juego y el panel con entrenadores, «?» y huecos en el campo. Con capturas en el PR.

## 7. Los nombres del juego, sacados de la ROM de cada jugador (PR 1, ADR 0042)

Al probar los movimientos se vio que la tarjeta decía «Fotosíntesis» donde SoulSilver dice «Síntesis». Las listas de nombres de la app (`moves-es.json`, `abilities-es.json`, `items-es.json`) son las de los juegos actuales. Comparadas con el texto de SoulSilver español, difieren 70 movimientos, 14 habilidades y 130 objetos (más 22 huecos sin uso que la app no nombra): hay nombres distintos (Meteoros/Rapidez, Forcejeo/Combate…) y abreviaturas del juego, que solo deja 12 letras («Picotazo Ven», «Máx. Poción»). Las especies coinciden.

**Decisión:** la tarjeta y la lista enseñan los nombres tal como los escribe la ROM de quien mira, con sus abreviaturas y en su idioma. Es lo mismo que ya se hace con los iconos (ADR 0035).

### Familia `pokemon`

- **Capacidad nueva `GAME_TEXT`** (`pokemon.game-text`), que ofrece cada motor:

  ```ts
  export type NameKind = 'move' | 'ability' | 'item';
  export interface GameText {
    /** Los nombres del juego, por número, tal como los escribe la ROM. Null si no se pueden leer. */
    names(kind: NameKind): Promise<readonly string[] | null>;
  }
  ```

- **`gen4/msg.ts`: el formato de los textos de la 4.ª generación.**
  - Un archivo de mensajes tiene esta cabecera: `u16` número de textos y `u16` semilla.
  - Después, una tabla de `u32` posición y `u32` longitud por texto, cifrada con `k = (semilla · 0x2FD · (i+1)) & 0xFFFF`, que se aplica como `k | k << 16`.
  - Cada carácter `u16` se descifra con una clave que empieza en `(0x91BD3 · (i+1)) & 0xFFFF` y suma `0x493D` en cada carácter.
  - Después se decodifica con `decodeText4`.
  - `decodeMessages(bytes)` devuelve los textos, o null si el archivo no cuadra (posiciones fuera, tamaño corto). Es de Pokémon, no de la DS: por eso va en la familia, y el NARC lo sigue leyendo `system-nds`.
- **Los nombres llegan a la interfaz por el canal de cada funcionalidad, como los iconos** (`sprites.ts`):
  - la interfaz pide `{ t: 'names' }` una vez;
  - la lógica contesta `{ t: 'names', moves, abilities, items }`, con cada lista o null, usando `serveNames`.
- **`useGameNames(channel)` (en `ui/`)** devuelve `GameNames`, con `move(id)`, `ability(id)` e `item(id)`.
  - Usa los de la ROM en cuanto llegan.
  - Hasta entonces, o si un nombre falta (otro juego, un movimiento más moderno que la ROM), usa las listas de la app como respaldo (`moveName`, `abilityName`, `itemName`, que no cambian). Si tampoco está ahí, `#número`.
- **`MonSummary`** recibe `names?: GameNames`; sin ella, las listas de la app.
- **`PartyList`** llama a `useGameNames(channel)`, la usa para el objeto y se la pasa a la tarjeta.
- El tipo del canal (`SpriteChannel`) acepta también la petición de nombres.

### Motor HG/SS

- Ofrece `GAME_TEXT` leyendo el paquete `a/0/2/7` por el puerto `ROM`, como `SPRITES`. Sin el puerto, no la ofrece.
- Archivos: **750 movimientos, 720 habilidades, 222 objetos**. Comprobado en HeartGold EU (inglés) y SoulSilver ES: son los mismos.
- Son constantes del motor. Si una versión los tuviera en otro sitio, pasarían a `versions/*.json`.
- Cada lista se lee una vez y se recuerda; un fallo no se recuerda.
- El texto 0 de cada archivo es el «ninguno» del juego («-», «Ninguno»), no un nombre.

### Funcionalidades

- **«Tu equipo», Amigos y «Rival en combate»** contestan la petición de nombres en su lógica.
- **La lógica manda los nombres también al activarse**, y la ventana los guarda en un almacén único compartido por los paneles.
- **«Rival en combate»** pasa los nombres a su `MonSummary` con `useGameNames`.
- **Los equipos de los amigos** se ven con los nombres de **tu** ROM: por la sala solo viajan números, que son los mismos en todas las versiones de un mismo juego.

### Otros juegos en el futuro

- Cada motor da los nombres de su propia ROM: un juego con los nombres modernos los enseña modernos.
- Otra generación trae su propio lector de textos junto a su motor.
- En la misma generación solo cambian los números de archivo, que son dato de la versión.
- Los números de movimiento son los mismos en todas las generaciones. Los de objeto cambian, y eso habrá que diseñarlo si alguna vez se juntan generaciones en una sala (hoy no pueden, ADR 0013).

### Pruebas

- **`decodeMessages`:** con un archivo de mentira que el test cifra con el algoritmo inverso, porque en el repositorio no entra nada de la ROM. Casos: tamaños, posiciones fuera, archivo corto.
- **El motor:** con una ROM de mentira (como `sprites.test.ts`), con y sin el puerto `ROM`.
- **`serveNames`, `useGameNames`, `MonSummary` y `PartyList`:** con y sin nombres, y con el respaldo.
- **Las tres funcionalidades:** contestan la petición.
- **Con la ROM real:** `tools/names` (`pnpm --filter @ss-link/tools names -- <rom>`) enseña cuántos nombres lee de cada lista y en qué se diferencian de las de la app.
