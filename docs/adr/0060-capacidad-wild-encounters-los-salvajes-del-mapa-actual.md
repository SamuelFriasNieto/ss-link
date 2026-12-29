# 0060. Capacidad WILD_ENCOUNTERS: los salvajes del mapa actual y los de todos los mapas

- Fecha: 2026-12-21

## Contexto

El panel de salvajes (#169) enseña qué Pokémon pueden salir en el mapa donde está el jugador. Dónde guarda cada juego sus tablas de encuentros y cómo las organiza cambia de un juego a otro: HG/SS y Platino tienen franjas del día; Blanco/Negro, estaciones y métodos propios (hierba oscura, hierba que se mueve…). El panel no puede saber nada de eso, y debe valer cuando lleguen esos juegos. Su buscador (#171) pregunta además dónde sale una especie, estés donde estés.

## Decisión

La familia Pokémon define **`WILD_ENCOUNTERS`**, sin respaldo de familia (ADR 0009): cada motor la ofrece si sabe.

- `here()` da los salvajes del mapa actual, o no disponible sin mapa en marcha. `period` (`WildPeriod`) es el momento cuya tabla se enseña, solo si la del mapa cambia con él; `groups`, un grupo por método (`WildMethod`) con cada especie una vez: niveles, probabilidad sumada de sus huecos y objetos que puede llevar (por número).
- Un grupo puede llevar `variant` (`WildVariant`): algo del juego que cambia unos cuantos huecos de un método, como un enjambre (`swarm`), el Pokéradar (`poke-radar`) o los Pokémon del día (`daily`). Trae solo los Pokémon de esos huecos, con su probabilidad dentro del método, y `active` si se sabe si está pasando ahora. El grupo del método sin variante es siempre lo que sale ahora mismo, también lo de las variantes activas. Una variante que no cambia nada en ese mapa no se da.
- Un grupo que sale en lugar de otro, como una horda, lleva `rate`: cuántas veces, por cada cien encuentros. Es del grupo, no de sus Pokémon. También lo lleva un cubo de basura, que si no trae un Pokémon trae un objeto. En una horda salen varios a la vez, así que la probabilidad de cada especie es la de las hordas donde está, y entre todas pueden sumar más de 100.
- Un grupo que solo sale un día de la semana lleva `weekday` (0, domingo). Lo que sale siempre con ese método va en otro grupo.
- `all()`, opcional, da los de todos los mapas donde sale alguno (`WildArea`), o null si no se pueden leer. No es lo de ahora, sino lo que puede salir: la hierba que cambia con la franja da un grupo por franja (`period`), las variantes no dicen si están pasando, y los Pokémon del día son todos los que pueden tocar, cada uno con su probabilidad el día que toca. Es asíncrono, porque sale de la ROM, y se lee una sola vez, al pedirlo.
- `WildPeriod`, `WildMethod` y `WildVariant` son listas cerradas que crecen con cada juego. Quien las enseñe tiene un nombre genérico para lo que no conozca.
- El nombre del sitio no va aquí: ya lo da `GAME_TEXT.place` con el mapa de `POSITION`.
- **HG/SS** la saca de la tabla que el juego tiene cargada del mapa actual (`EncounterData` en `field → events + 0x920`, la misma de los salvajes en pareja, ADR 0050), con el código del mapa encontrado por su huella: sin datos por versión. La franja sigue la regla del juego (`GF_RTC_GetTimeOfDay`) con la hora de la consola, la de `Emulator.clockHour` (ADR 0026), que puede ser la elegida en la app. Los objetos salen de los datos de especie de la ROM.
- **Platino y Diamante** la sacan del mismo sitio, con otra forma de tabla (`wildTable: 'sinnoh'`): una lista de hierba en la que la hora cambia dos huecos, el enjambre otros dos y el Pokéradar cuatro, y cada caña con sus probabilidades. Qué enjambre hay hoy y los Pokémon del día (Jardín Trofeo y Gran Pantano) se leen de la partida y de unas listas de la ROM (`wildSpecial` en los datos de su programa). Si eso no se puede leer, se da la tabla sin ellos.
- **`all()` en los cinco juegos** lee las tablas de la ROM (`archives.encounters`, distinto en cada edición) con los mismos lectores que `here()`: tienen la misma forma que la cargada. Qué tabla es la de cada mapa lo dice su cabecera, en la tabla de cabeceras que ya se encuentra por su huella para el nombre del sitio (ADR 0042).
- **Blanco y Negro** lo sacan todo de la ROM, también `here()`: cada mapa dice en la tabla de zonas cuál es la suya, y un archivo trae una tabla o cuatro, una por estación. La que el juego tiene cargada es solo la de ahora, y no dice si cambia. La estación se lee de la memoria: el juego la guarda y solo la pone al día en algunos cambios de mapa, así que el reloj de la consola no la dice. Tienen métodos propios: la hierba oscura (`dark-grass`), lo que se mueve al andar, que según el sitio es hierba, polvo o una sombra (`shaking-grass`, `dust-cloud`, `bridge-shadow`), y las ondas del agua (`rippling-surf`, `rippling-rod`). El objeto más raro de cada especie solo sale en la hierba oscura. Los enjambres son una lista fija en cada edición (`outbreaks` de su versión), y cuál toca hoy está en la partida.
- **X e Y** lo sacan de la ROM, también `here()`: la tabla va dentro del archivo de cada mapa. Tienen métodos propios: las flores de cada color (`yellow-flowers`, `purple-flowers`, `red-flowers`), el terreno difícil (`rough-terrain`) y las hordas (`horde`). El terreno difícil es hierba alta, pantano, arena o nieve según el mapa, y es un solo método porque ningún mapa tiene más de uno. Fuera de esa tabla están los que acechan en un arbusto (`bush`), en el techo (`ceiling`) o en el cielo (`sky-shadow`), cuya lista dice cada personaje del mapa, y los de los cubos de basura (`trash-can`), copiados del código. El Safari Amistad no se da: depende de los amigos registrados en la consola. Las cuevas son `grass`, como en los demás juegos.
- Solo lectura: no escribe en la memoria ni llama al juego, así que no toca la partida.

## Alternativas consideradas

- **Leer también de la ROM los del mapa actual en la 4.ª generación**: allí la tabla cargada basta, no espera a ninguna lectura y es la que usa el juego. La ROM se deja para `all()`.
- **Calcular la estación con el mes de la consola**: es como la calcula el juego, pero la suya se queda atrás hasta que la pone al día.
- **Que la capacidad busque (`find(especie)`)**: buscar por nombre pide los nombres de especies y objetos en el idioma de quien juega, que son cosa del panel. Con todos los mapas en la interfaz, además, los resultados salen según se escribe.
- **Que la capacidad dé la hora y el panel elija la lista**: obligaría al panel a saber cómo divide el día cada juego.
- **Separar las tres hordas de un mapa en tres grupos**: casi siempre serían tres listas de una sola especie, y no se vería de un vistazo cuál es más probable.
- **Que el enjambre o el Pokéradar sean métodos nuevos**: todos son de hierba, y no se vería a qué método cambian ni qué huecos.
- **Los Pokémon de los cartuchos de GBA de Platino**: la tabla los trae, pero la app no permite poner un cartucho, así que nunca saldrían, y serían hasta cinco grupos más por mapa.
- **Meter el nombre del sitio en `WildHere`**: duplicaría `GAME_TEXT.place`.

## Consecuencias

El panel sirve para cualquier motor que ofrezca la capacidad. Un juego con métodos o momentos nuevos amplía las listas (y el panel sus nombres), sin cambiar el resto. En Sinnoh no salen Feebas ni los árboles con miel, que no están en la tabla. En HG/SS, los enjambres, los sonidos de la radio y los Pokémon de Golpe Cabeza no salen, porque la tabla cargada no los trae o el juego los decide aparte. En Blanco no salen los del Bosque Blanco, que dependen de quién vive allí y no están en las tablas, ni en ninguno de los dos los legendarios errantes. En X e Y no salen los de arbustos, sombras o cubos de basura, ni el Safari Amistad. Al buscador le pasa lo mismo, y tampoco mira la Zona Safari de HG/SS: una especie que solo salga así (Heracross) no da resultados, y el panel lo avisa.
