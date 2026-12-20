# 0024. Capacidad BATTLE: el combate por bandos, y la habilidad en PartyMon

- Fecha: 2026-12-12 (por bandos: 2026-12-20, #115)

## Contexto

Se quiere ver la tarjeta del Pokémon salvaje durante el combate y, después, el equipo de los entrenadores (#114). Se ha investigado en HeartGold europeo:
- La estructura del combate guarda a los contendientes en un bloque propio, distinto del equipo.
- Al huir queda en memoria una copia vieja del salvaje, que un buscador genérico de PK4 confundiría con un rival actual.
- El byte `0x15` del PK4 es la habilidad, que la tarjeta aún no mostraba.

Para los entrenadores hace falta saber además quién está en el campo. Los Pokémon iguales de un entrenador **comparten PID** (los tres Bellsprout de un sabio tienen el mismo), así que no se puede saber por él: hay que leer el hueco del equipo que el juego tiene en el campo para cada combatiente.

## Decisión

- **Capacidad `BATTLE`** (`pokemon.battle`) en `capabilities.ts` de la familia Pokémon. `read()` devuelve `{ kind: 'wild' | 'trainer'; foes: BattleSide[]; source: 'engine' | 'scan' }` o no disponible con motivo.
- **Cada `BattleSide`** es un bando rival:
  - `trainer`: su nombre, o null en un salvaje o si no se lee;
  - `mons`: su equipo entero;
  - `active`: qué huecos de ese equipo están ahora en el campo, vacío si no se sabe.
- **Cuántos bandos:** uno en los combates individuales y en los dobles de un entrenador (con dos huecos en `active`). Dos cuando hay dos entrenadores o unos salvajes en pareja (ADR 0050).
- **Sin respaldo de familia** (ADR 0009): dónde está el combate depende de cada juego, así que solo lo ofrece cada motor. El motor da hechos. Qué se enseña, y qué se ha desvelado ya, lo decide cada funcionalidad.
- **En HG/SS** (`BattleSystem` de pret):
  - el tipo de combate está en `+0x2C` (`kind` sale del bit `TRAINER`);
  - los equipos, en `+0x68`;
  - los entrenadores, en `+0xAC`, con el nombre en `+0x14`;
  - en el contexto (`+0x30`), el hueco de cada combatiente está desde `+0x21AB`.

  Sin `MULTI`, los dos combatientes rivales usan el mismo equipo. Lo que no cuadra (un hueco fuera del equipo, un nombre ilegible) se deja sin saber, sin tirar el combate.
- **`PartyMon.ability`** cambia los datos de la capacidad `PARTY`: cada Pokémon del equipo trae ahora su habilidad (byte `0x15` del PK4). `MonCard.ability` es opcional y **solo local**: la habilidad no viaja por la red y `WireMonDetails` no cambia, así que no se toca el formato de red (ADR 0015, 0051).
- **`battlePointer`:** dato de versión opcional del motor de HG/SS (`versions/*.json`), nunca código.

## Alternativas consideradas

- **Buscar cualquier PK4 válido que no sea del equipo**: enseñaría la copia vieja del salvaje tras huir.
- **Meter el rival en `PARTY`**: mezcla dos cosas que cambian a ritmos distintos.
- **Saber quién está en el campo por su PID**, comparándolo con los datos de combate de cada combatiente: los Pokémon iguales de un entrenador comparten PID.
- **Que el motor recuerde lo desvelado:** es una decisión de lo que se enseña, no un hecho del juego. La lleva la funcionalidad (`encounter-panel`, `seen`).

## Consecuencias

- Otros juegos solo necesitan un motor que ofrezca `BATTLE`; las funcionalidades lo consumen sin saber de qué juego viene.
- Quien construya un `PartyMon` a mano (tests, `testing`) debe dar la habilidad.
- La habilidad solo se ve en la tarjeta propia y en la del rival en combate; en la tarjeta de otro jugador no, hasta que se decida ampliar el formato de red con otro ADR.
- Las posiciones dentro de la estructura son código del juego: si una versión las tuviera distintas, pasarían a `versions/*.json`. Solo están comprobadas en HeartGold EU.
