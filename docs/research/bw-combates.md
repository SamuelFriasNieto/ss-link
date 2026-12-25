# Combates en pareja en Blanco y Negro: qué vale de la 4.ª generación

Investigación para la parte 1 del issue #351. Pregunta: ¿vale en Pokémon Blanco y Negro el método del ADR 0038, es decir, usar el modo del propio juego de dos consolas contra dos entrenadores y sustituir sus funciones de comunicación?

**Sí, vale.** Un prototipo lo ha jugado de principio a fin con un Blanco y un Negro, desde un combate de la historia retenido hasta volver los dos al mapa. Solo hay que sustituir **cuatro funciones** (en la 4.ª generación, ocho) y poner un gancho en el bucle principal.

Solo hechos. Lo que no se ha podido comprobar va marcado **[sin confirmar]**.

## Fuentes

| Clave | Qué es |
| --- | --- |
| **[ROM]** | El código de `IRAS` y de `IRBS`, sacado con `tools/research/bw-code.ts` y desensamblado |
| **[JUEGO]** | Dos juegos de verdad con `tools/research/bw-link-battle.ts` y las direcciones de `bw-link.json` (25-12-2026), con partidas fabricadas en la Ruta 1 |
| **[LC]** | El código público de la web de LinkCable y sus guías, descargados el 25-12-2026. Se han leído como datos: no se ha ejecutado ni copiado nada |
| **[DEC]** | [squiddonaut/pokeblack](https://github.com/squiddonaut/pokeblack), commit `67d91a78` (Black de EE. UU.: en el trozo 93, las direcciones de España más `0x40`) |

## Qué se ha probado en el juego

Entrenadores 56 (Cheren) y 498 (Bel), que se eligieron por tener equipos cortos.

| Caso | Juegos | Resultado |
| --- | --- | --- |
| Ganar | Blanco + Blanco y Blanco + Negro | Los dos ven el mismo combate y vuelven al mapa |
| Combate de la historia, retenido y convertido | Blanco (retado) + Negro | Igual. El evento estuvo retenido 180 fotogramas sin problemas |
| Perder | Blanco + Negro | El que decide el combate pierde y va a casa a curarse. **El otro no se entera** y sigue en el mapa con su equipo debilitado |
| Un entrenador solo, con su equipo repartido entre los dos lados | Blanco + Negro | Se pelea hasta la última frase. El texto dice «Entrenador Cheren quiere luchar. Entrenador Cheren, también». No se miró la vuelta al mapa de este caso |
| Cortar la conexión a medias | Blanco + Negro | El combate se cierra solo en los dos juegos, que lo tratan como una derrota |

No se ha probado:
- elegir a quién sacar cuando cae uno y quedan más: la prueba se quedó parada en ese menú, porque pulsaba siempre A sobre el debilitado;
- un entrenador con relevo repartido, los acompañantes de la historia, los salvajes ni los combates triples y rotatorios;
- otros idiomas, el retraso de una red de verdad ni la velocidad acelerada;
- que la partida quede bien escrita al guardar después.

## Cómo lo hace LinkCable

- Usa el mismo modo del juego y sustituye las mismas cuatro funciones. [LC]
- **«Match levels» no responde a un límite técnico.** Baja los Pokémon de la pareja más fuerte al nivel de la otra y no da experiencia. Salió así el 27-11-2026, y desde el 30-11 se puede quitar: cada uno pelea entonces a su nivel y los dos ganan experiencia. [LC] El juego admite equipos de niveles distintos sin tocar nada. [JUEGO]
- **La experiencia la calcula aparte:** deshace la que da el juego en el combate y reparte la suya al acabar, con la fórmula de la 5.ª generación. [LC]
- Con un entrenador solo no reparte su equipo: cambia el código del combate para que haya tres participantes y uno lleve los dos sitios. Es otra forma de hacerlo; repartir el equipo, como en la 4.ª generación, también funciona. [LC] [JUEGO]
- Si alguien se va, el que decide el combate sigue, y la app contesta por el que falta. [LC]

## El conector

Direcciones de Blanco y, si cambia, de Negro. Sirven para encontrar las huellas, no para escribirlas en el motor (ADR 0008).

| Función | Blanco | Negro | Qué se pone |
| --- | --- | --- | --- |
| Mandar a todos `(red, orden, tamaño, datos)` | `0x0203D390` | `0x0203D378` | A una cola |
| Mandar a uno `(red, a quién, orden, tamaño, datos…)` | `0x0203D3E0` | `0x0203D3C8` | A la misma cola. `0xFF` es a todos |
| Qué consola soy | `0x020395D4` | `0x020395BC` | 0 o 1 |
| Cuántas hay | `0x020399D4` | `0x020399BC` | 2 |

- **Las cuatro son ARM, no Thumb.** Están en el ARM9 y se cambian con `writeCode` (ADR 0037).
- **El gancho:** el bucle principal (`0x020052EC`) llama en `0x020052F6` a la red del juego (`0x0200F734`), también durante el combate. Ahí se pone nuestro código, que llama primero a la original y después entrega lo recibido. Cabe en un `bl` hasta la memoria libre.
- **Lo que manda uno a todos también le llega a él mismo.** Sin eso, el combate no avanza.
- **Entregar:** la tabla de `0x021F0384` (trozo 93) tiene, para cada orden desde la 256, qué hacer con lo recibido y dónde dejarlo. Es idéntica en las dos ROMs. Hay que esperar a que el trozo esté cargado y `0x021F3B48` tenga valor.
- **Esperarse:** el juego apunta en `+0x46` de la red el punto al que ha llegado y espera a verlo en `+0x44`. Basta con copiarlo cuando los dos juegos han llegado al mismo.
- Al acabar, el trozo 93 se descarga pero sus datos siguen en la memoria: que estén no quiere decir que haya combate.

| Orden | Bytes | Qué lleva |
| --- | --- | --- |
| 256 | 4 | La versión y el papel de cada uno |
| 257 | 32 | Las reglas; solo la manda quien decide |
| 258 | 1332 | El equipo de cada uno |
| 259 | 4 | La voz de Chatot |
| 260 | 1336 | Los equipos de los rivales, de quien decide |
| 261 | 32 | La ficha de cada jugador |
| 262 | 108 | Los datos de los rivales, de quien decide |
| 263 | variable | Lo que tiene que hacer cada juego, de quien decide |
| 264 | variable | La respuesta |

La consola 0 decide el combate y manda los equipos de los rivales, así que no hay que mandarlos aparte. Un combate de dos contra dos llevó unas 35 rondas de las órdenes 263 y 264.

## Preparar el combate y volver al mapa

| Función (igual en las dos) | Dónde |
| --- | --- |
| Crear la preparación `(montón)` | `0x02013090` |
| Vaciarla, para volver a llenarla | `0x020130DC` |
| **Dos consolas contra dos entrenadores** `(preparación, partida, red, 1, puesto, entrenador A, entrenador B, montón)` | `0x02013810` |
| La grabación, que este modo necesita | `0x02013980` |
| Evento de combate con un entrenador `(juego, mapa, regla, 0, entrenador A, entrenador B, marcas)` | `0x0216E7C8` (trozo 10) |
| Evento de combate con una preparación ya hecha | `0x0216E87C` (trozo 10) |
| Lo que hacen todos esos eventos, por pasos | `0x0216EB48` (trozo 10) |

- El puesto es 0 para quien decide y 2 para el compañero; los rivales son el 1 y el 3.
- **Dónde retener:** los guiones crean el combate de entrenador en `0x0216E7C8`, con dos sitios que la llaman (trozo 21: `0x021AEAE4` y `0x021AEB58`). El evento tiene su función en `+4`, su paso en `+8` y sus datos en `+0xC`; en ellos, `+8` es la preparación. En el prototipo se retiene cambiando esa función por una que contesta «aún no».
- **Convertir:** se guardan el escenario (`+8`, 16 bytes) y la música (`+0x18`, 4 bytes), se vacía la preparación, se llena para dos consolas y se devuelven los dos.
- **El cierre:** al acabar el combate el juego copia a la partida el equipo de la preparación (`0x0216EFA0`), justo antes de volver al mapa. Es el sitio para lo que el ADR 0038 llama «el cierre». Cada juego copia solo su equipo, con sus PS.
- **El resultado** está en `+0x8C` de la preparación: 1 ganar, 0 perder, 6 conexión cortada. Empieza en 1. Al perder, solo cambia en quien decide. **Hay que ponerlo en el otro**, como en la 4.ª generación. La preparación se libera con el evento: después ya no se puede leer.
- Si se corta la conexión se ponen a 1 los avisos `+44` y `+92` de `0x0214613C`. Para que no cuente como derrota habrá que cambiar el resultado antes del cierre **[sin confirmar]**.

## La experiencia

- **A diferencia de la 4.ª generación, en este modo el juego sí da experiencia, pero mal.** Solo se la da al jugador de la consola que decide. La parte del compañero se pierde. [ROM] [JUEGO]
- **El otro juego apunta una cantidad que no le toca:** en todas las pruebas en que cayeron los cuatro rivales, quien decide ganó 212 puntos y el otro 25, lo del primer debilitado. LinkCable cambia ese sitio para que no apunte nada (`0x021D2A48`). Por qué son justo 25, **[sin confirmar]**.
- **Dónde se calcula** (trozo 93, solo en quien decide): `0x021C51C0` recorre los debilitados, `0x021C52C8` elige el equipo de su jugador, `0x021CB294` hace la cuenta y `0x021C5310` la manda. **Dónde se aplica**, en cada juego: `0x021D29E0`.
- El tope del nivel 100 se comprueba en `0x021C5344`.
- **La fórmula**, contrastada con lo que enseñó el juego (25, 17, 70 y 100 puntos): `base × nivel / 5`, por 1,5 si es de un entrenador, entre los que se han enfrentado a él **contando al compañero**, por `((2 × nivel + 10) / (nivel + el nuestro + 10))^2,5`, más 1. Y por 1,7 si el Pokémon viene de un juego en otro idioma, como los de la prueba. Salen 25, 17, 69 y 100: la diferencia de uno es del redondeo.
- Lo más sencillo es lo de la 4.ª generación: que no cuente la del juego y repartirla al acabar, en los dos. El reparto a solas (parte 2 del issue) no se ha mirado.

## Los equipos de entrenador

Comprobado en los 616 de cada ROM con `tools/research/bw-trainers.ts`: cuadran todos los tamaños, especies y niveles, y los totales son los mismos en las dos.

**`a/0/9/2`**, 20 bytes por entrenador (el 0, vacío, 16):

| Byte | Qué es |
| --- | --- |
| 0 | Bit 0: sus Pokémon llevan movimientos propios. Bit 1: llevan objeto |
| 1 | La clase de entrenador |
| 2 | El combate: 0 individual (575), 1 doble (26), 2 triple (7), 3 rotatorio (8) |
| 3 | Cuántos Pokémon lleva |

**`a/0/9/3`**, sus Pokémon seguidos, con relleno hasta un múltiplo de cuatro. Cada uno ocupa 8 bytes, más 2 con objeto y 8 con movimientos:

| Byte | Qué es |
| --- | --- |
| 0 | Su calidad (los IV) |
| 1 | Marcas del sexo y la habilidad **[sin confirmar]** |
| 2 | El nivel (2 bytes) |
| 4 | La especie (2 bytes) |
| 6 | La forma (2 bytes) |

De los 616, 547 no llevan ni objetos ni movimientos propios, 42 llevan solo movimientos, 20 solo objetos y 7 las dos cosas.

## Las huellas

Con las llamadas (`bl`) sin fijar, aparecen una sola vez en cada ROM las de todas las funciones del conector y de la preparación, y las de leer y cambiar un dato de un Pokémon y recalcularlo. Dos necesitan cuidado:

- **Experiencia de un nivel** (`0x020185A0` | `0x02018584`): vale si tampoco se fijan las dos llamadas de dentro.
- **Aprender un movimiento** (`0x020180B0` | `0x02018094`): hay otra casi igual detrás. Se distingue con 112 bytes y sin fijar la constante de `+100`, que cambia entre Blanco y Negro.

## Diferencias con la 4.ª generación

| | 4.ª generación (ADR 0038) | Blanco y Negro |
| --- | --- | --- |
| Funciones sustituidas | Ocho | Cuatro, en ARM, más el gancho del bucle principal |
| Equipos de los rivales | — | Los manda el juego de quien decide |
| Experiencia en este modo | Ninguna | La del que decide, y una cantidad falsa en el otro |
| Quien no decide, al perder | Se entera por el juego | No se entera |
| Un entrenador solo | Equipo repartido | También vale; el relevo entre lados, **[sin confirmar]** |
