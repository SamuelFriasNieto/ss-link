# 0051. El detalle de la tarjeta de cada Pokémon viaja por la sala

- Fecha: 2026-12-12

## Contexto

Al pasar el ratón por uno de tus Pokémon, el panel de estado enseña su tarjeta (ADR 0020): naturaleza, stats base, estadísticas, IVs y EVs. Los jugadores quieren ver la misma tarjeta en el equipo de los demás jugadores de la sala, en el panel de amigos.

Hasta ahora, el ADR 0015 mandaba por la sala solo el resumen (`WirePartyMon`: mote, especie, nivel y PS), y el 0020 dejaba a propósito el resto en local. Las salas son entre amigos, y se ha decidido que todos vean la tarjeta completa, sin opción para ocultarla.

## Decisión

- **`WirePartyMon` gana un campo opcional, `details`** (`WireMonDetails`), con lo que dibuja la tarjeta: `nature`, `form`, `stats`, `ivs`, `evs` y, opcional, `ability` (el número de la habilidad, #318). No llevan detalle los huevos (como en el juego) ni los mensajes de una versión anterior de la app.
- **`toWirePartyMon`** lo rellena desde el `PartyMon` propio. Siguen sin viajar los ids del entrenador, los movimientos ni el resto del PK4.
- **`parseWirePartyMon` lo valida aparte:**
  - naturaleza de 0 a 24;
  - forma de 0 a 31;
  - IVs de 0 a 31;
  - EVs de 0 a 255 cada uno;
  - estadísticas de 1 a 999, con `stats.hp` igual al `maxHp` del resumen;
  - habilidad de 1 a 255, el byte del PK4, y no solo las que conoce la app: un hack puede tener más. El 0 no se manda;
  - se queda solo con los campos conocidos.

  Si el detalle no cuadra, **se descarta solo el detalle**: el Pokémon se sigue viendo, sin tarjeta, y el resto del equipo no se pierde. Si lo que no cuadra es la habilidad, se descarta solo ella y la tarjeta sale sin esa línea.
- **De la habilidad viaja el número, no el nombre:** cada uno la ve con los nombres de su ROM (ADR 0042).
- **Sin cambio de versión.** `WIRE_PROTOCOL` sigue en 1 y `FriendState` en `v: 1`:
  - una versión anterior de la app ya se queda solo con los campos que conoce, así que ignora `details`;
  - de un amigo con una versión anterior no llega detalle, y su equipo se ve como antes, sin tarjeta;
  - `ability` se añadió después, igual: una versión que no la conoce la ignora, y la tarjeta de quien no la manda sale sin ella.
- **Tamaño:** un equipo de 6 con detalle ocupa unos 2 KB en JSON. Solo se manda cuando cambia y está muy por debajo de los 64 KB por mensaje del servidor de salas.
- Este ADR **sustituye el punto «Solo en local» del 0020** y **modifica el 0015**: los IVs y EVs ya no se quedan fuera de la sala.

## Alternativas consideradas

- **Una opción para no compartir los datos del equipo:** se descartó, porque las salas son entre amigos. Si hiciera falta, se puede añadir sin cambiar el formato: basta con no mandar `details`.
- **Mandar solo naturaleza y estadísticas, sin IVs ni EVs:** la tarjeta de un amigo saldría sin gráficas.
- **Mandar el PK4 completo (`WirePokemon`):** repartiría los ids del entrenador y los movimientos, y obligaría a descifrar el PK4 en cada panel.
- **Subir `WIRE_PROTOCOL` o la versión de `FriendState`:** separaría a los jugadores con versiones distintas de la app, cuando un campo opcional basta.

## Consecuencias

- Cualquier jugador de la sala ve las estadísticas, IVs, EVs, naturaleza, forma y habilidad de tu equipo.
- Lo que llega de otro jugador sigue validándose entero; el detalle, además, por su cuenta.
- Si una generación futura tiene otro rango para estos valores, `parseDetails` tendrá que cambiar con ella.
