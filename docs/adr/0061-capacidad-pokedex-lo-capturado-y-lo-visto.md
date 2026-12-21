# 0061. Capacidad POKEDEX: lo capturado y lo visto

- Fecha: 2026-12-21

## Contexto

El panel de salvajes (#170, como LinkCable) marca las especies del mapa que ya están en la Pokédex, para ver de un vistazo qué falta. El buscador de todos los mapas (#171) querrá lo mismo. Dónde guarda cada juego su Pokédex cambia de uno a otro, y las funcionalidades no pueden saberlo.

## Decisión

La familia Pokémon define **`POKEDEX`**, sin respaldo de familia (ADR 0009): cada motor la ofrece si sabe leerla.

- `caught()` y `seen()` dan los números nacionales registrados como capturados y vistos (lo visto incluye lo capturado), o no disponible sin partida.
- Se lee la Pokédex de la **partida**, no lo que hay en el equipo o las cajas: cuenta lo intercambiado o liberado, y sale en cuanto el juego lo apunta, también en mitad de un combate.
- **HG/SS** la busca por su número mágico (`0xBEEFCAFE`, `struct Pokedex` de pret) dentro del bloque de la partida, el del puntero de ADR 0018, y no en toda la memoria: así no confunde la copia atrasada del último guardado. Sin datos por versión. Un bit por especie (la n en el bit n−1), primero lo capturado y luego lo visto. Si lo capturado no está dentro de lo visto, la lectura no vale.
- Solo lectura: no escribe en la memoria ni llama al juego.

## Alternativas consideradas

- **Un campo `caught` en cada salvaje de `WILD_ENCOUNTERS`**: mezcla la Pokédex con los encuentros, y el buscador (#171) y cualquier otra funcionalidad tendrían que repetirlo.
- **Llamar a `Save_Pokedex_Get` del juego**, como los salvajes en pareja: pide ejecutar código del juego para algo que basta con leer.
- **Solo lo capturado**: lo visto está en los mismos bytes, y el panel ya lo usa para distinguir lo visto de lo que falta por ver.

## Consecuencias

Cualquier funcionalidad puede preguntar qué hay en la Pokédex sin saber de qué juego es. Un motor que no la ofrezca deja a esas funcionalidades sin marcas, pero funcionando.
