# 0073. Núcleo de 3DS: Azahar con parches, y Vulkan dentro del núcleo

- Fecha: 2026-12-26

## Contexto

Para la 3DS (issue #403) hace falta otro emulador que se pueda cargar como melonDS DS: una DLL de libretro. Azahar (antes
Citra) la tiene, es GPL-3.0 y arranca con nuestro `LibretroCore`. Como lo publican no sirve, por tres motivos:

- **No deja leer la memoria del juego** (issue 2667 de Azahar), y ss-link vive de leerla.
- **Con OpenGL el juego se para.** El controlador de AMD prepara los gráficos nuevos uno a uno al dibujarlos por primera
  vez, y el juego espera. Con Pokémon Y en un Ryzen 5 5600X y una RX 9070 XT son 45 s al entrar al mapa, y 6 s y 2 s en el
  primer combate.
- **No abre archivos de 2 GB** compilado con MinGW, y eso es lo que ocupa la ROM.

## Decisión

- **Usamos un Azahar propio**, con los parches que viven en `tools/core/azahar/`. Se compila, se publica y se fija como el
  de la DS (ADR 0032): `source.env` dice de qué código sale, `core-azahar.yml` lo compila en cada PR que lo toque y
  publica la release al unir, y el zip lleva la licencia, los parches y `FUENTES.txt`. Es un workflow aparte de `core.yml`:
  tocar un núcleo no compila ni publica el otro.
- **Solo Vulkan, y lo abre el propio núcleo.** Elige la tarjeta (la dedicada, si hay), dibuja sin ventana y entrega cada
  imagen en memoria, como si fuera un núcleo por software. Para la app no hay nada nuevo que hacer: ni ventana oculta
  (ADR 0070) ni una interfaz de Vulkan en koffi.
- **El juego nunca espera por gráficos que se pueden evitar.** Se preparan en segundo plano; mientras tanto, los vértices de
  ese dibujo se calculan en el procesador, que necesita muchas menos combinaciones. Las que aun así hacen falta ya van por
  una cola aparte: detrás de las otras, quedaban unos 7 s de espera en dos fotogramas.
- **La memoria va por direcciones virtuales**, con tres funciones propias (`sslink_read`, `sslink_write`,
  `sslink_regions`) y no con `retro_get_memory_data`: en la 3DS no es un bloque seguido, sino zonas sueltas que cambian
  mientras se juega.
- **La hora la pone la app en cada fotograma** (`sslink_set_clock`), y así es siempre la que toca según el ADR 0026: también
  con el juego acelerado, que hace correr más el reloj de la consola, y tras cargar un estado, que no la lleva.
- **El sonido puede ir más despacio que el juego** (`sslink_set_sound_slowdown`), para que acelerado se oiga a su ritmo (ADR
  0021). Azahar da un tramo de sonido cada tantos ciclos de la consola, y se alarga esa espera: vale para todos los juegos,
  sin tocar ninguno. Azahar ya sabe hacerlo (`enable_realtime_audio`), pero adivina la velocidad con el reloj del PC y su
  versión de libretro no lo ofrece.
- **Las imágenes que no se van a ver no se traen a memoria** (ADR 0027 y 0032): el núcleo pregunta con
  `GET_AUDIO_VIDEO_ENABLE`, como el de la DS. Cada una de esas cuesta un 9 % menos, y un 60 % menos al
  triple de resolución.
- **Las imágenes repetidas, tampoco.** Un juego a 30 por segundo enseña cada una dos veces. El núcleo da por nueva la que
  llega después de que una de las dos pantallas cambie de búfer o de color de relleno. Azahar tiene una opción para esto
  (`use_skip_duplicate_frames`) que no sirve: solo mira la pantalla de arriba, y no cuenta lo que cambió mientras no se veía.
  A la ventana le llega el aviso de que se repite, no un hueco: la cola de imágenes lo necesita (ADR 0023).
