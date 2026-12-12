# 0015. Formato de red de la familia Pokémon: resumen del equipo y posición con mundo

- Estado: Aceptado (modificado por 0021: el resumen del equipo lleva también el detalle de la tarjeta)
- Fecha: 2026-12-11

## Contexto

El panel de amigos de la fase 2 (`docs/superpowers/specs/2026-12-10-red-y-salas-design.md`) muestra, de cada jugador de la sala, su posición (solo si está en el mismo mundo, ADR 0006) y su equipo con mote, especie, nivel y PS.

La familia ya tenía `WirePokemon` (el PK4 completo, en base64) y `WirePosition`. Pero había tres problemas:

- `PARTY` solo da esos campos ya decodificados (`PartyMon`), sin los bytes originales.
- `POSITION` no decía en qué mundo está el jugador.
- Nada validaba lo que llega de otro jugador.

## Decisión

- **`WirePartyMon`:** el equipo viaja como un resumen con lo que se muestra: `pid`, `species`, `nickname`, `level`, `hp` y `maxHp`.
  - `parseWirePartyMon` lo valida y se queda solo con esos campos:
    - `pid` de 32 bits sin signo;
    - especie entre 1 y 493;
    - nivel entre 1 y 100;
    - PS máximos entre 1 y 999, y PS entre 0 y el máximo;
    - mote de 1 a 12 caracteres, sin caracteres ocultos.
  - Un equipo tiene como mucho `WIRE_PARTY_MAX` (6).
  - El PK4 completo (`WirePokemon`) queda reservado para los intercambios, cuando lleguen.
- **`POSITION` devuelve también `world`**, el mundo cuyos mapas comparten numeración.
  - Es dato del motor o de la versión, nunca de una funcionalidad.
  - El motor HG/SS da `johto` para todos sus mapas, Kanto incluido, como hace LinkCable con HeartGold y SoulSilver.
- **`parseWirePosition`** valida la posición que llega:
  - el protocolo de la familia;
  - el mundo, como un id de la sala (`isRoomId`);
  - mapa y coordenadas enteros entre 0 y 65535.
- **Versión:** el formato de la familia sigue en `WIRE_PROTOCOL = 1`, porque aún no había viajado nada por la red. Va en el anuncio de juego (`familyWire`, ADR 0013).
- **Lo que viaja por el canal del panel de amigos** es `FriendState` (`v: 1`, en `packages/features/friend-panel/src/logic/state.ts`): `WirePosition | null` y `WirePartyMon[] | null`. Cada funcionalidad versiona sus propios mensajes (ADR 0013). Quien envía solo manda los Pokémon que pasan `parseWirePartyMon`, y quien recibe valida el estado entero.

## Alternativas consideradas

- **Mandar el PK4 completo:** obligaría a cambiar `PARTY` (en el motor y en la búsqueda de la familia) para dar los bytes originales. Además repartiría por el servidor datos que el panel no usa: el nombre y los ids del entrenador, los IVs y los movimientos.
- **Rehacer un PK4 a medias con `encodePartyPk4`:** `format: 'pk4'` significaría cosas distintas según la fase.
- **Calcular el mundo en la funcionalidad:** tendría que saber de motores, y una funcionalidad no puede importarlos.

## Consecuencias

- Cambia la capacidad `POSITION`: quien la implemente debe dar `world`.
- Los intercambios necesitarán más adelante su propio cambio de `PARTY`, o una capacidad nueva con los bytes originales.
- Si dos juegos comparten mundo, sus números de mapa tienen que significar lo mismo.
