# 0060. Capacidad WILD_ENCOUNTERS: los salvajes del mapa actual

- Fecha: 2026-12-21

## Contexto

El panel de salvajes (#169, como el «Wild Pokémon» de LinkCable) enseña qué Pokémon pueden salir en el mapa donde está el jugador. Dónde guarda cada juego sus tablas de encuentros y cómo las organiza cambia de un juego a otro: HG/SS y Platino tienen franjas del día; Blanco/Negro, estaciones y métodos propios (hierba oscura, hierba que se mueve…). El panel no puede saber nada de eso, y debe valer cuando lleguen esos juegos.

## Decisión

La familia Pokémon define **`WILD_ENCOUNTERS`**, sin respaldo de familia (ADR 0009): cada motor la ofrece si sabe.

- `here()` da los salvajes del mapa actual, o no disponible sin mapa en marcha. `period` (`WildPeriod`) es el momento cuya tabla se enseña, solo si la del mapa cambia con él; `groups`, un grupo por método (`WildMethod`) con cada especie una vez: niveles, probabilidad sumada de sus huecos y objetos que puede llevar (por número).
- `WildPeriod` y `WildMethod` son listas cerradas que crecen con cada juego. Quien las enseñe tiene un nombre genérico para lo que no conozca.
- El nombre del sitio no va aquí: ya lo da `GAME_TEXT.place` con el mapa de `POSITION`.
- **HG/SS** la saca de la tabla que el juego tiene cargada del mapa actual (`EncounterData` en `field → events + 0x920`, la misma de los salvajes en pareja, ADR 0050), con el código del mapa encontrado por su huella: sin datos por versión. La franja sigue la regla del juego (`GF_RTC_GetTimeOfDay`) con la hora de la consola, la de `Emulator.clockHour` (ADR 0026), que puede ser la elegida en la app. Los objetos salen de los datos de especie de la ROM.
- Solo lectura: no escribe en la memoria ni llama al juego, así que no toca la partida.

## Alternativas consideradas

- **Leer la tabla de la ROM con la cabecera del mapa, como LinkCable**: sirve para cualquier mapa, pero pide la tabla de cabeceras y el archivo de cada juego. Para el mapa actual la tabla cargada basta y ya está probada; la ROM se deja para el buscador de todos los mapas (#171), que añadirá otro método a la capacidad.
- **Que la capacidad dé la hora y el panel elija la lista**: obligaría al panel a saber cómo divide el día cada juego.
- **Meter el nombre del sitio en `WildHere`**: duplicaría `GAME_TEXT.place`.

## Consecuencias

El panel sirve para cualquier motor que ofrezca la capacidad. Un juego con métodos o momentos nuevos amplía las listas (y el panel sus nombres), sin cambiar el resto. En HG/SS, los enjambres, los sonidos de la radio y los Pokémon de Golpe Cabeza no salen, porque la tabla cargada no los trae o el juego los decide aparte.