- **La imagen se copia una sola vez.** libretro pide los colores en otro orden que la tarjeta y la ventana, y reordenarlos dos
  veces era, a triple resolución, más de la mitad del fotograma. El núcleo ofrece un formato de píxel propio, y si el
  frontend no lo acepta sigue con el de libretro: valen juntos un núcleo nuevo con una app vieja, y al revés. Con esto y sin
  las repetidas, un fotograma que se ve baja de 2,2 a 1,3 ms, y a triple resolución de 7,4 a 2,1 (Ryzen 5 5600X, Pokémon Y).
- **Los archivos llegan al juego cuando llegarían en una consola**, no cuando acaba el PC. Azahar los lee en hilos del PC y
  el orden en que acaban cambia en cada arranque. Rubí Omega no los aguanta todos: sus hilos de carga comparten 2 MB y, si
  a uno no le queda sitio, se queda en negro para siempre (8 de 72 arranques; con esto, 0 de 72). Se sigue leyendo en
  segundo plano: la emulación solo espera si el PC tarda más que la consola.
- **Abre las copias descifradas que conservan la marca de cifradas.** Azahar se fía de la marca; nosotros, de si se lee el
  identificador del título que va en la parte que se cifra, igual que `system-3ds`. Si uno acepta una ROM y el otro no, la
  app la da por buena y luego no carga.
- **Sin Vulkan 1.1 rechaza el juego** con un mensaje, sin cerrar el proceso. Qué hace entonces la app se decide en #405.

## Alternativas consideradas

- **El núcleo oficial**: no se puede leer la memoria.
- **OpenGL, como en la DS (ADR 0070)**: el parón. No lo quitan más hilos, contextos aparte, procesos ayudantes ni guardar los
  programas ya compilados: el controlador lo hace todo en serie y con un cerrojo para el proceso entero.
- **Vulkan abierto por la app**, que es lo que pide libretro: habría que manejar Vulkan desde JavaScript, y no se gana nada,
  porque la imagen tiene que acabar en memoria igual.
- **No dibujar lo que aún no está listo** (la opción de Azahar): faltan trozos de la imagen durante segundos.
- **`SET_MEMORY_MAPS` de libretro**: Azahar lo manda una vez, antes de que el juego reserve su memoria, y da punteros que
  dejan de valer cuando la zona cambia.
- **La hora con la zona horaria de la biblioteca de C, como en la DS**: Azahar solo mira la hora del PC al arrancar. Después
  cuenta el tiempo de la consola.
- **La opción de Azahar para que todo tarde siempre lo mismo** (`deterministic_async_operations`): lee los archivos parando la
  emulación, y también la para con las conexiones de red.
- **Poner al final de la cola al hilo interrumpido**, por si era un reparto injusto del procesador: Rubí Omega se queda en
  negro mucho más (50 de 72).
- **Ofrecer los cambios a Azahar**: su política no admite aportaciones hechas en gran parte con IA.

## Consecuencias

- Con Pokémon Y y gráficos que el controlador no había visto, en el mismo equipo, el peor fotograma es de 0,34 s al entrar
  al mapa y de 0,33 s en el primer combate. Mientras se preparan, el juego va a la mitad de velocidad que después (unas 2×).
- Cada versión nueva de Azahar pide volver a aplicar los parches y probar con un juego real: `tools/core/azahar/LEEME.md`.
- **La integración continua no ve el parón ni un juego de verdad**: no tiene tarjeta gráfica ni ROMs. Prueba que el núcleo
  carga, que sin Vulkan lo dice, y con un Vulkan por software y un programa libre, que da imagen y memoria. Lo demás se mira
  a mano con el núcleo que compila el propio PR.
- Gasta unos 1,5 GB de memoria por copia, frente a 0,8 con OpenGL.
- Solo está medido en una tarjeta AMD. NVIDIA, Intel y los procesadores de pocos núcleos se miran en #405.
