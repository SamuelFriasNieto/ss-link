# 0041. Los movimientos en PartyMon, solo locales

- Estado: Propuesto
- Fecha: 2026-12-14

## Contexto

La tarjeta de un Pokémon no enseña sus movimientos, y el panel «Rival en combate» los necesita para enseñar el equipo de un entrenador (`docs/superpowers/specs/2026-12-14-rival-entrenadores-design.md`). El PK4 los guarda al principio del bloque B: cuatro u16 en `0x28` y sus PP, cuatro u8, en `0x30`. `monOrigin` ya leía los números, pero solo para repartir experiencia.

## Decisión

- `PartyMon` gana `moves: MonMove[]` (`{ id, pp }`): los que sabe, en el orden del juego, sin los huecos vacíos (id 0). Cambia los datos de la capacidad `PARTY` y de todo lo que da `PartyMon` (también `BATTLE`).
- `encodePartyPk4` los escribe, así que la ida y vuelta los conserva.
- **Solo local:** `WirePartyMon`, `WireMonDetails` y `toWirePartyMon` no cambian. El formato de red es el mismo y los amigos no ven tus movimientos.
- `MonCard` gana `moves` opcional: la tarjeta los enseña si vienen.

## Alternativas consideradas

- **Los PP máximos:** dependen de los Más PP y de los datos de cada movimiento. Hoy no hacen falta.
- **Mandarlos por la sala:** cambiaría el formato de red (otro ADR) y nadie lo ha pedido.
- **Dejar los huecos vacíos como id 0:** cada consumidor tendría que filtrarlos.

## Consecuencias

- Quien construya un `PartyMon` a mano (tests, `testing`) debe dar `moves`; `partyMon` da `[]`.
- La tarjeta de «Tu equipo» y la del salvaje enseñan los movimientos; la de un amigo no.
