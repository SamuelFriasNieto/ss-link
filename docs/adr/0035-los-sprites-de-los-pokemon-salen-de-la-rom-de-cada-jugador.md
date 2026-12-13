# 0035. Los sprites de los Pokémon salen de la ROM de cada jugador

- Estado: Propuesto
- Fecha: 2026-12-13

## Contexto

El usuario quiere ver en «Tu equipo» el sprite de cada Pokémon, el mismo que enseña el juego en su pantalla de datos (`docs/superpowers/specs/2026-12-13-perfilar-la-interfaz-design.md`).

- **Ese sprite es el frontal de combate, en su primer fotograma.** Comprobado píxel a píxel con el juego real, también con hembras, variocolores, formas y huevos.
- **No está en la memoria del juego** salvo mientras lo enseña. Está en la ROM, y los plugins solo veían su cabecera (`RomInfo`).
- **La app y su repositorio son públicos:** no pueden llevar dibujos de Nintendo.
- **Del equipo de un amigo** viajan la especie y la forma, pero no si es variocolor, hembra o un huevo. Los ids del entrenador, de los que sale el variocolor, no se mandan a propósito (ADR 0015).

## Decisión

**El núcleo gana el puerto `ROM`** (`RomReader`): `read(offset, length)`, de solo lectura, asíncrono y a trozos. En escritorio lee del archivo (`apps/desktop/src/engine/rom-file.ts`). Una funcionalidad o un motor que lo necesite lo pide como los demás puertos; donde no exista, lo suyo no se ofrece.

**`systems/nds` lee los formatos de la consola**, que no son de ningún juego: el sistema de archivos de la ROM, NARC, NCGR y NCLR. También a trozos: del paquete de los sprites, de unos 12 MB, se leen su tabla y los 6 KB de cada uno.

**La familia Pokémon gana la capacidad `SPRITES`** (`SpriteReader`), sin respaldo de familia: `front(look)` da una imagen RGBA, o null si no la hay. `MonLook` es lo que decide un sprite: especie, forma, sexo, variocolor y huevo. El motor de HeartGold y SoulSilver la ofrece con cualquier versión: los archivos están en el mismo sitio en todas.

**Los pide la interfaz, no los manda la lógica.** La lista del equipo (`PartyList`) sabe cuáles le faltan y los pide por el canal de su funcionalidad (`SpriteRequest`); la lógica contesta cada uno una vez (`SpriteMsg`, con `serveSprites`). Así los píxeles no van con el equipo, que se manda diez veces por segundo, y una interfaz que se monta tarde no se queda sin ellos.

**`PartyMon` gana `shiny` y `female`**, y **`WirePartyMon` gana `shiny`, `female` y `egg`**, opcionales y solo cuando son ciertos. El sprite de un amigo se dibuja con la ROM de quien lo ve: por la sala no viaja ninguna imagen. `WIRE_PROTOCOL` no cambia: una versión anterior de la app ignora los campos nuevos, y lo que ella manda sale con el sprite normal.

**La fila de cada Pokémon enseña también el objeto que lleva** (lo pidió el usuario, con una captura de LinkCable). `PartyMon` y `WirePartyMon` ganan `item`, su número en los juegos de la cuarta generación; en la red es opcional, va solo si lleva uno y, si no existe, se descarta solo él. El nombre sale de `itemName` (`data/items-es.json`), no de la ROM.

## Alternativas consideradas

- **Meter los sprites en la app:** repartiría dibujos de Nintendo en el instalador y en el repositorio.
- **Descargarlos de internet (PokeAPI):** sin conexión no habría, la ventana tendría que hablar con un dominio de fuera y dependeríamos de un repositorio ajeno.
- **Los iconos del menú de equipo:** más pequeños y sin cifrar, pero el usuario quiere los de la pantalla de datos.
- **Dar la ROM entera a los plugins en `SessionContext`:** guardaría otra copia de 128 MiB toda la partida, y obligaría a leerla entera también en la web.
- **Mandar los sprites de los amigos por la sala:** repartiría los dibujos a otros y gastaría la conexión en algo que cada uno ya tiene.
- **Mandar los ids del entrenador para calcular el variocolor:** dice más de lo que hace falta.

## Consecuencias

- En los tests y en el repositorio no entra nada sacado de una ROM: `@ss-link/system-nds/testing` construye ROMs de mentira.
- `tools/sprites` lo comprueba con el juego real: saca todos los sprites y compara doce, píxel a píxel, con la pantalla de datos. Hay que pasarla al tocar `sprites/`. **Solo se ha pasado con SoulSilver España**; el sitio de los archivos en las demás versiones viene de `pret/pokeheartgold`.
- A Spinda le faltan sus manchas: el juego las pinta encima según el PID.
- El huevo de un amigo con una versión anterior de la app sale como el Pokémon que lleva dentro, porque esa versión no dice que es un huevo (su especie ya viajaba).
- Quien ponga la app en la web (ADR 0007) tiene que implementar `ROM`; leer a trozos de un `File` basta.
- Platino usa el mismo cifrado y Diamante y Perla otro sentido: un motor suyo podría compartir esta parte subiéndola a la familia.
