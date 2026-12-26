# Salvajes en pareja en Blanco y Negro: qué hace falta

Investigación de #352, parte 1. Sigue a `bw-combates.md` (rama `research/issue-351`) y a los combates en pareja que ya tiene el motor (`packages/engines/pokemon-gen5/src/duo-battle/`, ADR 0038). El prototipo es `tools/research/bw-link-battle.ts`, con `--caso=salvaje`.

**Conclusión: se puede, con el conector que ya hay y pocos añadidos.** El juego sabe hacer un combate de dos consolas contra dos salvajes: entra, lo anuncia («¡Un Lillipup y un Patrat salvajes!»), deja huir, abre la bolsa y captura. Lo que no sabe es darle el capturado a la otra consola.

Las direcciones son de Blanco y Negro en español y valen para los dos; en el motor irán por huella, como las demás.

## Retener el encuentro

- Todo salvaje pasa por `0x0216E778 (juego, mapa, preparación, 0 andando | 1 de guion, entrada)`, que crea un evento con la función `0x0216E63D` (escrita en `0x0216E7C4`, trozo 10). Datos del evento: `+0x00` juego, `+0x04` preparación, `+0x08` si es de guion.
- Se retiene como el de entrenador: se cambia esa función por una que conteste 0. El juego se queda en el mapa, con el salvaje ya creado en la preparación (`+0x28`), y sigue al devolverle la suya.
- El evento crea dentro otro, el del combate (`0x0216EB49`, el mismo que usan los entrenadores), y atiende la vuelta: la derrota y el Centro Pokémon son los suyos.
- Quien no se ha topado con nadie crea el mismo evento con `0x0216E778`, desde el mapa libre.

## Montarlo

1. Vaciar la preparación, guardando antes la escena (`+0x08`, 16 bytes), la música (`+0x18`) y el salvaje.
2. `fillDuo` (`0x02013810`), con los dos entrenadores a 0: crea los equipos y las fichas vacíos.
3. **Un salvaje en cada equipo de enfrente** (`+0x28` y `+0x30`), con su cuenta a 1. Uno nuevo se crea con `0x02017588` en Blanco y `0x0201756C` en Negro (sitio, especie, nivel…).
4. Tipo 0 (salvaje) en `+0x00`.

Dos cosas que no valen:

- **Un solo salvaje**: el juego se queda en blanco al entrar. Tiene que haber dos.
- **Los dos en un equipo** (puestos 0, 1, 2, 1, como contra un entrenador solo): al caer uno, el juego saca otra vez al que queda («¡Entrenador saca a Wobbuffet!»), hay dos iguales y se captura al que no es.

## Cómo acaba

| Final | Puesto 0 | Puesto 2 |
| --- | --- | --- |
| Ganar | 1 | 1 |
| Huir, cualquiera de los dos | 3 | 3 |
| Perder | 0 | **1**: hay que pasarle la derrota, como ya hace `untilBack` |
| Capturar, cualquiera de los dos | 5 | **1**: hay que pasarle el final |

## Capturar

Sin tocar nada:

- La bolsa se abre en las dos consolas, y cada una gasta solo las Balls que lanza ella.
- Con los dos salvajes en pie la Ball se acepta: va al del puesto 1, y si lo captura **acaba el combate**, aunque quede el otro. La regla del juego («¡No se puede apuntar cuando hay dos Pokémon!») cuenta los de un solo equipo, y aquí cada uno tiene el suyo.
- Si los dos lanzan una en el mismo turno, cuenta la primera que captura; la otra no se gasta.

Lo que falta, en el puesto 0, son tres llamadas del trozo 93 que se desvían:

| Dónde | Llama a | Para qué |
| --- | --- | --- |
| `0x021CB7A2` | `0x021B9050 (combate, puesto, objeto)` | apuntar el puesto de quien lanza la última Ball |
| `0x021BADD6` | `0x021B90E0 (combate, puesto en el campo)` | apuntar a quién se captura: 1 o 3 |
| `0x021BA3BE` | `0x021B9024 (combate, puesto propio, 0)` | devolver en `+0x28` el equipo del capturado. Sin esto es siempre el del puesto 1: se captura a uno y llega el otro, debilitado |

Después, en la espera que ya existe antes de la pantalla de después (`settling`, paso 4 del evento del combate):

- Lanzó el puesto 0: nada. Su juego hace lo demás.
- Lanzó el puesto 2: se le mandan los 220 bytes del capturado (del equipo `+0x28`) y su hueco. En el suyo se escriben el Pokémon, el hueco (`+0x90`) y el resultado 5; en el del puesto 0, el resultado 1.

La pantalla de después (trozo 92, `0x021B95D5`) hace el resto en la partida de cada uno: apunta al capturado en la Pokédex, pregunta el mote, le pone el entrenador y lo guarda en el equipo. Antes no sirve: el juego vuelve a escribir el final al cerrar el combate. Tampoco después: ya lo ha mirado.

## Por decidir

- **Con los dos en pie, ¿se deja lanzar la Ball?** Sin tocar nada, captura al primero y acaba. La otra opción es la regla del juego: esperar a que quede uno.
- **El texto**: «Los datos de… se han registrado en la Pokédex» sale en las dos consolas, según la Pokédex del puesto 0, aunque solo lo registre quien lo captura.
- **De dónde sale el segundo salvaje**: uno de la misma tabla (`0x021A9678`) u otro.
- **La hierba oscura** trae ya dos salvajes, en un solo equipo: habría que pasar el segundo a `+0x30`, o dejarlos a solas.

## Cómo se ha comprobado

Dos procesos, uno por juego. Lo escrito se leyó de la partida al volver al mapa: equipo, objetos, capturados y vistos.

| Caso | Blanco (0) y Blanco | Blanco (0) y Negro | Negro (0) y Blanco |
| --- | --- | --- | --- |
| Ganar, con experiencia para los dos | sí | sí, con encuentro real | |
| Huir | cada uno | | el puesto 2, con encuentro real |
| Perder los dos | | sí: el puesto 0 vuelve a casa | |
| Captura el puesto 0 | al del puesto 3 | | |
| Captura el puesto 2 | encuentro real, con los dos en pie | al del puesto 1 y al del 3 | encuentro real, con los dos en pie |
| Los dos lanzan a la vez | sí | | |

Sin comprobar: la derrota pasada al puesto 2, la caja con el equipo lleno, la hierba oscura, la pesca, Surf y lo que se mueve (pasan por el mismo evento, según el código), los salvajes de guion, que se corte la conexión y la red de verdad.
