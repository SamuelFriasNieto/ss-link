# 0027. El juego acelerado mantiene la velocidad elegida

- Fecha: 2026-12-13
- Precisado por 0032: el núcleo propio también deja de dibujar el 2D de los fotogramas que no se ven.

## Contexto

Con 4× elegido, el juego bajaba solo a 3× o menos mientras se jugaba, aunque el PC pudiera con 4×. El usuario lo compara con LinkCable, donde la velocidad no cambia. Medido en la app con un Ryzen 5 5600X, una pantalla de 170 Hz y SoulSilver España en Pueblo Primavera (a 4× hay 4,18 ms por fotograma):

- **Los dos hilos del núcleo compartían a ratos un núcleo físico.** melonDS usa uno para la consola y otro para dibujar el 3D. Según dónde los pusiera Windows, la misma escena costaba 2,5 ms o 3,5 ms por fotograma, en tramos de varios segundos.
- **Se preparaban imágenes que nadie ve.** El adaptador copiaba y convertía la de cada fotograma (0,34 ms), y a la ventana se le mandaban hasta 170 por segundo (0,4 ms cada una).
- **La velocidad bajaba antes de tiempo.** El regulador la predecía con lo que costaba cada fotograma, con un 10 % de margen para bajar y otro 8 % para subir: para quedarse en 4× había que dar para 4,3×, y para volver, para 4,8×. Además, al acelerar usaba lo medido a 1×, cuando el procesador va más despacio. Se quedaba en 3× con el motor parado un tercio del tiempo.

## Decisión

- **Los hilos del motor se reparten entre núcleos físicos.** `separateCoreThreads` (`adapter-libretro-desktop`) pide a Windows, con sus *CPU Sets*, que el proceso del motor use un solo procesador lógico de cada núcleo. Se llama una vez, al arrancar el motor. Si el PC no tiene núcleos con dos hilos, o Windows no lo permite, no cambia nada.
- **`Emulator.runFrame` gana `draw?: boolean`.** Con `false`, el juego avanza igual, y el adaptador puede no preparar la imagen ni avisar a `onVideo`; `LibretroEmulator` no lo hace. El anfitrión solo dibuja el último fotograma de cada tanda, y solo si la ventana puede recibirlo o si el refresco siguiente puede no traer ninguno.
- **Entre dos imágenes pasan al menos 8 ms de pantalla:** a 170 Hz va una cada dos refrescos (85 por segundo). A 1× no cambia nada: todos los fotogramas se ven.
- **La velocidad solo baja cuando el juego no llega.** `SpeedGovernor` mira cada medio segundo si ha ido a la velocidad pedida. Con tres medidas malas seguidas baja a la mayor que sí da, según la mejor de las tres: un tirón de medio segundo puede tocar dos, y no dice lo que aguanta el PC. Vuelve a subir tras 1 segundo bueno si cabe, y si no aguanta espera el doble antes de repetir, hasta 16 segundos. La velocidad que se elige se prueba siempre.
- **Baja de medio en medio, y como mucho 1× de una vez.** Bajar más de lo necesario es un círculo vicioso: cada imagen cuesta lo mismo aunque el juego vaya más lento, así que el PC da menos de sí. Con el PC cargado, un juego que iba a 2,9× con 3,5× elegido bajaba a 2×, ahí daba 1,8×, y el redondeo a entera lo dejaba en 1×.
- **Los refrescos no hacen cola.** Si el motor lleva más de 100 ms de retraso con la pantalla, ese tiempo se pierde en vez de recuperarse: si no, sin el margen de antes, los controles responderían tarde.

Precisa los ADR 0021 (velocidad del juego) y 0023: cambia cuándo se baja y se sube, y la velocidad que se mantiene ya no es entera.

## Alternativas consideradas

- **Cambiar al núcleo de LinkCable,** un DeSmuME modificado que se salta también el dibujo del 3D en los fotogramas que no se ven. Es GPL-2.0 o posterior, así que se podría. Se descarta por ahora: el núcleo actual da para unas 6,6× en la escena medida, así que no era lo que frenaba. El cambio obligaría a compilar y mantener un emulador propio, y a rehacer el sonido a 1× (ADR 0021) y la hora (ADR 0026). Los estados de guardado (ADR 0025) que ya tienen los jugadores no servirían. LinkCable también baja a una velocidad entera cuando el PC no llega. No se ha podido comparar la velocidad de los dos. Si algún día hace falta llamar a funciones del juego, como hace LinkCable, habría que volver a mirarlo; cabría como otro adaptador de `Emulator`.
- **Fijar los hilos con la afinidad del proceso:** con el PC tranquilo da lo mismo, pero es una obligación para Windows y no una preferencia. Con el PC cargado, los resultados fueron muy irregulares.
- **Subir la prioridad del proceso:** no se notó ninguna mejora.
- **Bajar solo a velocidades enteras,** para que cada imagen avance lo mismo: era lo que había. A 60 Hz, con 2,5× unas imágenes avanzan 2 fotogramas y otras 3, pero siempre alternas, como al elegir 2,5×. Se nota mucho menos que caer de 2× a 1×.
- **Solo quitar margen al regulador:** seguiría bajando cada vez que los dos hilos coincidieran.
- **Opciones del núcleo:** las que más pesan (JIT, memoria rápida y dibujo en otro hilo) ya vienen activadas.

## Consecuencias

- Mismo recorrido de 45 segundos a 4×, antes y después, con otros programas ocupando hilos del procesador al 70 %:

  | Hilos ocupados | Velocidad media antes | Después |
  |---|---|---|
  | Ninguno | 3,96× (en otras pasadas, más de 20 s seguidos a 3×) | 4,00×, sin cambios |
  | 4 | 3,00× | 4,00×, sin cambios |
  | 8 | 3,00× | de 3,5 a 3,6× |
  | 12 (todos) | 2,04× | de 3,0 a 3,5× |

  Con el PC muy cargado, cada pasada da una cosa: son dos de cada. A 5×, con el PC tranquilo, se mantiene todo el recorrido; antes, en una prueba más corta, se quedaba en 4×.
- Bajar de medio en medio, medido en la app con un Ryzen 5 3600, HeartGold a 3,5× y otros programas ocupando 11 de los 12 hilos durante 13 s: bajando a enteras, de 9 a 10 s a 1× (media de 1,3×); así, de 0 a 1,5 s a 1× (media de 1,5 a 2,1×).
- **Sigue pudiendo bajar** si el PC de verdad no llega, y la app lo dice junto al icono de opciones. Antes de bajar, el juego va alrededor de un segundo y medio por debajo de lo elegido (más si el PC se carga de golpe: otro segundo y medio por cada paso de 1×) y el sonido puede tener huecos.
- Un PC que se quede justo entre el 97 % y el 100 % de la velocidad no baja, y los controles le responden unos 90 ms más tarde mientras dure. Tirar de golpe toda la cola lo evitaría, pero cada vez dejaría un hueco en el sonido.
- No se han medido combates: la partida de prueba aún no puede salir del pueblo.
- Otro adaptador del emulador puede no hacer caso de `draw` y avisar siempre a `onVideo`: el resultado es el mismo, más lento.
- `separateCoreThreads` afecta a todo el proceso que la llama. Solo debe hacerlo el del motor.
