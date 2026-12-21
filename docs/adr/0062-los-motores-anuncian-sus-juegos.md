# 0062. Los motores anuncian sus juegos

- Fecha: 2026-12-21

## Contexto

Al abrir la app hay que mostrar juegos compatibles aunque aún no haya ROMs. Un motor admite varios juegos y puede reconocer un juego sin conocer la versión (ADR 0008).

## Decisión

Cada EnginePlugin publica en games un id estable por juego, su nombre, los prefijos de código y la dirección de la carátula. EngineMatch devuelve gameId en los tres niveles de identificación. La app reúne los juegos de los motores registrados y guarda el id con cada ROM.

## Alternativas consideradas

Una lista en la app duplicaría la identificación del motor. Deducir el catálogo de las versiones excluiría los juegos que solo se reconocen por prefijo.

## Consecuencias

Los ids deben ser únicos entre motores y mantenerse al cambiar las etiquetas o mover un juego de motor. El núcleo sigue sin conocer juegos concretos. La descarga y la caché son responsabilidad de la app. El anuncio de red no cambia.
