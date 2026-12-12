# 0006. Salas multijuego con formato común de familia

- Estado: Aceptado
- Fecha: 2026-12-07
- Precisado por 0015: el equipo viaja como resumen (`WirePartyMon`) y `POSITION` da el mundo.
- Precisado por 0014: el transporte es un servidor de salas con WebSocket en Cloudflare, con su protocolo de sala.
- Precisado por 0013: el anuncio (`PeerHello`) se hace al cargar un juego, no al unirse, y lleva las funcionalidades activas y la versión del formato de la familia (`familyWire`).

## Contexto

Como en LinkCable, jugadores con juegos o versiones distintos de la misma familia deben poder compartir sala.

## Decisión

Por la red nunca viaja memoria de una versión concreta: viajan mensajes en el **formato común de la familia** (p. ej. un Pokémon, una posición en el mundo), con número de versión de protocolo. Al unirse, cada jugador anuncia sistema, juego, versión y capacidades; una función entre jugadores solo se activa si ambos la tienen. La presencia en el mapa solo se muestra si ambos están en el mismo "mundo". El transporte (de igual a igual o servidor) se decidirá en su propio ADR.

## Alternativas consideradas

- **Salas de un solo juego**: mensajes más simples, pero no cumple el objetivo.

## Consecuencias

Cada motor traduce entre su memoria y el formato de la familia. Las reglas de compatibilidad (objetos o formas que no existen en el juego del otro) viven en la familia.
