# 0058. Capacidades opcionales para combatir y hablar con amigos

- Fecha: 2026-12-19

## Contexto

Un juego puede admitir combates entre jugadores aunque no sepa detectar que alguien ha pulsado A ante un amigo. El motor conoce el mapa y la partida. El panel conoce la sala.

## Decisión

La familia Pokémon define dos capacidades sin respaldo (ADR 0009). **FRIEND_INTERACTION** activa la escucha a petición del consumidor, identifica al amigo por su id de sala y permite soltar la pausa. HG/SS comparte con OVERWORLD los números de personaje y exige las huellas de ambas funciones antes de escribir código.

**PLAYER_BATTLE** declara compatibilidad, disponibilidad, saldo y número de Pokémon aptos. El motor reserva el mapa y proporciona el equipo entero. Comprueba el equipo rival y prepara un puesto y unas opciones antes de arrancar. Hasta entonces se puede cancelar sin liquidar. El motor valida los paquetes, resuelve la salida y la rendición y publica su propio resultado tras restaurar la partida.

## Alternativas consideradas

- Exigir ambas capacidades impediría retar desde el panel en juegos sin interacción en el mapa.
- Activar la escucha al cargar el juego dejaría al jugador esperando cuando nadie puede abrir el menú.
- Reutilizar DUO_BATTLE obligaría a simular un entrenador y una pareja para un combate entre rivales.

## Consecuencias

El motor puede ofrecer cada capacidad por separado. Sin consumidor, pulsar A conserva el comportamiento habitual. HG/SS y Platino registran la interacción y, con acceso a la ROM, también PLAYER_BATTLE; Diamante, solo la interacción, y el panel que abre dice que combatir aún no está hecho. Solo se puede retar a quien juega al mismo programa (`rules`), en cualquier idioma. Donde no se ofrece, el panel abre el menú igual, con «Combate» apagado y el motivo que da el motor, y no lo esconde para que hablar con un amigo responda siempre lo mismo. Los combates individuales y dobles comparten el conector de los combates en pareja.
