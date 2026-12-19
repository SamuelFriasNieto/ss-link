# 0020. El equipo de PARTY trae estadísticas, IVs, EVs, naturaleza y forma, solo en local

- Fecha: 2026-12-12
- Precisado por 0051: su punto «Solo en local» ya no vale: el detalle de la tarjeta viaja por la sala.

## Contexto

Al pasar el ratón por uno de sus Pokémon en el panel de estado, el jugador quiere ver un resumen como el de la pantalla de datos del juego:

- las estadísticas, los IVs y los EVs;
- la naturaleza, con la estadística que sube en rojo y la que baja en azul, o el aviso de que es neutra;
- los EVs y los IVs como estrellas de seis picos (o como barras, a elegir), con escala absoluta: con 252 EVs el pico llega al extremo y con 126, a la mitad;
- las stats base de la especie, en su forma.

La capacidad `PARTY` de la familia Pokémon (ADR 0009) solo daba mote, especie, nivel y PS (`PartyMon`). Lo demás está en los 236 bytes del PK4 de equipo que ya se descifran:

- los EVs, en el bloque A;
- los IVs y el bit de huevo, en el u32 del bloque B;
- la forma, en los bits 3-7 del byte 0x40 del bloque B;
- las estadísticas calculadas, en la zona de combate.

El ADR 0015 decidió que los IVs no viajan por la sala.

## Decisión

- **`PartyMon` crece**, en `packages/families/pokemon/src/gen4/pk4.ts`, con estos campos:
  - `stats`, `ivs` y `evs`: un `StatSet` cada uno (`hp`, `atk`, `def`, `spa`, `spd`, `spe`). `stats.hp` es el máximo de PS, igual que `maxHp`.
  - `nature`: un número de 0 a 24. En Gen 4 es el PID módulo 25. Va como campo, no se calcula del PID donde se usa, para que una generación que la guarda aparte encaje con el mismo tipo.
  - `egg`: si es un huevo. Como en el juego, de un huevo no se enseñan datos.
  - `form`: la forma (0 es la normal). Deoxys, Giratina, Shaymin, Wormadam y Rotom tienen stats base propias en cada forma.

  `decodePartyPk4` los lee. `encodePartyPk4` los escribe (salvo la naturaleza, que sale del PID).
- **Stats base de Gen 4 como dato de la familia:** `baseStats(species, form)` (`src/gen4/base-stats.ts`) lee `data/base-stats-gen4.json`, que genera `scripts/gen-base-stats.mjs` desde la tabla `personal_hgss` de PKHeX. Una forma sin stats propias da las de la especie.
- **Naturalezas como dato de la familia:** `natureInfo(n)` (`src/nature.ts`) da el nombre en español y la estadística que sube y la que baja, o `null` en las dos si es neutra.
- **Solo en local.** Los campos nuevos llegan a la interfaz por el puente de la ventana (`StatusMsg`). **No viajan por la sala:** `toWirePartyMon` sigue copiando solo los campos de `WirePartyMon` y un test lo comprueba. `WirePartyMon`, `WIRE_PROTOCOL` y `FriendState` no cambian.
- **Ayuda para tests:** `@ss-link/family-pokemon/testing` exporta `partyMon(...)`, que completa un `PartyMon` con valores coherentes con un PK4. No es parte de la API de la app.

## Alternativas consideradas

- **Una capacidad aparte (p. ej. `PARTY_DETAILS`):** obliga a leer y descifrar el equipo dos veces, en el motor de HG/SS y en la búsqueda de la familia, y a que ambas lecturas cuadren. Los datos salen del mismo PK4 que ya se descifra.
- **Dar los bytes del PK4 y descifrarlos en la funcionalidad:** cada funcionalidad tendría que saber del formato de Gen 4, cuando eso es de la familia.
- **Stats base de PokeAPI** (como los nombres de especie): PokeAPI da las stats actuales, y algunas especies cambiaron en Gen 6 o después (Butterfree, Pikachu…). En HG/SS valen las de Gen 4.
- **Enseñar también el resumen de los Pokémon de los amigos:** mandaría por la sala los IVs y los EVs, que el ADR 0015 deja fuera a propósito. Si algún día se quiere, será otro ADR con su versión de formato.

## Consecuencias

- Quien implemente `PARTY` (un motor nuevo, otra generación) debe rellenar estos campos.
- Los motores y funcionalidades que comparan un `PartyMon` con lo que viaja por la sala deben comparar con `toWirePartyMon(...)`, no con el `PartyMon` entero.
- `StatusMsg` pesa un poco más en el puente local, cada 6 fotogramas. Con 6 Pokémon son unos cientos de bytes.
- La lectura no cambia de direcciones ni de datos de versión: sigue siendo un único PK4 por hueco.
