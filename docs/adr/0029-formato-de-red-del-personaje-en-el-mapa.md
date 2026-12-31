# 0029. Formato de red del personaje en el mapa

- Fecha: 2026-12-13
- Revisado: 2026-12-20, con Surf (#134); 2026-12-25, con el sitio exacto (#349); 2026-12-27, con los patines, las monturas y los exteriores de Pokémon X e Y (#449); 2026-12-30, con la ropa (#582)

## Contexto

Para dibujar a un jugador en el mapa de los demás (ADR 0028) no basta con `WirePosition` (ADR 0015): hace falta saber hacia dónde mira, qué aspecto tiene, a qué paso va y si está en exteriores, donde las coordenadas siguen de una zona a la de al lado.

El panel de amigos manda la posición con el equipo, unas 6 veces por segundo. Para ver andar a alguien hace falta más a menudo, y el servidor corta a 40 mensajes por segundo y jugador, sumando todos los canales (ADR 0014).

Una app anterior toma por `null` («no me dibujes») un mensaje cuya `v` no conoce, y también un personaje con un `look` o un `pace` que no conoce. Los campos que no conoce, en cambio, los ignora (lo investigó el #133).

## Decisión

- **La familia tiene `WireActor`:** lo de `WirePosition` más `outdoors`, `facing` (`up`, `down`, `left`, `right`), `look` (`boy`, `girl`) y `pace` (`walk`, `run`, `bike`, `surf`, `skate`, `ride`). Son palabras y no números del juego, para que valga con otros motores.
  - `surf` es ir por el agua con Surf. El motor lo dibuja con el aspecto de Surf del juego; en X e Y, que no lo tiene para esos modelos, nadando (ADR 0028).
  - `skate` es ir en patines, y `ride`, montado en un Pokémon que anda. Son de Pokémon X e Y.
  - `area`, opcional, dice en qué exteriores está. Kalos los tiene en varios trozos cuyas coordenadas se pisan: solo siguen de una zona a otra si el trozo es el mismo. En la 4.ª y la 5.ª generación hay uno, y no se manda. Si no cuadra se descarta el mensaje entero: sin él se vería al jugador donde no está.
  - `follower`, opcional, es el Pokémon que le sigue (ADR 0049). Si no cuadra se descarta solo él.
  - `exact`, opcional, es el sitio exacto: X, Y y altura en dieciseisavos de casilla. Blanco y Negro tienen sitios por los que no se anda por casillas (Ciudad Porcelana, algunos puentes) y suelos a distinta altura. Solo va si la casilla no lo dice todo: en un mapa de esos, o a otra altura que 0; en X e Y, siempre. Tiene que ser de la casilla que dice el mensaje; si no cuadra se descarta solo él.
  - `outfit`, opcional, es la ropa, el peinado y el tono de piel, tal como los guarda la partida de X e Y: 16 bytes, en 32 cifras hexadecimales en minúscula. La familia solo mira que tenga esa forma, y si no cuadra se descarta solo él. Que sea una ropa que existe lo mira el motor antes de dársela al juego, y si no, dibuja al jugador con el aspecto de `look`.
- **`parseWireActor` lo valida entero o lo descarta entero**, y se queda solo con los campos conocidos.
- **Va por el canal de `friends-on-map`** en `{ v: 1, actor: WireActor | null }`. `null` significa «no me dibujes» (Vuelo, o cuando el juego te esconde). Lo que no se entiende cuenta como `null`.
- **Se manda cuando cambia, 15 veces por segundo como mucho**, y a quien entra en la sala. Fuera del mapa no se manda nada: para los demás, ese jugador sigue donde estaba.
- **Cuándo se sube la versión del mensaje.** Se sube solo si una app anterior dibujaría mal lo nuevo. Sin subirla:
  - Un valor nuevo de `look` o de `pace`, cuando para una app anterior basta con no dibujar al jugador mientras dure. Ella lo toma por `null` y, en cuanto vuelve a un valor que conoce, lo dibuja otra vez. Así llegó `surf`: antes, quien hacía Surf mandaba `null`.
  - Un campo opcional nuevo, si la app anterior puede dibujar al jugador sin él. Así llegaron `follower`, `exact` (sin él, la casilla) y `outfit` (sin él, el aspecto de fábrica). `area` llegó con el primer motor que la manda, así que ninguna app anterior dibuja a quien la lleva.
- `WIRE_PROTOCOL` sigue en 1: es un tipo propio y no cambia ninguno de los que ya viajan.

## Alternativas consideradas

- **Ampliar `WirePosition`:** una app anterior la descartaría o perdería los campos, y el panel de amigos no los necesita.
- **Un solo mensaje para el panel y el mapa:** mandaría el equipo entero 15 veces por segundo.
- **Mandar cada paso en vez de dónde se está:** si se pierde uno, el personaje queda descolocado para siempre.
- **Repetirlo cada segundo:** el WebSocket ya entrega todo y en orden.
- **Surf con `v: 2`:** una app anterior dejaría de dibujar al jugador también a pie.
- **Surf con `v: 2` por otro canal, además del de siempre:** se mandaría todo dos veces, unos 36 mensajes por segundo de los 40 que admite el servidor.

- **Los exteriores de Kalos en `world` (`kalos-3`):** la app toma dos mundos distintos por dos juegos distintos, y diría de un amigo que está en otro juego.
- **Mandar siempre el sitio exacto:** cambiaría los mensajes de la 4.ª generación, donde no aporta nada, y en Teselia mandaría uno por fotograma en vez de uno por casilla.
- **La ropa pieza a pieza, con nombres:** solo la entienden X e Y, que guardan así la suya, y habría que mantener una lista de todas las prendas.
- **Mandar solo la altura:** en Ciudad Porcelana los amigos irían a saltos de casilla en casilla, y por mitad de las aceras.

## Consecuencias

- Con una app que no tiene `friends-on-map` no pasa nada: su anuncio no lo incluye, así que ni se le manda ni se le ve.
- Con una app anterior a Surf, quien hace Surf desaparece mientras está en el agua, como antes, y a pie se le ve igual.
- Un motor que no sabe dibujar un `pace` no dibuja a ese jugador mientras dure.
- Un jugador cuya versión no se reconoce manda lo que sabe por `POSITION`, sin exterior y con aspecto de chico.
- Si alguna vez hace falta algo que una app anterior dibujaría mal, hay que subir la versión, y entonces deja de ver también al jugador a pie.
- Se suma al tráfico del panel de amigos. Entre los dos no pasan de unos 21 mensajes por segundo.
