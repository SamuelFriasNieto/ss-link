# 0047. Dificultad e igualación de niveles en pareja

- Fecha: 2026-12-19

## Contexto

Las decisiones de #52, #65 y #75 dejan los ajustes en manos de ambos jugadores.
Cuando el retado prepara al contrario, su juego aún desconoce el equipo del compañero.
Los resúmenes de amigos se actualizan por otro canal y pueden estar atrasados.

## Decisión

Se mantiene lo descrito en 0031 con las ampliaciones de 0033 y 0043.
El mensaje `state` de `friend-panel.duo` y el registro local de la pareja admiten
`settings` con `difficulty` (Normal, Hard o Harder), `bosses` y `trainers`
(null o entero de −50 a 50), y `at` en milisegundos. Por defecto se usa Normal
y ambos desfases valen −2. Una edición reemplaza el conjunto completo.

Solo se acepta la edición de la pareja mutua. Gana la marca mayor. Cada edición
local avanza al menos un milisegundo respecto a la conocida, aunque el reloj vaya
atrasado, hasta el máximo que admite Date. A igualdad se elige el mayor JSON en orden léxico tras normalizar los
campos en orden fijo. Se avisa al otro jugador y se conserva la elección al salir.

En `DUO_BATTLE` (0038), el método opcional `fighterLevel()` indica soporte
y devuelve el máximo de los participantes elegidos. El compañero lo manda
en `here.level` (0039 no cambia, 0057 admite este entero opcional de 1 a 100).
El retado toma una copia en `fightTogether(settings, partnerLevel)`.
El nivel de la pareja es el menor de ambos máximos.

En HG/SS, Platino y Diamante, el retado amplía los equipos en la copia reversible del combate antes
de repartirlos. Los añadidos se crean sin objeto, con IV medios y personalidad
estable por entrenador y hueco. Tras el reparto o el préstamo sube los niveles
hasta el objetivo, como máximo 100, sin cambiar especie. Conserva los movimientos
propios de los originales y recalcula los demás. El premio se calcula antes.
El cartucho queda en manos del juego.

Los añadidos salen de los equipos posteriores del mismo personaje. Un jefe cuyos otros equipos llevan las mismas
especies (en Platino, el Alto Mando, Cintia y Saturno), o que no tiene otros (en Diamante, los líderes, el Alto Mando y
Cintia), no gana ninguno: solo se ajustan sus niveles.

En Blanco y Negro la regla es la misma (`games/bw/difficulty.ts`): ganan Pokémon Cheren, Bel, N y, en la revancha, el Alto Mando;
los líderes, Ghechis, Mirto y Cintia solo tienen un equipo. Reshiram y Zekrom nunca salen de más. El premio de antes de subir lo
manda el juego del compañero, que no sube a los rivales (`OURS.prize`).

En X e Y (`duo-battle/difficulty.ts` de `pokemon-gen6`), además del rival, los amigos y el Team Flare, ganan Pokémon Corelia, Amaro
y Lem, de los equipos que llevan en el Castillo de Batalla. Los demás líderes, el Alto Mando y Dianta llevan allí las mismas
especies: solo se ajustan sus niveles. Los rivales los sube el juego del retado, que es el que manda los equipos al otro. El
premio no viaja: cada juego calcula el suyo, y al del retado se le baja lo que lo multiplica (`SETUP.prizeTimes`) para que
quede el de antes de subir.

En Esmeralda (`duo-battle/difficulty.ts` de `pokemon-gen3`) ganan Pokémon los ocho líderes, de sus equipos de revancha del PokéNav;
el rival y Blasco, de los suyos posteriores, y Silvina, Magno y Tatiano. El Alto Mando, Plubio, Máximo, Matías y Aquiles solo
tienen un equipo: se ajustan sus niveles. El premio de la pareja es el de antes de subir.

### A solas (#119)

Los mismos ajustes valen para los combates de entrenador que acaban a solas, con o sin pareja. `DUO_BATTLE` tiene el
método opcional `soloSettings(settings | null)`, que quien la usa llama en cada fotograma: con pareja, los ajustes
compartidos; sin ella, los del jugador; null, el juego tal cual. Si cambian algo (Hard o Harder, o algún desfase que no
sea null), el motor retiene los combates de entrenador también sin pareja, y `fightAlone()`, sin cambiar de firma, los
aplica antes de soltarlo. Así, todo camino que acaba a solas (la pareja dice que no, no contesta, está ocupada o no hay
pareja) recibe la dificultad sin tocarlo.

En HG/SS, Platino, Diamante, Blanco y Negro, X e Y y Esmeralda, `asAlone` amplía en la copia reversible del combate (hasta 6 con un entrenador, 3 por equipo con dos) y sube
los niveles al más alto del equipo, sin huevos, más el desfase. No reparte ni conecta. Ante un fallo, el combate vuelve a
como estaba y se pelea como en el juego. Los combates con acompañante, los salvajes y la Torre Batalla quedan como en el
juego. El premio lo calcula el juego con el nivel del último Pokémon del entrenador, así que a solas se gana más: se
acepta para no cambiar su código de pago.

## Alternativas consideradas

- Rellenar con una lista fija a los jefes sin especies nuevas: otra clase de fuente para pocos combates.
- Usar el último resumen del panel podría contar un Pokémon que no ha entrado.
- Reenviar cada edición como un aviso perdería los cambios hechos sin conexión.
- A solas, una capacidad y una funcionalidad de dificultad aparte: tendría que conocer los ajustes de la pareja, que viven
  en Amigos, y dos caminos cambiarían el mismo combate retenido.
- A solas, pasar los ajustes en `fightAlone(settings)`: no basta, porque sin pareja hay que saber antes si retener.
- Mantener el premio original a solas: obligaría a cambiar el código de pago del juego.

## Consecuencias

Se mantienen los canales y la versión 1. Una app anterior ignora los campos nuevos.
Sin nivel del compañero se omite la igualación. Sin el método opcional se ocultan
los controles. Dos ediciones sin conexión dependen del reloj de cada PC.
