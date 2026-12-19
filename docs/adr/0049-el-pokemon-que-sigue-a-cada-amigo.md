# 0049. El Pokémon que sigue a cada amigo

- Estado: Propuesto
- Fecha: 2026-12-19

## Contexto

En #56 se decidió que el Pokémon que sigue a cada amigo se ve siempre en tu mapa, detrás de él, con su variocolor (issue #76). Hechos de #48 (`docs/research/hgss-seguidor-emotes.md`):

- **Se crea como los amigos (`MapObject_Create`).** Su movimiento sigue solo a tu protagonista, así que el de un amigo se mueve con órdenes.
- **El juego solo dibuja el variocolor y el tamaño si el número del personaje es el 253**, el de tu Pokémon. Además, trata como «tu Pokémon» al primer personaje con ese número.
- `FollowMon_InitMapObject` y `FollowMon_ChangeMon` escriben en la partida.

El ADR 0029 dice que añadir algo al personaje pide subir la versión del mensaje, porque una app anterior dejaría de dibujar al jugador.

## Decisión

**El contrato.**

- `Actor` gana `follower?: Follower`: especie (número nacional), forma, hembra, variocolor, casilla y hacia dónde mira. Nada de esto es de la 4.ª generación.
- `Overworld.self()` lo da cuando tu Pokémon está a la vista (`FieldSystem + 0xE4`, `FollowMon`, y su personaje 253 sin la marca de oculto).
- `Overworld.show()` lo dibuja si el motor sabe; otro motor lo ignora.

**La red: un campo opcional en el mensaje de siempre** (decidido por el propietario).

- `WireActor` gana el mismo `follower` opcional, y el mensaje sigue siendo `{ v: 1, actor }`. Una app anterior se queda con los campos que conoce y sigue dibujando al jugador, sin su Pokémon.
- Un `follower` que no cuadra se descarta solo él, como el `details` de `WirePartyMon`.
- `WIRE_PROTOCOL` sigue en 1, y no se manda ningún mensaje más.

**En HG/SS** (`packages/engines/pokemon-hgss/src/overworld/`):

- **Números 239 a 245, uno por amigo** (el del amigo + 7), atravesables y no permanentes. `isOurs` cubre del 232 al 245, así que la limpieza de restos, el guardado y «con una tarea del mapa en marcha no hay nadie» valen igual (ADR 0028 y 0036).
- **El dibujo**, como `FollowMon_GetSpriteID`, con sus tablas leídas de la memoria.
  - `follower-code.ts` encuentra por su huella esa función, `FollowMon_SetObjectParams` y `sub_0205E3AC` (rehace el dibujo de un personaje).
  - Si algo falta, los amigos se ven sin su Pokémon.
- **Se crea con una función nuestra, `create_mon`**, que `GameCaller` llama en lugar de `MapObject_Create`:
  - crea el personaje, le pone su número y sus datos (`FollowMon_SetObjectParams`) y le rehace el dibujo (`sub_0205E3AC`);
  - con el mapa en marcha, el juego prepara el dibujo dentro de `MapObject_Create`, cuando aún tiene el número 0 y ningún dato, y es entonces cuando elige la paleta;
  - comprobado con el juego real: creándolo y poniéndole los datos después, el variocolor no se veía.
- **El variocolor y el tamaño:** las cinco comprobaciones del 253 del trozo 1 de la ROM (`ov01_0220553C`, `ov01_02205584`, `ov01_022055B0`, `ov01_022055DC` y `ov01_02205808`) llaman a `MapObject_GetID`. Su salto pasa a una función nuestra que dice 253 para los números 239 a 245, y el número de siempre para los demás.
  - Los guiones, `FollowMon_*` y el guardado siguen viendo 239–245.
  - Las funciones se buscan por su huella en el trozo 1, leído de la ROM (`openOverlay`). Si alguna no aparece justo una vez, no se toca nada y no se enseña el Pokémon.
- **Cuándo se pone el cambio:** `FollowerLook` (`follower-look.ts`) lo pone y lo mantiene solo mientras hay algún Pokémon de un amigo que enseñar. Lo vuelve a poner cuando el juego recarga ese trozo (al volver de un combate o de algunos menús).
  - El trozo ya se ha ejecutado cuando se ve, así que va con `writeCode` (ADR 0037).
  - Hasta que está puesto, no se crea ningún Pokémon.
  - Nuestro bloque va en la memoria libre, delante del del reparto de experiencia.
- **No se llama nunca** a `FollowMon_InitMapObject`, `FollowMon_ChangeMon` ni `FieldSystem_UnkSub108_*`: escriben en la partida.
- Se mueve con órdenes hacia la casilla de su `follower`, al paso de su jugador. Si cambia de especie, de forma o de variocolor, se quita y se crea de nuevo.

## Alternativas consideradas

- **Usar el 253 para los nuestros:** para el juego, tu Pokémon es el primer personaje con ese número. Lo usan `FollowMon_ChangeMon`, decenas de guiones (`obj_partner_poke`) y los combates: el juego podría mover, hablar o guardar al nuestro en lugar del tuyo.
- **Los números 250 y 251 (la guardería):** solo son dos, no dan el tamaño y chocan en la Ruta 34.
- **Otro número sin más:** saldría sin variocolor, y el issue lo pide.
- **Subir el mensaje a `v: 2`, o mandar los dos:** una app anterior dejaría de ver al jugador, o se duplicaría el tráfico del mapa. El campo opcional no rompe nada.
- **Crearlo y ponerle los datos después, con dos llamadas:** el juego ya ha elegido la paleta al crearlo (comprobado).
- **Cambiar el código del trozo 1 con `Memory.write` al cargarse:** el juego lo ejecuta en cuanto lo carga, al preparar los dibujos del mapa.

## Consecuencias

- Comprobado con `tools/overworld` en SoulSilver ES y EN:
  - aparece, anda detrás, cambia, se va en bici y se limpia al cargar un estado;
  - la partida guardada a 5× queda limpia con siete amigos y sus Pokémon (14 personajes nuestros);
  - la captura `11-variocolor` enseña uno con variocolor al lado de uno normal.
  - **Falta HeartGold y otros idiomas.**
- Cada vez que el juego recarga el trozo del mapa con algún Pokémon de un amigo cerca, una pausa de unos 55 ms (`writeCode`).
- Hay una función nuestra más en la memoria libre, que los estados de guardado llevan dentro. Se reconoce por su marca y se pone al día.
- Un personaje del juego con un número del 239 al 245 se borraría y se dibujaría como un Pokémon que sigue. No se conoce ninguno.
- El Pokémon de un amigo no tiene guion: hablarle no hace nada.
- Otro motor que quiera enseñar el Pokémon de los amigos solo tiene que leer `Actor.follower`.
