# 0035. Los sprites de los Pokémon salen de la ROM de cada jugador

- Fecha: 2026-12-13

## Contexto

El usuario quiere ver en «Tu equipo» el dibujo de cada Pokémon. Empezó por el sprite de la pantalla de datos y, al verlo en la app, eligió el **icono del menú de equipo**: pequeño, y se ve a su tamaño.

- **No está en la memoria del juego** salvo mientras lo enseña. Está en la ROM (`a/0/2/0`), y los plugins solo veían su cabecera (`RomInfo`).
- **La app y su repositorio son públicos:** no pueden llevar dibujos de Nintendo.
- **Del equipo de un amigo** viajan la especie y la forma, pero no si es un huevo, que tiene su propio icono. Los iconos no cambian por ser variocolor, ni por el sexo en la cuarta generación; en la quinta, sí los de tres especies (Unfezant, Frillish y Jellicent).

## Decisión

**El núcleo gana el puerto `ROM`** (`RomReader`): `read(offset, length)`, de solo lectura, asíncrono y a trozos. En escritorio lee del archivo (`apps/desktop/src/engine/rom-file.ts`). Una funcionalidad o un motor que lo necesite lo pide como los demás puertos; donde no exista, lo suyo no se ofrece.

**`systems/nds` lee los formatos de la consola**, que no son de ningún juego: el sistema de archivos de la ROM, NARC, NCGR y NCLR. También a trozos: del paquete de los iconos, de medio mega, se leen su tabla, las paletas y 1 KB por icono.

**La familia Pokémon gana la capacidad `SPRITES`** (`SpriteReader`), sin respaldo de familia: `icon(look)` da una imagen RGBA, o null si no la hay. `MonLook` es lo que decide un icono: especie, forma, si es un huevo y, solo en esas tres especies, si es hembra (`female`; sale del PID, que ya viajaba: el formato de red no cambia). El motor de la 4.ª generación la ofrece con cualquier versión: los archivos están en el mismo sitio en todas las de un programa (`archives` en su `game.json`). Qué paleta lleva cada uno está en el código del juego, no en el paquete: es una tabla de números, copiada de pret. El de la 5.ª generación también: el paquete es otro (`a/0/0/7`), con dos archivos por icono (el normal y el de la hembra), el de cada forma lo dice la ficha de su especie, y la tabla de paletas se ha sacado del código del juego. En la 6.ª (`a/0/9/3`), los iconos miden 40×30 y llevan su paleta dentro; cuál es el de cada especie, forma y hembra lo dice una tabla del código del juego, copiada en `icons.json`. Allí la hembra cambia de icono también en Pyroar, y el sexo es un dato del Pokémon que no viaja: la de un amigo que juega a X o Y sale con el icono normal. Como no son cuadrados, la interfaz pinta el dibujo con sus medidas y no con las del hueco.

**Los pide la interfaz, no los manda la lógica.** La lista del equipo (`PartyList`) sabe cuáles le faltan y los pide por el canal de su funcionalidad (`SpriteRequest`); la lógica contesta cada uno una vez (`SpriteMsg`, con `serveSprites`). Así los píxeles no van con el equipo, que se manda diez veces por segundo, y una interfaz que se monta tarde no se queda sin ellos.

**`WirePartyMon` gana `egg`**, opcional y solo cuando es cierto. El icono de un amigo se dibuja con la ROM de quien lo ve: por la sala no viaja ninguna imagen. `WIRE_PROTOCOL` no cambia: una versión anterior de la app ignora los campos nuevos, y lo que ella manda sale con su icono normal.

**La fila de cada Pokémon enseña también el objeto que lleva** (lo pidió el usuario). `PartyMon` y `WirePartyMon` ganan `item`, su número en los juegos de la cuarta generación; en la red es opcional, va solo si lleva uno y, si no existe, se descarta solo él. El nombre sale de `itemName` (`data/items-es.json`), no de la ROM.

## Alternativas consideradas

- **Meter los sprites en la app:** repartiría dibujos de Nintendo en el instalador y en el repositorio.
- **Descargarlos de internet (PokeAPI):** sin conexión no habría, la ventana tendría que hablar con un dominio de fuera y dependeríamos de un repositorio ajeno.
- **El sprite de la pantalla de datos** (el frontal de combate): se llegó a hacer. Mide 80 px, y reducido para que cupiera en la lista perdía detalle. Además pedía mandar por la sala si cada Pokémon es variocolor y hembra.
- **Dar la ROM entera a los plugins en `SessionContext`:** guardaría otra copia de 128 MiB toda la partida, y obligaría a leerla entera también en la web.
- **Mandar los sprites de los amigos por la sala:** repartiría los dibujos a otros y gastaría la conexión en algo que cada uno ya tiene.

## Consecuencias

- En los tests y en el repositorio no entra nada sacado de una ROM: `@ss-link/system-nds/testing` construye ROMs de mentira.
- `tools/sprites` lo comprueba con el juego real: saca todos los iconos y compara dieciocho, píxel a píxel, con el menú de equipo. Hay que pasarla al tocar `sprites/`. Se ha pasado con SoulSilver ES, con Platino ES y EN con Diamante ES y con Perla EN; el sitio de los archivos en HeartGold viene de `pret/pokeheartgold`. En Blanco y Negro ES compara veinticuatro, con hembras y formas de Teselia. La ROM de Platino trae también los paquetes de Diamante y Perla, con casi el mismo nombre: los suyos empiezan por `pl_`.
- Una forma que la ROM no trae (Diamante no tiene las que añadió Platino, como Giratina Origen) sale con el icono normal de su especie.
- Un variocolor sale con su icono normal, como en el menú del juego.
- El icono va quieto: de sus dos fotogramas se usa el primero.
- El huevo de un amigo con una versión anterior de la app sale como el Pokémon que lleva dentro, porque esa versión no dice que es un huevo (su especie ya viajaba).
- Quien ponga la app en la web (ADR 0007) tiene que implementar `ROM`; leer a trozos de un `File` basta.
