# 0065. Capacidad REPEL: un repelente constante que solo cambia datos

- Fecha: 2026-12-24

## Contexto

El jugador quiere poder andar sin que le salgan salvajes, y encenderlo y apagarlo mientras juega (#291). Unas veces quiere que no salga ninguno; otras, lo que hace el Repelente del juego, que evita a los de nivel inferior al primero del equipo.

## Decisión

La familia Pokémon define **`REPEL`**, sin respaldo de familia (ADR 0009), con un solo método: `apply(mode)`, con `off`, `weak` (solo los débiles) o `all`. La funcionalidad `repel` lo llama en cada fotograma, también apagado, y recibe si se puede o por qué no.

Se cambian dos datos, nunca código. Cómo se cuidan es igual en todos los juegos (`GameRepel`, en `repel.ts` de la familia); cada motor dice dónde están:

- **`all`** pone a cero las tasas de lo que sale al andar y al hacer Surf (en Blanco y Negro, también las de la hierba oscura y las de lo que se mueve: la hierba, el polvo, las sombras y las ondas; en X e Y, también las de las flores y el terreno áspero, y con ellas las hordas, que salen de esos encuentros) de la tabla de salvajes que el juego tiene cargada (la de `WILD_ENCOUNTERS`, ADR 0060). No toca la partida. Para devolverlas se leen de la tabla de ese mapa en la ROM, así que vale también con un estado guardado de otra sesión. Solo se devuelven si los niveles de las dos tablas coinciden (en Blanco y Negro, los huecos enteros, y con las de cualquier estación): al cambiar de mapa, la cargada puede ser aún la de otro.
- **`weak`** mantiene en 2 los pasos que le quedan al Repelente en la partida, y la regla del nivel la aplica el juego. Con 1, el paso siguiente sacaría el aviso de que se ha acabado. Un Repelente usado por el jugador se gasta antes. Solo se escribe con el mapa libre, porque el juego podría estar guardando la partida.

En X e Y, los que están al acecho (arbustos, sombras y techos) no salen de la tabla: son personajes del mapa que saltan al ver al jugador. **`all`** les pone a cero lo lejos que ven, y lo suyo se devuelve de su ficha en la ROM.

En Rubí Omega y Zafiro Alfa la cabecera de la tabla no lleva tasas: la probabilidad de cada terreno es la misma en todos los mapas. El juego cuenta los pasos desde que se entra en la hierba, y con una marca puesta los primeros no traen a nadie. **`all`** mantiene esa marca y la cuenta a cero (`grace`), como si se acabara de entrar: es un estado normal del juego, así que al apagarlo no hay nada que devolver. No intentes igualarlo al de X e Y: el juego no mira ahí esos bytes.

En Esmeralda la tabla de salvajes está en la ROM, y no hay ninguna cargada. **`all`** pone a 1 un byte de la RAM que el juego mira antes de buscar un encuentro al andar (`sWildEncountersDisabled` de pret). El juego no lo pone nunca, así que apagado se deja siempre a 0, y no entra en la partida.

Además:

- `WILD_ENCOUNTERS` y los salvajes en pareja leen la tabla con sus tasas de verdad.
- Con `all`, `wildReady` dice que no, como ya hacía con un Repelente: quien lo lleva puesto no se une a los salvajes de su pareja (ADR 0050).
- Cada jugador elige el suyo y no viaja por la sala. No se recuerda de una sesión a otra: quien lo olvidara encendido creería que el juego se ha roto.

## Alternativas consideradas

- **Saltarse el encuentro cuando empieza**, en la función que ya se intercepta para los salvajes en pareja: el salvaje y su combate ya están creados, y habría que deshacerlos.
- **Cambiar el código que decide si hay encuentro**: pide una huella por programa y `writeCode`, para lo mismo que hace un dato.
- **Recordar las tasas sin mirar la ROM**: un estado guardado con `all` puesto dejaría el mapa sin salvajes en otra sesión.
- **Poner muchos pasos de Repelente**: quedarían en la partida guardada. Así quedan 2 como mucho.

## Consecuencias

- Los entrenadores, los legendarios fijos, la pesca, Golpe Cabeza y Golpe Roca siguen igual.
- Si se guarda la partida con `weak` puesto, en el `.sav` quedan 2 pasos de Repelente. Lo mismo al cargar, con el repelente apagado, un estado guardado con él puesto: no se distinguen de los de un Repelente del jugador, así que no se quitan, y a los dos pasos el juego avisa de que se ha acabado.
- En Blanco y Negro, con `weak` siguen saliendo los de la hierba que se mueve, sea cual sea su nivel: el Repelente del juego tampoco los evita. Con `all`, la hierba se sigue moviendo, pero no sale nadie.
- En X e Y, con `weak` siguen saltando los que están al acecho, sea cual sea su nivel, y a las hordas se les aplica la regla del nivel: es lo que hace el Repelente del juego. Con `all`, los arbustos se siguen moviendo, y con Miel tampoco sale nadie.
- En los mapas de relleno (la Zona Safari de HG/SS) la tabla de la ROM no sirve: las tasas se devuelven solo si se quitaron en la misma sesión. Si no, vuelven al salir del mapa y entrar otra vez.
- En Esmeralda, `all` vale también en la Pirámide y el Pike Batalla. `weak`, no: el juego no hace caso ahí al Repelente.
- Otro motor la ofrece si sabe hacer las dos cosas en su juego.
