# 0023. Capacidad BATTLE: los rivales en combate, y la habilidad en PartyMon

- Estado: Propuesto
- Fecha: 2026-12-12

## Contexto

Se quiere ver la tarjeta del Pokémon salvaje durante el combate. Se ha investigado en HeartGold europeo (ver `docs/superpowers/specs/2026-12-12-pokemon-salvaje-en-combate-design.md`): la estructura del combate guarda a los contendientes en un bloque propio, distinto del equipo; al huir queda en memoria una copia vieja del salvaje, que un buscador genérico de PK4 confundiría con un rival actual; y el byte `0x15` del PK4 es la habilidad, que la tarjeta aún no mostraba.

## Decisión

- Nueva capacidad `BATTLE` (`pokemon.battle`) en `capabilities.ts` de la familia Pokémon: `read()` devuelve `{ opponents: PartyMon[]; source: 'engine' | 'scan' }` o no disponible con motivo. Es una lista de rivales en el campo (1 en individual, 2 en doble) para admitir más adelante los dobles y los entrenadores.
- Sin respaldo de familia (ADR 0009): dónde está el combate depende de cada juego, así que solo lo ofrece cada motor. En la fase 1, el motor de HG/SS da el rival únicamente si el equipo rival tiene un Pokémon.
- `PartyMon.ability` cambia los datos de la capacidad `PARTY`: cada Pokémon del equipo trae ahora su habilidad (byte `0x15` del PK4). `MonCard.ability` es opcional y **solo local**: la habilidad no viaja por la red y `WireMonDetails` no cambia, así que no se toca el formato de red (ADR 0015, 0021).
- `battlePointer`: dato de versión opcional del motor de HG/SS (`versions/*.json`), nunca código.

## Alternativas consideradas

- **Buscar cualquier PK4 válido que no sea del equipo**: enseñaría la copia vieja del salvaje tras huir.
- **Meter el rival en `PARTY`**: mezcla dos cosas que cambian a ritmos distintos.
- **Un `kind` (salvaje, entrenador…) ya ahora**: aún no se sabe leer, y un dato inventado es peor que ninguno.

## Consecuencias

- La fase 2 (entrenadores) ampliará `BATTLE` con `kind` y necesitará otro ADR.
- Otros juegos solo necesitan un motor que ofrezca `BATTLE`; las funcionalidades lo consumen sin saber de qué juego viene.
- Quien construya un `PartyMon` a mano (tests, `testing`) debe dar la habilidad.
- La habilidad solo se ve en la tarjeta propia y en la del rival en combate; en la tarjeta de otro jugador no, hasta que se decida ampliar el formato de red con otro ADR.
