# 0029. Formato de red del personaje en el mapa

- Estado: Aceptado (el 0049 añade el Pokémon que sigue como campo opcional, sin subir la versión del mensaje)
- Fecha: 2026-12-13

## Contexto

Para dibujar a un jugador en el mapa de los demás (ADR 0028) no basta con `WirePosition` (ADR 0015): hace falta saber hacia dónde mira, qué aspecto tiene, a qué paso va y si está en exteriores, donde las coordenadas siguen de una zona a la de al lado.

El panel de amigos manda la posición con el equipo, unas 6 veces por segundo. Para ver andar a alguien hace falta más a menudo, y el servidor corta a 40 mensajes por segundo y jugador, sumando todos los canales (ADR 0014).

## Decisión

- **La familia gana `WireActor`:** lo de `WirePosition` más `outdoors`, `facing` (`up`, `down`, `left`, `right`), `look` (`boy`, `girl`) y `pace` (`walk`, `run`, `bike`). Son palabras y no números del juego, para que valga con otros motores.
- **`parseWireActor` lo valida entero o lo descarta entero**, y se queda solo con los campos conocidos.
- **Va por el canal de `friends-on-map`** en `{ v: 1, actor: WireActor | null }`. `null` significa «no me dibujes» (Surf, Vuelo). Lo que no se entiende cuenta como `null`.
- **Se manda cuando cambia, 15 veces por segundo como mucho**, y a quien entra en la sala. Fuera del mapa no se manda nada: para los demás, ese jugador sigue donde estaba.
- `WIRE_PROTOCOL` sigue en 1: es un tipo nuevo y no cambia ninguno de los que ya viajan.

## Alternativas consideradas

- **Ampliar `WirePosition`:** una app anterior la descartaría o perdería los campos, y el panel de amigos no los necesita.
- **Un solo mensaje para el panel y el mapa:** mandaría el equipo entero 15 veces por segundo.
- **Mandar cada paso en vez de dónde se está:** si se pierde uno, el personaje queda descolocado para siempre.
- **Repetirlo cada segundo, como LinkCable:** el WebSocket ya entrega todo y en orden.

## Consecuencias

- Con una app anterior no pasa nada: su anuncio no incluye `friends-on-map`, así que ni se le manda ni se le ve.
- Un jugador cuya versión no se reconoce manda lo que sabe por `POSITION`, sin exterior y con aspecto de chico.
- Añadir aspectos o pasos (Surf, el Pokémon que sigue) pide subir la versión del mensaje: una app anterior descartaría el valor nuevo y dejaría de dibujar al jugador.
- Se suma al tráfico del panel de amigos. Entre los dos no pasan de unos 21 mensajes por segundo.
