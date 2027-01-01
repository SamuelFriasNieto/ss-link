# 0015. Formato de red de la familia Pokémon: resumen del equipo y posición con mundo

- Fecha: 2026-12-11
- Precisado por 0051: el resumen del equipo lleva también el detalle de la tarjeta.

## Contexto

El panel de amigos de la fase 2 muestra, de cada jugador de la sala, su posición (solo si está en el mismo mundo, ADR 0006) y su equipo con mote, especie, nivel y PS.

La familia ya tenía `WirePokemon` (el PK4 completo, en base64) y `WirePosition`. Pero había tres problemas:

- `PARTY` solo da esos campos ya decodificados (`PartyMon`), sin los bytes originales.
- `POSITION` no decía en qué mundo está el jugador.
- Nada validaba lo que llega de otro jugador.

## Decisión

- **`WirePartyMon`:** el equipo viaja como un resumen con lo que se muestra: `pid`, `species`, `nickname`, `level`, `hp` y `maxHp`.
  - `parseWirePartyMon` lo valida y se queda solo con esos campos:
    - `pid` de 32 bits sin signo;
    - especie, siempre con su número nacional, de 1 a 386 en tercera, 493 en cuarta, 649 en quinta y 721 en sexta generación;
    - nivel entre 1 y 100;
    - PS máximos entre 1 y 999, y PS entre 0 y el máximo;
    - mote de 1 a 12 caracteres, sin caracteres ocultos.
  - Un equipo tiene como mucho `WIRE_PARTY_MAX` (6).
  - **`generation`** vale 3, 5 o 6. Si falta, el Pokémon es de cuarta generación. Los mensajes de las dos generaciones de DS se conservan byte a byte. Dice qué límites valen (especie, objeto) y con qué datos se enseña: Rotom y Arceus tienen otros tipos en algunas formas, y unos pocos números de objeto son otra cosa. En la 3.ª y la 6.ª los objetos tienen su propia numeración, y viajan con ella.
  - El Pokémon completo (`WirePokemon`) lo usan los combates entre jugadores (ADR 0059). `format` dice cuál es: `pk3` (100 bytes, tal como están en el juego, con su número interno de especie), `pk4` (236), `pk5` (220) o `pk6` (260). En la 6.ª generación los topes de objeto, habilidad y movimiento son los de Rubí Omega y Zafiro Alfa, 775, 191 y 621, que incluyen los de X e Y (717, 188 y 617); en Esmeralda, 376, 76 y 354. Un equipo va todo en el mismo formato, y un motor rechaza el que no es el suyo.
- **`POSITION` devuelve también `world`**, el mundo cuyos mapas comparten numeración.
  - Es dato del motor o de la versión, nunca de una funcionalidad.
  - El motor HG/SS da `johto` para todos sus mapas, Kanto incluido.
  - Blanco y Negro dan `unova`. Sus mapas tienen altura: `x` e `y` son las dos coordenadas del plano. La altura no viaja con la posición; sí con el personaje del mapa, si hace falta (`exact`, ADR 0029).
  - X e Y dan `kalos`, y Rubí Omega y Zafiro Alfa, `hoenn`; el plano es X y Z, y la altura tampoco viaja.
- **`parseWirePosition`** valida la posición que llega:
  - el protocolo de la familia;
  - el mundo, como un id de la sala (`isRoomId`);
  - mapa y coordenadas enteros entre 0 y 65535.
- **Versión:** el formato de la familia sigue en `WIRE_PROTOCOL = 1`, porque basta con añadir un campo opcional por generación. Va en el anuncio de juego (`familyWire`, ADR 0013).
- **Lo que viaja por el canal del panel de amigos** es `FriendState` (`v: 1`, en `packages/features/friend-panel/src/logic/state.ts`): `WirePosition | null` y `WirePartyMon[] | null`. Un equipo de la 5.ª generación va en `party5`, opcional, y entonces `party` es null. En X e Y se manda `party6` con `party` a null y sin `party5`. En Esmeralda, igual, `party3`. El receptor rechaza un estado que mezcle `party3` o `party6` con otro equipo. Cada funcionalidad versiona sus propios mensajes (ADR 0013). Quien envía solo manda los Pokémon que pasan `parseWirePartyMon`, y quien recibe valida el estado entero.
- **Qué ve una app anterior a la 5.ª generación** (hasta la 0.9) cuando alguien de la sala juega a Blanco o Negro:
  - en el panel de amigos, a esa persona, su juego y dónde está, y «Su equipo no está disponible»;
  - no puede retarla: no entiende su anuncio de combate (`format: 'pk5'`) y lo descarta, así que sale «Juego incompatible o sin anuncio». Tampoco podría una app nueva: son juegos distintos;
- **Una app anterior a X e Y** ignora `party6`. Si reconoce que los motores son distintos (#364), enseña el aviso de solo chat. Si no puede distinguirlos, conserva el juego y ve el equipo como no disponible. Un anuncio de reto con `pk6` se descarta en las versiones que desconocen el formato.
- **Una app anterior a Esmeralda** hace lo mismo con `party3` y con un reto `pk3`: quedan la sala, el chat y el juego del otro, sin su equipo.
- **Entre generaciones distintas el equipo no se enseña** (#364): los iconos y los nombres salen de la ROM de cada uno (ADR 0035 y 0042), y una de la 4.ª generación no tiene los Pokémon de Teselia. El panel de amigos da el nombre, el juego y el aviso de que solo queda el chat. Entrar en la sala no se impide: es de la app, no del juego (ADR 0013). Cada generación lee su propio equipo.

## Alternativas consideradas

- **Mandar el equipo de la 5.ª generación en `party`:** una app anterior descarta el estado entero si un Pokémon no cuadra, y con uno de Teselia (especie mayor que 493) diría «Ha enviado datos que no se entienden» y perdería también el sitio. Con uno antiguo lo enseñaría con los datos de la 4.ª.
- **Mandar en `party` solo los que entiende una app anterior:** enseñaría como completo un equipo al que le faltan Pokémon.
- **Subir `WIRE_PROTOCOL`:** separaría también a los que juegan a la 4.ª generación con versiones distintas de la app, y para ellos no cambia nada.
- **Deducir la generación de la especie:** no sirve con un Pokémon antiguo en un juego nuevo.
- **Mandar el PK4 completo:** obligaría a cambiar `PARTY` (en el motor y en la búsqueda de la familia) para dar los bytes originales. Además repartiría por el servidor datos que el panel no usa: el nombre y los ids del entrenador, los IVs y los movimientos.
- **Rehacer un PK4 a medias con `encodePartyPk4`:** `format: 'pk4'` significaría cosas distintas según la fase.
- **Calcular el mundo en la funcionalidad:** tendría que saber de motores, y una funcionalidad no puede importarlos.

## Consecuencias

- Cambia la capacidad `POSITION`: quien la implemente debe dar `world`.
- Los intercambios no usan este formato: llevan los bytes originales por su capacidad y su canal (ADR 0082).
- Si dos juegos comparten mundo, sus números de mapa tienen que significar lo mismo.
