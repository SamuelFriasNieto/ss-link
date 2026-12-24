# 0065. Capacidad REPEL: un repelente constante que solo cambia datos

- Fecha: 2026-12-24

## Contexto

El jugador quiere poder andar sin que le salgan salvajes, y encenderlo y apagarlo mientras juega (#291). Unas veces quiere que no salga ninguno; otras, lo que hace el Repelente del juego, que evita a los de nivel inferior al primero del equipo.

## Decisión

La familia Pokémon define **`REPEL`**, sin respaldo de familia (ADR 0009), con un solo método: `apply(mode)`, con `off`, `weak` (solo los débiles) o `all`. La funcionalidad `repel` lo llama en cada fotograma, también apagado, y recibe si se puede o por qué no.

En la 4.ª generación (`repel/repel.ts`) se cambian dos datos, nunca código:

- **`all`** pone a cero las tasas de hierba y de Surf de la tabla de salvajes que el juego tiene cargada (la de `WILD_ENCOUNTERS`, ADR 0060). No toca la partida. Para devolverlas se leen de la tabla de ese mapa en la ROM, así que vale también con un estado guardado de otra sesión. Solo se devuelven si los niveles de las dos tablas coinciden: al cambiar de mapa, la cargada puede ser aún la de otro.
- **`weak`** mantiene en 2 los pasos que le quedan al Repelente en la partida, y la regla del nivel la aplica el juego. Con 1, el paso siguiente sacaría el aviso de que se ha acabado. Un Repelente usado por el jugador se gasta antes. Solo se escribe con el mapa libre, porque el juego podría estar guardando la partida.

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
- En los mapas de relleno (la Zona Safari de HG/SS) la tabla de la ROM no sirve: las tasas se devuelven solo si se quitaron en la misma sesión. Si no, vuelven al salir del mapa y entrar otra vez.
- Otro motor la ofrece si sabe hacer las dos cosas en su juego.
