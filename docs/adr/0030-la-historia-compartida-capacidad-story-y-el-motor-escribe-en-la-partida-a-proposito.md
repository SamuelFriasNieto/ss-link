# 0030. La historia compartida: capacidad STORY y el motor escribe en la partida a propósito

- Fecha: 2026-12-13
- Precisado por 0053: cuándo se da cada jefe y cómo se sabe que está vencido.
- Precisado por 0033: `STORY` también lleva los entrenadores corrientes.
- Precisado por 0043: lo que hay guardado, y qué vuelve a llegar si no se guarda.

## Contexto

El usuario quiere hacerse la historia con su compañero. En esta primera fase: dos jugadores se emparejan para una partida, y lo que uno vence contra un jefe (medalla, MT y la historia que sigue) llega a la partida del otro.

- **Hay que reconocer una partida** en otra sala, otro día o tras cargar un estado. ss-link no tiene cuentas.
- **Hay que saber qué jefes ha vencido una partida, y dárselos a otra.** El juego lo guarda todo en la partida: las medallas en el perfil del entrenador, y los entrenadores vencidos y la historia en sus banderas y variables.
- **Esta vez lo escrito tiene que quedarse en el `.sav`.** Los amigos del mapa (ADR 0028) no deben acabar en la partida; esto sí.
- **Se puede dar desde fuera** escribiendo en las banderas y variables. La MT se puede meter llamando a la función del juego que añade objetos o escribiendo en el bolsillo. Qué cambia cada jefe está en los guiones de pret/pokeheartgold.

## Decisión

**La familia Pokémon gana la capacidad `STORY` (`Story`),** sin respaldo de familia: la ofrece cada motor que sepa.

- `run()`: de quién es la partida (`StoryRun`: la historia, `hgss`; el nombre y el ID del entrenador con su parte secreta).
- `beaten()`: los jefes vencidos, con una clave estable (`gym-falkner`) y su nombre para la interfaz. `boss(key)` da el nombre de uno.
- `catchUp(keys)`: la lista completa de jefes que la partida debe tener vencidos, a menudo, y vacía si no hay pareja (así el motor puede recolocar lo que una versión anterior dejó mal). El motor da lo que falte cuando es seguro, nunca quita nada, nunca da dos veces lo mismo y devuelve lo que ha dado (`StoryGift`).
- `pending()`, opcional: los jefes recibidos cuya escena espera a que el jugador vaya a un sitio, con su nombre para decírselo (ADR 0053).
- Quien pide decide **qué** jefes (la pareja). El motor decide **cuándo y cómo**, porque de eso depende la partida.

**Las reglas son de la familia** (`gameStory`, en `families/pokemon/src/story/`): cuándo se da un jefe, qué cambia, qué espera y que solo se escriba sobre una copia. Cada motor pone sus tablas y un `StorySave`, que dice dónde está cada dato en su partida y cómo se escribe.

**El motor de la 4.ª generación la implementa en `story/`,** con los datos de cada programa (`game.json`) y sus tablas de jefes y entrenadores (`story/tables.ts`). HG/SS es la historia `hgss`; Platino, `pt`; y Diamante y Perla, `dp`: solo se emparejan las de la misma. Las posiciones de abajo son las de HG/SS:

- **Lee y escribe en el bloque de la partida** (ADR 0018): el perfil (`PlayerProfile`, en `+0x74`), la mochila (`+0x654`) y las banderas y variables (`SaveVarsFlags`, en `+0xDF4`). Cada parte va seguida de 4 bytes de control. Como el resto del bloque, es del juego y no de cada versión. Comprobado con SoulSilver España.
- **La tabla de jefes es dato del juego** (`bosses.ts`), sacada de los guiones de pret: números de entrenador, medalla, MT con su bandera de entregada, entrenadores del gimnasio, banderas que pone y quita, variables que alcanzan, contadores de medallas y los mapas en los que no se da. Empezó con los 16 líderes; el resto llegó con el ADR 0053.
- **Dar un jefe** es poner el bit de la medalla y marcar como vencidos a los entrenadores de su gimnasio (a él, el juego no lo marca). También pone y quita sus banderas y sube sus variables, que nunca bajan, salvo donde el propio juego las baja (la Torre Radio recupera una escena aparcada). Si la partida ya tiene la medalla, no se toca nada de ese jefe.
- **La MT se escribe en su bolsillo como lo deja el juego:** suma si ya la hay, si no ocupa un hueco, y el bolsillo queda ordenado por número. Su bandera de entregada solo se pone si cabe. No se ejecuta código del juego.
- **Solo se escribe con el mapa en marcha, comprobado y sin ninguna tarea suya,** la condición de los amigos del mapa (ADR 0028). Así el juego no está en una escena ni guardando. El vigilante del mapa (`watchField`) es uno solo y lo comparten los dos.
- **No se da mientras el jugador esté en un mapa cuya escena cambia** (`awayFrom`). Por ejemplo, el laboratorio de Elm con Pegaso.
- **Se trabaja sobre una copia** y se escriben de vuelta, enteras, solo las partes que han cambiado: perfil, bolsillos de objetos corrientes, de objetos clave, de MT o de Balls, o banderas y variables.

