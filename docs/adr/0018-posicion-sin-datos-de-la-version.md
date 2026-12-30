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

**En Blanco y Negro las direcciones se sacan del código de la ROM** (`versions/search.ts` de `pokemon-gen5`), no de la memoria. Son cuatro punteros fijos, y cada uno está escrito junto a una función que es igual en todos los idiomas: se busca la función por su huella y se lee el puntero que carga. Los enjambres, que son una tabla del código, se reconocen por su forma. Con eso funciona todo el motor, no solo la posición. Cada huella tiene que salir una sola vez y el puntero, señalar a la memoria; si falta uno de los cuatro no se usa ninguno, y cada función dice que no se sabe leer esta versión. Si falta la tabla de enjambres, solo faltan los enjambres.

Precisa el ADR 0008: por prefijo ya no funciona solo lo genérico. Los datos de una versión siguen teniendo prioridad cuando existen.

## Alternativas consideradas

- **Un JSON por cada idioma:** exige tener cada ROM y buscar su puntero a mano.
- **Usar el primer equipo que aparezca, sin puntero:** acierta en las sesiones probadas, pero por el orden en memoria. Si el juego moviera el bloque, se podría quedar leyendo la copia atrasada.
- **En Blanco y Negro, buscar el equipo en la memoria como en HeartGold:** da la partida, pero no el juego en marcha, ni el combate, ni los botones, que son otros punteros.
- **Vigilar qué copia cambia al andar:** no se sabe cuál es la buena hasta moverse, y guardar la partida la confunde.

## Consecuencias

- Cualquier HeartGold o SoulSilver muestra mapa y coordenadas sin añadir datos. Añadir un JSON pasa a ser opcional.
- Funciona desde el principio de una partida nueva, sin ningún Pokémon: los amigos se ven en el mapa desde la primera habitación. En la pantalla de título el mapa es el 0, que no es un sitio del juego, y no se da posición (tampoco en las versiones conocidas).
- Comprobado con SoulSilver España, en siete momentos de dos sesiones (encuentra el mismo puntero que está en sus datos) y con una copia de esa ROM con el código de otro idioma. También con una partida nueva de esa copia, en una sala con otra app: el otro jugador la ve en el mapa y la ve andar antes de tener Pokémon. **Falta probarlo con una ROM real de otro idioma.**
- En Blanco y Negro, la búsqueda da exactamente los datos de las tres versiones que los tienen (un test lo vigila con su código imitado, y se comprobó con las ROMs). Probado en el juego con Negro japonés, que no los tiene: es el que más se aparta, porque también cambian el archivo de los movimientos y los números de las órdenes de los guiones. Francés, alemán, italiano y coreano están sin probar.
- Lo que busca en la memoria vale para HeartGold y SoulSilver. Platino y Diamante tienen su equipo y su posición en otro sitio del bloque, que es dato de su programa (`saveLayout`, ADR 0008): con él vale lo mismo.
