# 0047. Dificultad e igualación de niveles en pareja

- Estado: Propuesto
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
en `here.level` (0039 no cambia, 0040 admite este entero opcional de 1 a 100).
El retado toma una copia en `fightTogether(settings, partnerLevel)`.
El nivel de la pareja es el menor de ambos máximos.

En HG/SS, el retado amplía los equipos en la copia reversible del combate antes
de repartirlos. Los añadidos se crean sin objeto, con IV medios y personalidad
estable por entrenador y hueco. Tras el reparto o el préstamo sube los niveles
hasta el objetivo, como máximo 100, sin cambiar especie. Conserva los movimientos
propios de los originales y recalcula los demás. El premio se calcula antes.
El cartucho queda en manos del juego.

## Alternativas consideradas

- Usar el último resumen del panel podría contar un Pokémon que no ha entrado.
- Reenviar cada edición como un aviso perdería los cambios hechos sin conexión.

## Consecuencias

Se mantienen los canales y la versión 1. Una app anterior ignora los campos nuevos.
Sin nivel del compañero se omite la igualación. Sin el método opcional se ocultan
los controles. Dos ediciones sin conexión dependen del reloj de cada PC.
