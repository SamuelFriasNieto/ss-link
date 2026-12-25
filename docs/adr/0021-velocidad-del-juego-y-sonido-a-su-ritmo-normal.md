# 0021. Velocidad del juego y sonido a su ritmo normal

- Fecha: 2026-12-12
- Precisado por 0023: el ritmo lo marca la pantalla, la velocidad que se mantiene va de medio en medio y las ondas cuadradas se tocan de otra forma.
- Precisado por 0027: la velocidad solo baja cuando el juego no llega a la elegida.

## Contexto

La barra del emulador deja jugar entre 0,5× y 5×, y el usuario quiere que la música y los efectos suenen a 1× aunque el juego vaya acelerado. El núcleo libretro solo da el sonido ya mezclado, a la velocidad del juego.

Además, las funcionalidades cuentan fotogramas para saber cuándo leer y cuándo mandar datos a la sala: a 5×, mandarían cinco veces más mensajes al servidor.

## Decisión

**Velocidad.** El anfitrión del motor decide cuántos fotogramas emular (mensaje `playback`, solo con las velocidades de `SPEEDS`). Si el PC no llega a la elegida, baja a una algo menor que pueda mantener: ir estable importa más que ir al máximo, porque el sonido la sigue. Para que el PC llegue, el adaptador libretro acepta las opciones que anuncia el núcleo: al rechazarlas, melonDS DS arrancaba sin JIT.

**El evento `frame` significa «el juego ha avanzado».** No pasa del ritmo normal de la consola aunque se emulen más fotogramas. Las funcionalidades no saben que existe la velocidad. El guardado de la partida va por reloj, cada 5 segundos.

**Sonido.** El sistema puede ofrecer `soundPacing(rom)`: los cambios que hay que hacer a la copia en memoria de la ROM (nunca al archivo) y qué escribir en la memoria de la consola para que el sonido vaya N veces más lento que el juego. Acelerado N veces, queda como a 1×. El puerto `Memory` gana `write` para eso.

En DS se apoya en el programa de sonido de Nintendo, que corre en el ARM7 y es común a muchos juegos:

- Se reconoce por la huella de `SND_CalcTimer`, el aviso del compás y la alarma que lo lanza. Si algo falta, sobra o no cuadra, no se toca nada.
- `SND_CalcTimer` se sustituye por una versión más corta que multiplica por el ritmo. En el hueco que deja va el código que ajusta la alarma, así que no se ocupa memoria del juego con código.
- El ritmo es una palabra de la zona compartida de la RAM principal (`0x023FF7F0`). Con 0 vale 1×: la ROM cambiada funciona aunque nadie escriba.
- La ROM se identifica **antes** de cambiarla: su huella es la de siempre.

Si el juego no lo permite, o si el jugador prefiere oír la música acelerada, el motor comprime el sonido en el tiempo sin cambiar el tono.

## Alternativas consideradas

- **Reproducir trozos a 1× y saltarse el resto:** vale para cualquier juego, pero la música suena a cortes y los efectos llegan tarde.
- **Sintetizar la música por nuestra cuenta** desde la ROM: es reescribir el programa de sonido entero y saber, juego a juego, qué suena.
- **Compilar un núcleo propio:** el compás lo marca código del juego, así que no evita el parche, y obliga a mantener una rama de melonDS DS.
- **Que cada funcionalidad tenga en cuenta la velocidad:** todas tendrían que acordarse, también las futuras.

## Consecuencias

- Comprobado con SoulSilver España (`tools/sound`): el parecido con el juego sin tocar es de 0,94 a 0,99 entre 0,5× y 5×; con la música acelerada, 0,16. A 1×, con la ROM preparada, la onda es idéntica a la original. Los gritos también salen con su tono.
- El programa de sonido del SoulSilver inglés es el mismo. El de Platino también, salvo el registro en el que lleva el canal quien pide su tono: se admiten los dos. El de Diamante es de unas herramientas anteriores: tiene las mismas piezas, compiladas de otra manera, y es otra entrada de `DRIVERS` (sus huellas y en qué palabra está cada dato). El código que se pone es el mismo para todos. Comprobado con Diamante España: de 0,94 a 0,95 entre 0,5× y 5×. El de Blanco y Negro es otra: solo cambian el temporizador, que ocupa justo lo que el código nuevo, y el aviso del compás. Comprobado con los dos de España: de 0,95 a 0,98. **Los juegos hechos con otra versión de las herramientas de Nintendo no se reconocerán** hasta añadir su huella en `systems/nds`; mientras, su música va acelerada.
- **Los gritos de Blanco y Negro** no pasan por `SND_CalcTimer`: el juego los pone en un canal con su temporizador ya calculado (#380). Ahí se cambia también esa orden, que multiplica el temporizador por el ritmo. HeartGold, SoulSilver y Platino tienen la misma orden, pero sus gritos son notas del programa y ya van bien: no se toca. Las otras dos vías del juego, cambiar el temporizador de un canal en marcha y tocar por trozos con alarmas, no se frenan: no se han visto en uso.
- Cuando un juego espera a que acabe una melodía, esa espera dura lo mismo que a 1×.
- `Memory.write` no sirve para cambiar código que el juego ya haya ejecutado: el JIT puede tener una copia.
- Con el JIT, las mismas pulsaciones en los mismos fotogramas pueden no dar exactamente la misma pantalla que antes. Los planes de `tools/headless` ajustados al fotograma pueden necesitar retoques.
