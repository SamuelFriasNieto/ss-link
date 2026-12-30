# 0024. Capacidad BATTLE: el combate por bandos, y la habilidad en PartyMon

- Fecha: 2026-12-12 (por bandos: 2026-12-20, #115; tu bando: 2026-12-20, #127)

## Contexto

Se quiere ver la tarjeta del Pokémon salvaje durante el combate y, después, el equipo de los entrenadores (#114). Se ha investigado en HeartGold europeo:
- La estructura del combate guarda a los contendientes en un bloque propio, distinto del equipo.
- Al huir queda en memoria una copia vieja del salvaje, que un buscador genérico de PK4 confundiría con un rival actual.
- El byte `0x15` del PK4 es la habilidad, que la tarjeta aún no mostraba.

En Gen 4 el combate trabaja además con **su propia copia de tu equipo** y solo la vuelca a la partida al acabar: durante el combate, `PARTY` enseña los PS, el nivel y el orden de antes de empezar (#127).

Para los entrenadores hace falta saber además quién está en el campo. Los Pokémon iguales de un entrenador **comparten PID** (los tres Bellsprout de un sabio tienen el mismo), así que no se puede saber por él: hay que leer el hueco del equipo que el juego tiene en el campo para cada combatiente.

## Decisión

- **Capacidad `BATTLE`** (`pokemon.battle`) en `capabilities.ts` de la familia Pokémon. `read()` devuelve `{ kind: 'wild' | 'trainer'; foes: BattleSide[]; player?: BattleSide; source: 'engine' | 'scan' }` o no disponible con motivo.
- **Cada `BattleSide`** es un bando (rival en `foes`, el tuyo en `player`):
  - `trainer`: su nombre, o null en un salvaje o si no se lee;
  - `mons`: su equipo entero;
  - `active`: qué huecos de ese equipo están ahora en el campo, vacío si no se sabe. En un combate triple o rotatorio (Blanco y Negro) son tres; en el rotatorio, donde están los tres a la vista y lucha uno, el primero es el que lucha. En una horda de X e Y hay un bando salvaje con hasta cinco huecos activos. Se conservan los índices del equipo al caer un salvaje.
- **Cuántos bandos:** uno en los combates individuales y en los dobles de un entrenador (con dos huecos en `active`). Dos cuando hay dos entrenadores o unos salvajes en pareja (ADR 0050).
- **Tu bando (`player`, opcional, #127):** el equipo con el que lucha el combate, en su orden, con tus huecos en el campo (no los de un compañero que luche a tu lado, que tiene su propio equipo). Es opcional para que un motor que no sepa leerlo no tenga que cambiar. Quien enseña tu equipo durante un combate lo toma de aquí y, al acabar, vuelve a `PARTY`, que ya tiene lo que ha volcado el juego. El equipo de combate **no viaja por la sala**: los amigos siguen viendo el de `PARTY`, y el formato de red no cambia.
- **Sin respaldo de familia** (ADR 0009): dónde está el combate depende de cada juego, así que solo lo ofrece cada motor. El motor da hechos. Qué se enseña, y qué se ha desvelado ya, lo decide cada funcionalidad.
- **En HG/SS, Platino y Diamante** (`BattleSystem` de pret):
  - el tipo de combate está en `+0x2C` (`kind` sale del bit `TRAINER`);
  - los equipos, en `+0x68`;
  - los entrenadores, en `+0xAC`, con el nombre en `+0x14`;
  - en el contexto (`+0x30`), el hueco de cada combatiente está desde `+0x219C`. Se comprueba con un entrenador que no saque en orden: `+0x21AB`, el que se tomó primero, acertaba con el primero y el segundo y luego se quedaba quieto (#128). `tools/battle --buscar` lo encuentra en otro juego.
  - en un combate en pareja, el juego del invitado no lleva al día ese contexto: se queda en los primeros (#315). Ahí el hueco es el que enseña la barra de PS de cada combatiente: cuatro punteros desde `+0x34`, y en cada uno, `+0x4E`. Está al día en los dos juegos, pero el anfitrión y quien lucha a solas siguen con el contexto, que además dice cuándo no queda nadie.

  Sin `MULTI`, los dos combatientes rivales usan el mismo equipo, y tus dos combatientes (0 y 2), el tuyo; con `MULTI`, el 2 es tu compañero. Lo que no cuadra (un hueco fuera del equipo, un nombre ilegible) se deja sin saber, sin tirar el combate.
- **En Blanco y Negro**, `battlePointer` señala el módulo del combate, con dos copias de cada combatiente: la de quien lo decide, que va por delante, y la de quien lo enseña. Se lee la segunda, que es lo que se ve. Cada bando guarda sus Pokémon en el orden del campo, y cada uno su puesto en el equipo: de ahí salen `mons`, en el orden del equipo, y `active`. El módulo guarda un puntero a sí mismo que deja de cuadrar al acabar: así una copia vieja no pasa por un combate. Los combates que no son contra un salvaje ni contra un entrenador del juego (otra persona, el Metro Batalla) no se leen, y se dice.
- **En X e Y** se lee la copia de presentación de `DllBattle`. Una tabla conserva el orden original del equipo y otra cambia con el campo. Se cruzan por puntero, sin deducir el relevo de los PS ni de la especie. El PK6 del combate aporta la identidad, pero el combatiente lleva los PS, los PP, la forma, la habilidad y las estadísticas actuales, también al megaevolucionar. Como en la cuarta generación, `PARTY` conserva el equipo anterior hasta que acaba el combate. Esto no cambia el formato de red.
- **En Esmeralda** no hay copia: el juego lucha con tu equipo y con el del rival, seguidos en la memoria, y `PARTY` cambia durante el combate. El campo sale del hueco de cada combatiente. Una marca dice si se está en un combate, y solo ella cambia al acabar. Un combate por cable o grabado no se lee, y se dice.
- **`PartyMon.ability`** cambia los datos de la capacidad `PARTY`: cada Pokémon del equipo trae ahora su habilidad (byte `0x15` del PK4). La de los Pokémon de los demás jugadores llega en el detalle de su tarjeta, opcional (`WireMonDetails.ability`, ADR 0051).
- **`battlePointer`:** dato de versión de los motores de la 4.ª generación (opcional) y de la 5.ª (obligatorio) (`versions/*.json`), nunca código.

## Alternativas consideradas

- **Buscar cualquier PK4 válido que no sea del equipo**: enseñaría la copia vieja del salvaje tras huir.
- **Meter el rival en `PARTY`**: mezcla dos cosas que cambian a ritmos distintos.
- **Que `PARTY` dé el equipo de combate durante un combate** (#127): `PARTY` es el equipo de la partida, el que viaja a los amigos y el que leen otras partes del motor; cambiarlo a mitad de combate cambiaría lo que ven todos. Tu bando va en `BATTLE`, y cada funcionalidad decide si lo usa.
- **Saber quién está en el campo por su PID**, comparándolo con los datos de combate de cada combatiente: los Pokémon iguales de un entrenador comparten PID.
- **Que el motor recuerde lo desvelado:** es una decisión de lo que se enseña, no un hecho del juego. La lleva la funcionalidad (`encounter-panel`, `seen`).

## Consecuencias

- Otros juegos solo necesitan un motor que ofrezca `BATTLE`; las funcionalidades lo consumen sin saber de qué juego viene.
- `BATTLE` da hechos, también los que el juego disimula: un Zoroark con Ilusión sale como Zoroark.
- Quien construya un `PartyMon` a mano (tests, `testing`) debe dar la habilidad.
- La habilidad se ve en la tarjeta propia, en la del rival en combate y en la de los Pokémon de los demás jugadores de la sala.
- Las posiciones dentro de la estructura son del programa (`game.json`, ADR 0008). Están comprobadas en HeartGold EU, SoulSilver ES, Platino ES y EN, Diamante ES y Perla EN: son las mismas.