**En Blanco y Negro** (#350) la historia es `bw`: los dos juegos se emparejan entre sí, y con nadie más.

- **La partida son 69 bloques, cada uno con su suma,** y el juego pone las sumas al guardar: en la memoria solo se cambian los datos. Las posiciones son las del archivo.
- **La medalla lleva además su fecha y su brillo** en la tarjeta de entrenador, como si se ganara ese día.
- **El juego no apunta si ya ha dado una MT,** que no se gasta: se da si no se tiene.
- **Las MT van en el orden del juego,** que no es el de sus números: de la 01 a la 92, de la 93 a la 95 y las MO.
- **En el cartucho hay dos copias y el juego escribe las dos cada vez** (ADR 0043): vale la del contador más alto entre las que cuadran.

**En X e Y** (#452) la historia es `xy`, y los dos juegos se emparejan entre sí:

- **Se escribe en los datos de la partida que usa el juego en marcha,** no en la copia que hace al guardar. El juego pone las sumas del archivo.
- **El juego no apunta si ya ha dado una MT,** que no se gasta: se da si no se tiene.
- **Lo que llega va al final de su bolsillo,** como hace el juego, que no ordena la mochila. Las medicinas tienen un bolsillo propio.
- **En el archivo no hay copia de respaldo** (ADR 0043): si no cuadra la suma de un bloque, no hay nada guardado.

**En Esmeralda** (#490) la historia es `emerald`:

- **Los bloques de la partida cambian de sitio** al entrar en un combate, entre otras cosas. Se lee y se escribe por su puntero, y solo mientras el juego tiene su rutina de VBlank.
- **Las cantidades de la bolsa van cifradas** con la mitad baja de una clave que cambia en cada combate. Si en los bolsillos no sale algo posible, la bolsa no se toca.
- **Las MT se gastan:** si ya hay una, se suma otra, y el juego apunta cuáles ha dado. Lo que llega va al primer hueco libre, como hace el juego, que ordena al abrir la bolsa.
- **Las medallas y los líderes vencidos son marcas,** como los demás entrenadores.
- **Un jefe puede quitar un objeto (`Changes.take`):** el del museo entrega las Piezas Devon, y con ellas en la bolsa la partida diría dos cosas a la vez.
- **En el cartucho hay dos copias de catorce sectores,** que se turnan y giran de sitio en cada guardado (ADR 0043): vale la de contador más alto con todos los sectores bien, contando con que el contador da la vuelta.

## Alternativas consideradas

- **Meter la MT llamando a `Bag_AddItem` con `GameCaller`:** habría que buscar otra huella y compartir el código que se engancha al protagonista con los amigos del mapa. Hacer lo mismo que hace el juego con el bolsillo basta, y no ejecuta nada.
- **Saber qué jefe ha caído mirando el final de cada combate:** habría que enganchar el combate. El juego ya lo deja apuntado en la partida.
- **Copiar tablas ya hechas de otro proyecto:** son trabajo ajeno. Las nuestras salen de pret, que es público.
- **Una lista de direcciones por versión:** la forma del bloque es la misma en todas, como ya decidió el ADR 0018.

## Consecuencias

- **Es la primera parte de la app que cambia la partida a propósito, y no se puede deshacer.** Un dato mal puesto en la tabla podría dejar una historia incoherente. Cada jefe tiene que pasar `pnpm --filter @ss-link/tools story` con una copia de una partida real antes de darlo por bueno.
- Comprobado con SoulSilver España y 15 de los 16 líderes: medalla, andar, abrir el menú, guardar y reabrir. También con dos apps en una sala: emparejarse y que a una le llegue Pegaso de la otra. Débora y los jefes con escena, con `story-scenes` (ADR 0053). **Faltan HeartGold y los demás idiomas.** En Platino, España y Europa (inglés), todos los jefes de su tabla, con la MO03 y la Master Ball leídas por la mochila del juego. En Blanco y en Negro, España, los 22 de la suya, vistos en la bolsa y en la tarjeta de entrenador. En X y en Y (Europa 1.0), los 26 de la suya, vistos en los cinco bolsillos y releídos tras guardar y reabrir. En Esmeralda, España e inglés, los 24 de la suya, vistos en los cinco bolsillos y releídos tras guardar dos veces y reabrir.
- **Corregido el 2026-12-13:** las versiones 0.3.14 a 0.3.17 escribían la mochila 32 bytes antes (`+0x634`): faltaban los efectos de los zumos de Bonguri, que van detrás del equipo. Las MT recibidas no se veían, y a quien ya tenía le desaparecían las ocho primeras. Nada se borró: al abrir la partida, el motor lo devuelve a su bolsillo (`repairBag`). No se vio antes porque las pruebas leían con la misma posición con la que se escribía. Desde entonces, `tools/story` abre la mochila en el juego y la lee por donde dice él: así se han repetido las siete MT de Pegaso a Fredo, y los objetos clave de la Torre Radio y de las chicas kimono.
- **Una posición de la partida no se da por buena sumando tamaños:** hay que encontrar en ella algo conocido, o que la enseñe el propio juego. Si en los bolsillos no hay lo que debe, la mochila no se toca y el jefe espera.
- Lo que se da está en la memoria hasta que el jugador guarde. Si no guarda, la pareja se lo vuelve a dar.
- Quien implemente `STORY` en otro motor debe cumplir lo mismo: nunca bajar nada, nunca dar dos veces, solo cuando el juego está libre.
