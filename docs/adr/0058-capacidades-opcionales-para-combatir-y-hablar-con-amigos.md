# 0058. Capacidades opcionales para combatir y hablar con amigos

- Fecha: 2026-12-19

## Contexto

Un juego puede admitir combates entre jugadores aunque no sepa detectar que alguien ha pulsado A ante un amigo. El motor conoce el mapa y la partida. El panel conoce la sala.

## Decisión

La familia Pokémon define dos capacidades sin respaldo (ADR 0009). **FRIEND_INTERACTION** activa la escucha a petición del consumidor, identifica al amigo por su id de sala y permite soltar la pausa. HG/SS comparte con OVERWORLD los números de personaje y exige las huellas de ambas funciones antes de escribir código.

En Blanco y Negro no se cambia código del juego. Al pulsar A ante un amigo, el juego abre el evento de su guion, que está vacío; el motor cambia en ese evento la función por una espera nuestra, con la misma caducidad. Al soltarla vuelve la suya, que acaba el evento. Si el amigo está encima de un personaje del juego, o donde no se anda por casillas (allí el juego no encuentra a los nuestros), el motor abre el evento que toca con la función del propio juego.

En X e Y tampoco. Con el guion vacío que llevan los nuestros el juego no abre ningún evento, así que, si con esa A no ha abierto ninguno suyo, el motor pone en marcha uno propio, que solo espera y tiene la misma caducidad. Quién está delante lo mira el motor, también en las calles de Luminalia. Si un amigo está encima de un personaje del juego, puede que se abra el menú del amigo.

En Esmeralda no se abre ningún evento. Nuestro código del mapa (ADR 0028) apunta la A que el juego no ha usado para nada suyo. Si hay un amigo delante, deja de pasarle las teclas al juego, con la misma caducidad. No se bloquea nada: un estado guardado entonces sigue también sin nuestro código. Como en X e Y, el juego va primero: desde la orilla, ante un amigo que está en el agua, puede salir la pregunta de Surf.

**PLAYER_BATTLE** declara compatibilidad, disponibilidad, saldo y número de Pokémon aptos. El motor reserva el mapa y proporciona el equipo entero. Comprueba el equipo rival y prepara un puesto y unas opciones antes de arrancar. Hasta entonces se puede cancelar sin liquidar. El motor valida los paquetes, resuelve la salida y la rendición y publica su propio resultado tras restaurar la partida.

En Blanco y Negro, lo que se reserva es ya un combate entre consolas del propio juego, retenido antes de empezar: el mapa queda quieto, y al preparar se rellena con el puesto y la regla acordados. Los dos juegos calculan el combate por su cuenta, pero **vale lo que dice el del puesto 0**: el resultado y todo lo ganado viajan juntos en su último paquete, y con eso liquida cada uno su partida. Si cada cual liquidara con lo suyo, una apuesta podría cobrarse dos veces. En un combate así el juego no da experiencia: con ella pedida, se le hace calcularla, se apunta y se reparte al volver, sobre el equipo de antes.

En X e Y, lo que se reserva es el mapa, con el mismo evento retenido que en los combates en pareja (ADR 0038). El combate es el que el juego tiene para dos consolas: el motor lo rellena con el puesto y la regla, y cada uno manda su equipo por la conexión de siempre. También vale lo que dice el del puesto 0, que viaja en un paquete nuestro (`score`, solo entre estos juegos); la experiencia, en cambio, la calcula y se la queda cada juego, porque solo le toca al suyo. Al acabar no hay que deshacer nada: tras un combate así el juego no toca el equipo, el dinero ni el mapa. Con experiencia, el motor hace que la calcule, la reparte sobre el equipo de antes y deja que el juego mire quién evoluciona. Si alguien se va o se corta, se vuelve al momento de antes, se conserva lo ganado y nadie evoluciona hasta su siguiente nivel. La apuesta la mueve el motor, en un único sitio.

En Esmeralda se reserva el mapa sin dejar que le lleguen las teclas al juego. El combate es el de los de en pareja (ADR 0038): lo lleva entero el juego del lado 0, y el otro repite lo que aquel ordena y manda lo que elige su jugador, aquí viéndolo desde enfrente. Así no puede haber dos resultados. Para que el juego ponga sus reglas de entre jugadores (sin bolsa, sin las mejoras de las medallas y con huir como rendirse) se le dice que es por cable, pero solo desde que ha salido: entrar por ese camino pide el cable de verdad. A lo que le habla al cable se le esconde. El resultado viaja en cuanto se sabe (`0xF9`), antes de que se vean los últimos textos, y la experiencia la cuenta cada motor con las órdenes que han visto los dos, sobre el equipo de antes.

## Alternativas consideradas

- Exigir ambas capacidades impediría retar desde el panel en juegos sin interacción en el mapa.
- Activar la escucha al cargar el juego dejaría al jugador esperando cuando nadie puede abrir el menú.
- En Esmeralda, el combate por cable del juego de principio a fin: cada consola manda sus datos por el puerto serie y espera a la otra en decenas de sitios, y habría que imitarlo entero.
- Reutilizar DUO_BATTLE obligaría a simular un entrenador y una pareja para un combate entre rivales.

## Consecuencias

El motor puede ofrecer cada capacidad por separado. Sin consumidor, pulsar A conserva el comportamiento habitual. HG/SS, Platino, Diamante, Blanco, Negro, X e Y, y Esmeralda, registran la interacción y, con acceso a la ROM, también PLAYER_BATTLE. Solo se puede retar a quien juega al mismo programa (`rules`), en cualquier idioma; Blanco y Negro son el mismo, y X e Y también. Donde no se ofrece, el panel abre el menú igual, con «Combate» apagado y el motivo que da el motor, y no lo esconde para que hablar con un amigo responda siempre lo mismo. Los combates individuales y dobles comparten el conector de los combates en pareja.
