# 0023. El ritmo lo marca la pantalla y la cola de sonido se corrige sola

- Fecha: 2026-12-12
- Precisado por 0027: cuándo baja y sube la velocidad, cuántas imágenes se mandan y qué pasa con los refrescos que hacen cola.

## Contexto

Tras publicar la velocidad variable (ADR 0021), el usuario notó el juego a tirones y los efectos descompensados. Medido en la app, con un Ryzen 5 5600X y una pantalla de 170 Hz:

- **Imagen:** el motor pedía turno cada 4 ms, pero Windows se lo daba cada 14 de mediana y a veces cada 30. A 4× llegaban 39 imágenes por segundo, y cada una avanzaba entre 3 y 14 fotogramas. A 1× ya se perdía una de cada ocho.
- **Sonido:** la cola entre el motor y los altavoces no tenía un tamaño fijado. Cada tirón la dejaba más llena, hasta 285 ms: a 4×, más de un segundo de juego.
- **Efectos graves:** frenar un canal alarga su temporizador, que es de 16 bits. Los de onda cuadrada ya lo tienen largo y desde 2,5× no cabía: un golpe de 78 Hz sonaba a 128 a 4×.

Los dos primeros se resuelven dejando que el refresco de la pantalla mueva el emulador y manteniendo la cola en una reserva fija. El tercero solo se evita del todo con un emulador modificado que frene el chip de sonido entero.

## Decisión

- **El ritmo lo marca la pantalla.** La ventana avisa al motor en cada refresco, con su hora (`refresh`), y el motor avanza lo que ha pasado desde el anterior según esa hora. Da igual que el aviso llegue unos milisegundos antes o después. Si a un refresco le toca casi un número entero de fotogramas, se redondea.
- **El bucle por tiempo queda de repuesto**, para cuando no hay refrescos: la ventana minimizada o atascada. Lo que avance mientras tanto no lo vuelven a contar los refrescos siguientes, y si el motor se atasca y le llegan varios refrescos juntos, cada uno trae solo su parte.
- **Las imágenes esperan al refresco** en una cola de dos (`FrameQueue`; de tres donde se toca con el dedo, porque el procesador de un móvil tarda a veces casi dos refrescos), y sale una en cada uno. Si una llega tarde, la siguiente no la pisa.
- **Si no hay una imagen para cada refresco** (los juegos de 3DS dibujan 30 por segundo, y hay pantallas de 90 o 165 Hz), cada una dice cuánto va en el juego después de la anterior (`after`), y sale en el refresco más cercano a la hora que le toca: a 60 Hz, las de la 3DS duran dos refrescos todas, y no uno y tres. La hora se cuenta desde la que le tocaba a la anterior, no desde la que salió: así, a 90 Hz, las de un juego de 60 duran uno y dos, por turnos. Se descartó que las repetidas ocupen su turno en la cola: en un móvil la imagen no siempre llega a los mismos fotogramas, y a 60 Hz se veían a destiempo más de 200 por minuto, contra 12–42 así.
- **Si el PC no llega a la velocidad elegida, baja a una que mantenga, de medio en medio (ADR 0027):** a 3,3× los refrescos de 3 fotogramas y los de 4 irían sin orden; a 3,5× se alternan.
- **La cola de sonido mantiene una reserva de 70 ms** (`SoundQueue`), acelerando o frenando el sonido un 1,5 % como mucho. Corre en el hilo del sonido (`AudioWorklet`), así que lo que haga la ventana no lo corta.
- **Las ondas cuadradas se tocan como una muestra de 32 pasos** en vez de 8. El temporizador necesita la cuarta parte, y los graves llegan a 40 Hz incluso a 5×.

## Alternativas consideradas

- **Afinar el bucle por tiempo** (temporizadores más precisos, esperas activas): seguiría sin coincidir con la pantalla, y gasta un núcleo del procesador.
- **Que el sonido marque el ritmo:** asegura que no falte, pero la imagen iría a destiempo de la pantalla.
- **Más reserva de sonido:** aguanta tirones más largos, pero es justo el retraso que se oía.
- **Compilar un melonDS DS que frene el chip de sonido:** quitaría el límite del temporizador del todo, a cambio de mantener una versión propia del emulador.

## Consecuencias

- Medido igual que antes: a 1× cada imagen avanza exactamente un fotograma; simulando una pantalla de 60 Hz, cada refresco avanza lo mismo a todas las velocidades enteras. El sonido va 66 ms por detrás, siempre, y sin huecos. El golpe suena a 78 Hz de 1× a 5×.
- En pantallas cuyo refresco no es múltiplo de 60 (144, 165, 170 Hz), los refrescos alternan entre avanzar un fotograma más o uno menos. Es inevitable sin refresco variable, y a esas frecuencias no se aprecia.
- Un retraso de la imagen deja un refresco de espera desde entonces, y no se recupera: es lo que absorbe el siguiente. Nunca hay más de uno, porque la cola guarda dos imágenes como mucho.
- En un juego de 30 imágenes esa espera son dos refrescos, y se nota en los controles: si pasan 60 imágenes sin que haga falta, se devuelve uno. A cambio, esa vez una imagen dura uno solo. En pantallas de 90 Hz o más se devuelve igual, si lo que sobra llega a 13 ms: un solo refresco de los suyos se queda.
- Si el motor se atasca mucho (un segundo o más), los refrescos que esperaban en la cola hacen avanzar el juego de golpe, lo más rápido que da el PC, hasta alcanzar la hora de la pantalla. El sonido no se acumula: la cola tira lo que pase de dos reservas. Ya pasaba con el bucle por tiempo; no se ha visto en uso normal.
- Los canales de ruido muy graves siguen teniendo el límite de 16 bits. No se ha encontrado ninguno en SoulSilver.
- Para reconocer el programa de sonido hacen falta ahora también la función de las ondas cuadradas y quien las pone a sonar. Un juego que tuviera el tono y el compás pero no eso pierde el sonido a 1× entero (su música va acelerada) en vez de quedarse sin el arreglo de los graves. No se conoce ninguno.
- Si un juego pone a mano un canal de onda cuadrada y después le cambia el temporizador (`SND_SetChannelTimer`), ese canal sonaría dos octavas más grave: el temporizador nuevo llega sin dividir. No se ha visto en SoulSilver.
- El hilo del sonido carga `speakers.js` desde la app, también dentro del `.asar` de la versión instalada (comprobado con la compilación de prueba). Si no cargara, el juego seguiría sin sonido y solo quedaría un error en la consola.
- Precisa el ADR 0021: la velocidad que se mantiene va de medio en medio, y a 1× la onda ya no es idéntica byte a byte a la original, porque las ondas cuadradas se generan de otra forma. Suenan igual.
