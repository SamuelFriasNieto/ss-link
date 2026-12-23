# 0018. Posición sin datos de la versión

- Fecha: 2026-12-12

## Contexto

Con un HeartGold o SoulSilver de otro idioma o región (nivel por prefijo del ADR 0008) solo funcionaba lo genérico de la familia: se veía el equipo, pero no el mapa ni las coordenadas. Para tenerlos había que buscar a mano un puntero por versión, y mientras tanto ese jugador y sus amigos no se veían en el mapa.

Lo que cambia entre versiones es solo la dirección del puntero al bloque de la partida. La forma del bloque es la misma: el equipo y la posición están siempre a la misma distancia. PKHeX usa las mismas posiciones para HeartGold y SoulSilver en todos los idiomas, y coinciden con las medidas en SoulSilver España.

## Decisión

El motor `pokemon-gen4` ofrece `POSITION` y `PARTY` también en las versiones sin datos, encontrando el puntero solo (`save-block.ts`):

1. Busca el equipo en la memoria por su contenido, como ya hace la familia (ADR 0009), y **también el equipo vacío** de una partida recién empezada. El juego no deja ceros en un hueco libre, sino un Pokémon vacío cifrado: seis seguidos son 1424 bytes fijos, que no salen por casualidad.
2. Le resta la distancia conocida (`SAVE_LAYOUT`) y obtiene dónde empieza el bloque.
3. Busca el primer puntero que señala ahí y, desde entonces, lee por él como en una versión conocida.

El paso 3 hace falta porque el juego guarda otra copia del bloque, la del último guardado, con la posición atrasada. A esa copia no la señala ningún puntero.

Las lecturas pasan la misma comprobación de cordura que las demás. Si no cuadran, la posición no se da. Si el puntero deja de valer, se busca otra vez, como mucho cada 5 segundos. Mientras no se encuentra el bloque, el equipo se busca como en cualquier otro juego de la familia (`scanParty`); después se lee del bloque, porque la búsqueda de la familia se queda con el primer equipo que aparece y podría ser el del último guardado.

Precisa el ADR 0008: por prefijo ya no funciona solo lo genérico. Los datos de una versión siguen teniendo prioridad cuando existen.

## Alternativas consideradas

- **Un JSON por cada idioma:** exige tener cada ROM y buscar su puntero a mano.
- **Usar el primer equipo que aparezca, sin puntero:** acierta en las sesiones probadas, pero por el orden en memoria. Si el juego moviera el bloque, se podría quedar leyendo la copia atrasada.
- **Vigilar qué copia cambia al andar:** no se sabe cuál es la buena hasta moverse, y guardar la partida la confunde.

## Consecuencias

- Cualquier HeartGold o SoulSilver muestra mapa y coordenadas sin añadir datos. Añadir un JSON pasa a ser opcional.
- Funciona desde el principio de una partida nueva, sin ningún Pokémon: los amigos se ven en el mapa desde la primera habitación. En la pantalla de título el mapa es el 0, que no es un sitio del juego, y no se da posición (tampoco en las versiones conocidas).
- Comprobado con SoulSilver España, en siete momentos de dos sesiones (encuentra el mismo puntero que está en sus datos) y con una copia de esa ROM con el código de otro idioma. También con una partida nueva de esa copia, en una sala con otra app: el otro jugador la ve en el mapa y la ve andar antes de tener Pokémon. **Falta probarlo con una ROM real de otro idioma.**
- Vale para HeartGold y SoulSilver. Platino y Diamante tienen su equipo y su posición en otro sitio del bloque, que es dato de su programa (`saveLayout`, ADR 0008): con él vale lo mismo.
