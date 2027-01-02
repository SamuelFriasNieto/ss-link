# 0067. Capacidad MAP_ITEMS: los objetos que se pueden conseguir en el mapa actual

- Fecha: 2026-12-24

## Contexto

El panel de objetos (#231) enseña qué se puede conseguir en el mapa donde está el jugador: lo que hay en el suelo, lo oculto y lo que regalan, con lo que ya tiene tachado. Dónde guarda cada juego sus objetos, y cómo apunta los cogidos, cambia de un juego a otro (en Blanco/Negro los ocultos también salen de un guion). El panel no puede saber nada de eso, y debe valer cuando lleguen esos juegos.

## Decisión

La familia Pokémon define **`MAP_ITEMS`**, sin respaldo de familia (ADR 0009), de solo lectura:

- `here()` da los objetos del mapa actual, o no disponible sin mapa en marcha o mientras se leen de la ROM. Cada uno lleva `kind` (`MapItemKind`: `ball`, `hidden`, `gift`, `berry`), su número y cantidad, si la partida ya lo tiene (`taken`) y su casilla en las coordenadas de `POSITION`, null si no se sabe quién lo da.
- `MapItemKind` es una lista cerrada que crece con cada juego. Quien la enseñe tiene un nombre genérico para lo que no conozca.
- `berry` es un árbol de bayas, lo único que vuelve a dar. `taken` dice que ahora no tiene ninguna madura, y `count`, cuántas da. Quien las enseñe no debe mezclarlas con lo que se consigue una sola vez. Por ahora solo las da Esmeralda.
- Los ocultos llevan su número como los demás: callárselo para no destripar es cosa del panel. Los nombres salen de `GAME_TEXT`.

En la 4.ª generación (`items/`), todo sale de los eventos y los guiones de la ROM y de las marcas de la partida. Lo que cambia entre programas va en `mapItems` de sus datos; la tabla de ocultos, que en cada versión está en un sitio, se encuentra por su forma.

**Los regalos se reconocen por la forma del guion**, sin interpretarlo: el objeto y la cantidad, justo detrás mirar si cabe, darlo o apuntar la marca, y la marca pegada delante de darlo o la primera que se pone después. Con dos condiciones:

- **Sin marca no sale.** No se sabría si ya se tiene, y suele ser algo que se da más de una vez (premios, tiendas de fichas).
- **No valen las marcas que esconden a algún personaje**, en cualquier mapa. La escena también las pone, y el juego trae muchas puestas desde el principio: la Master Ball de Pueblo Primavera salía cogida en una partida recién empezada.

**En Blanco y Negro** la forma es otra. Los del suelo y los ocultos están en dos archivos de guiones comunes a todos los mapas, y el evento dice cuál le toca: el del suelo se apunta con la marca que esconde la bola, y el oculto, con la que nombra su guion. Un regalo son el objeto y la cantidad seguidos de la llamada a uno de los guiones comunes que dan algo (`items.give` de sus datos), y se apunta con la primera marca que se pone después. Hay otro guion común (`items.giveOnce`) que lo da una sola vez y lo apunta él: la marca es la que recibe, puesta detrás del objeto y la cantidad. A las dos condiciones se suma otra: **no valen las marcas que el mismo archivo de guiones borra**. Dicen que lo llevas encima, no que ya te lo dieron (los envíos que se llevan de un sitio a otro).

**En X e Y** los guiones son programas compilados, con funciones: un regalo es una llamada, con un objeto escrito, a una función que da objetos. Si esa función también apunta la marca, es la que recibe; si no, la primera que se pone después en la misma función o, si no hay, la última de antes. A las condiciones anteriores se suman las marcas que el juego borra cada día: **lo que se da a diario no sale**, y lo que solo da el otro juego tampoco. Una megapiedra que brilla en el suelo está hecha como un regalo, pero sale como del suelo. Dónde están los ocultos no lo dice la ROM en claro, sino el programa ya cargado: se lee de la memoria.

**En Rubí Omega y Zafiro Alfa** es igual, con dos diferencias. Las megapiedras que brillan están en un guion común, y salen como del suelo. Y los objetos ocultos que el juego sortea cada día en los sitios Espejismo y en Isla Creciente no salen, como todo lo que se da a diario.

**En Esmeralda** los guiones no están en archivos, sino sueltos por la ROM, así que no se puede buscar una forma en ellos: se siguen desde cada personaje, cartel y escena. Se puede porque son 227 órdenes de largo fijo, y a cambio se sabe qué viene después de qué. La marca es la primera que se pone después de dar el objeto, o la de justo antes. A las condiciones comunes se suman dos: no valen las marcas que se borran al salir del mapa, y un guion que está en más de dos mapas no es de ninguno (el Ticket Eón de los Centros Pokémon). Lo que se coge de un cartel sale como del suelo. De un árbol con la tierra vacía se da la baya que tenía al empezar la partida.

## Alternativas consideradas

- **Interpretar los guiones**: pide saber cuánto mide cada una de las más de 800 órdenes de cada programa. En Esmeralda son pocas, y sí se hace.
- **Una lista de regalos hecha a mano por juego**: exacta, pero hay que hacerla para cada uno, y no vale para un hack que cambie los objetos.
- **La primera marca que se ponga detrás del regalo**: en Sinnoh la marca va muchas veces delante, y a menudo la primera de detrás es de un personaje.
- **Dejar fuera las bayas de Esmeralda**, por no ser algo que se consigue una vez: se pierde saber dónde hay maduras. Basta con que no salgan entre los más cercanos.
- **No enseñar los árboles sin bayas**: al cogerlas desaparecerían de la lista, sin decir que ahí había un árbol.
- **Enseñar los regalos sin marca como pendientes**: se quedarían así para siempre.

## Consecuencias

El panel sirve para cualquier motor que ofrezca la capacidad. No salen los regalos que el juego apunta en una variable (la MT44 de la Ruta 31, las bayas de Ciudad Malva) o solo con una marca que esconde a un personaje (la Master Ball, la MO04 de la Ruta 42). Dos entregas iguales del mismo personaje cuentan como una sola. Un regalo que cambia con la edición sale en los dos sitios que lo nombran (Ala Plateada y Ala Arcoíris). En los juegos de DS y en Esmeralda, lo que se da una vez al día sale cogido hasta el día siguiente. En Esmeralda, de dos regalos entre los que hay que elegir, el otro se queda pendiente si cada uno tiene su marca (los fósiles).
