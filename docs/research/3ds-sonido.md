# 3DS: música y efectos a su ritmo con el juego acelerado (#505)

**Se puede, con unas pocas líneas en el núcleo y para todos los juegos de 3DS.** Medido a 3× y a 5× con Pokémon X,
dos veces: con el núcleo compilado con el parche, y con el núcleo publicado (`sslink.2`) y el mismo cambio hecho en memoria.
**Pokémon Y se ha medido después**, con la versión 0.18.0 (ver «Lo medido en Pokémon Y»). La primera versión de este documento llamaba `EK2A` a Pokémon X; ese código es el de Y, y el de X es
`EKJA`. Quien hizo esas medidas dice en #568 y #594 que usó X y que no tenía Y. Tiene un límite: donde el juego espera a que acabe un sonido, espera lo mismo que a 1× (ver «Dónde espera el juego»).

## Cómo

Azahar imita el DSP (HLE) y le da al juego un tramo de 160 muestras cada 1 310 720 ciclos. Si el tiempo entre tramos se
alarga N veces y el juego va a N×, el jugador oye el sonido a su ritmo: cada tramo se calcula igual, así que el tono no cambia.
CSND, el otro chip de sonido, hace lo mismo con sus tramos.

Azahar ya trae la idea (`enable_realtime_audio`), pero adivina la velocidad con el reloj del PC y su versión de libretro no
la ofrece. `3ds-sonido.patch` (sobre los seis de `tools/core/azahar/patches/`) la cambia por la que se le diga:

```c
bool sslink_set_sound_slowdown(double slowdown); // 1 es el ritmo de la consola; false fuera de 0,1 a 10
```

Un estado guardado no la lleva: vale la última que se puso.

**Sin compilar**, para investigar: esos 1 310 720 ciclos son una constante del núcleo publicado, una para el DSP y otra para CSND.
`3ds-slow-published.ts` las cambia en la memoria del proceso, sin tocar el archivo. Solo vale para la versión `2127.1.1-sslink.2`:
comprueba su huella y se niega con otra.

## Lo medido con el parche

Núcleo compilado con el parche, y una copia de una partida.

| Qué | 1× (control) | 3× frenado | 5× frenado | 3× como hoy en la app |
| --- | --- | --- | --- | --- |
| Muestras por segundo del jugador | 32 732 | 32 732 | 32 722 | las comprime la app |
| Música del mapa: parecido con 1× | 1,00 | 1,00 | 1,00 | sin medir |
| Música del combate: parecido con 1× | 0,92 | 0,90 | 0,94 | 0,20 |
| Melodía de subir de nivel: la misma onda que a 1× | 1,00 | 1,00 | 0,97-0,99 | 0,26-0,51 |
| Fotogramas de un combate entero, con las mismas pulsaciones | 3240 | 3360 | 3560 | 3220 |

- **A 1×, el mapa suena igual que con el núcleo publicado**, byte a byte (12 s).
- **El juego no se queda parado.** El combate termina y sube de nivel. Tarda un 4 % más de fotogramas a 3× y un 10 % a 5×:
  menos de 1,5 s del jugador en todo el combate. Contado con `SIN_PAUSA=1`: sin ella, el guion deja sonar entera la melodía de subir de nivel. Es una sola pasada por velocidad, y el azar del combate cambia de una a otra.
- **Cambiar de velocidad en marcha** (1, 3, 1, 5, 2, 3) y cargar un estado: siempre 2,0 s de sonido por cada 2 s del jugador.
- El parecido del combate entero (0,31 y 0,47) no dice nada: los golpes caen en otro punto de la canción.

## Lo medido con el núcleo publicado

Núcleo publicado con el cambio en memoria, sin ventana. A cada velocidad, desde el mismo estado y con las mismas pulsaciones.

| Qué | 1× | 3× frenado | 5× frenado |
| --- | --- | --- | --- |
| Muestras por fotograma (debe ser un tercio y un quinto) | 547 | 182,3 | 109,4 |
| Música del mapa (9 s) y del combate, comparadas con 1× | — | iguales muestra a muestra | iguales muestra a muestra |
| Combate, del último ataque a volver al mapa: fotogramas en dos pasadas | 1400 y 1399 | 1480 y 1459 | 1600 y 1600 |

- **La música no cambia nada**, así que se puede restar y dejar solos los efectos (`3ds-effects.py`).
- **Los gritos, a 3×, llegan al final como a 1×.** El juego no los espera: el combate empieza en el mismo fotograma. Se
  adelantan unos 22 fotogramas (0,12 s del jugador). Un trozo de 0,2 s del de Chespin sale con 0,6-0,7 del volumen; no es
  saturación, y no se sabe por qué.
- **A 5× ya se corta alguno**: el de Fennekin se queda en unos 0,35 s de 0,6. El de Chespin sale como a 3×.
- **El ruido de sacar al Pokémon de la Poké Ball pierde el final**: a 3×, 0,1 o 0,2 s de los 0,5; a 5×, unos 0,3 s. No se ha buscado
  por qué; a esas velocidades el grito empieza antes de que acabe.
- **El combate acaba y sube de nivel**, y el jugador espera unos 0,4 s más a 3× y unos 0,7 s más a 5×. Con el parche, en el combate
  entero, son 0,7 y 1,1 s.

### Dónde espera el juego

Donde el juego espera a un sonido, esa espera le dura al jugador lo mismo que a 1×; hoy, a 3×, le dura un tercio.

| Momento | Fotogramas de más a 3× | A 5× | Lo que dura el sonido |
| --- | --- | --- | --- |
| Recibir la Pokédex o la Carta Profesor | 342 | 660 (solo la Carta) | 2,8 s |
| Curar en un Centro Pokémon | unos 276 | unos 540 | 2,3 s |
| Recibir al inicial | 462-480 | sin medir | 3,9 s |

Las escenas de vídeo no se portan todas igual:

- **La de la cama con Fletchling** sigue al sonido: a 3× se ve casi a 1×, y con el sonido a su tiempo.
- **La pantalla de título, si se deja sin tocar.** Acaba y tiene que empezar un tráiler, pero **la pantalla de arriba se queda en
  negro hasta que termina la música del título**: unos 30 s del jugador a 3×. A 1× el tráiler llega sin esa espera. No se cuelga, y
  START la salta.
- **Ese tráiler** no sigue al sonido: la imagen va a 3× y la música a 1×, así que **van desacompasadas**.

## Lo medido en Pokémon Y

`EK2A`, el 2027-01-01, con la versión 0.18.0: el núcleo publicado `sslink.4` y su función `sslink_set_sound_slowdown`, sin ventana.

| Qué | 1× | 3× | 5× |
| --- | --- | --- | --- |
| `sonido-xy` de `pnpm ready`, música del título: parecido con el juego sin tocar (con la música acelerada, 0,21) | 0,96 | 0,98 | 0,98 |
| Música del mapa (Ruta 2, 9 s), comparada con 1× | — | igual muestra a muestra | igual muestra a muestra |
| Combate salvaje, del último ataque a volver al mapa: fotogramas, una pasada | 769 | 890 | 1030 |

- Sube de nivel en el mismo fotograma (404 o 405) a las tres velocidades. El jugador espera unos 0,7 s más a 3× y 0,9 s más a 5×.
- **La pantalla de título también se queda en negro** a 3×: más de 30 s, frente a menos de 1 s a 1×.
- La melodía de subir de nivel suena encima de la música de victoria y no se ha podido medir sola.

**Escuchado por una persona** el 2027-01-01, con las grabaciones a 1× y a 3×: lo da por bueno.

## Sin comprobar

- Las canciones por partes: solo se han visto en las músicas de arriba.
- En Pokémon Y, los gritos por separado, los vídeos y las melodías que el juego espera (curar, recibir un objeto).
- En Pokémon X, los vídeos, los gritos y las melodías que el juego espera, con la función del parche: el cambio en memoria hace lo mismo, pero no
  es ese código.
- Ganar una medalla, evolucionar y capturar, y CSND por separado: no se sabe si el juego lo usa.
- La app: todo se ha medido sin ventana, y la velocidad del jugador se calcula con los fotogramas.

## Para la segunda parte (#506)

- El parche, en `tools/core/azahar/patches/`, con `SSLINK_BUILD=3`. Después de publicarse el núcleo, su huella en `pinned-core.mjs`.
- `SystemPlugin.soundPacing(rom)` no vale para la 3DS: pide la ROM entera en memoria (2 GB, ADR 0072) y escribe en la memoria
  del juego. Hace falta que el emulador pueda ofrecer el freno él mismo: es un cambio de contrato, con su ADR (0021, 0073 y 0074).
- El sonido ya sale a 1×: la app no tiene que remuestrearlo, como hace con el de la DS (`SoundSpeed`, `slowed`).
- La app tiene que poner el freno en cada fotograma con la velocidad que mantiene de verdad (`governor.target`), y 1 con la
  opción apagada.
- Hay que decidir qué se hace en la pantalla de título: aceptar el desfase y el negro, o no frenar hasta que haya partida cargada.

## Repetirlo

**Sin compilar**, con el núcleo publicado en `cores/`. Desde `tools/`, `tsx research/3ds-hold.ts <rom> <copia de main, o -> <salida>`
deja el juego abierto y obedece órdenes por HTTP (la lista, en su cabecera). Por ejemplo, la música de un sitio a 1× y a 3×:

```bash
curl -s --data "state:aqui rec:a-1x wait:718 stop load:aqui slow:3 rec:a-3x wait:2154 stop" localhost:5505
```

- `3ds-align.py` dice cuántos fotogramas de más tarda una escena, comparando la imagen de dos grabaciones.
- `3ds-effects.py` resta la música y dice qué parte de cada efecto se oye.

**Con el parche:**

1. Copia `3ds-sonido.patch` a `tools/core/azahar/patches/`, ejecuta `tools/core/azahar/build.sh`, y deja el núcleo en `cores/`.
   Después borra esa copia: `build.sh` aplica todos los de la carpeta, y acabaría en el núcleo que se publica.
2. Desde `tools/`: `tsx research/3ds-sound.ts <rom> <copia de main> <salida> <mapa|menu|combate|cambio> <velocidad> <freno>`.
   Para `menu` y `combate`, la copia tiene que estar al sur de la Ruta 3; `3ds-walk.ts` la hace, con los pasos que dice su cabecera.
3. `3ds-sound-compare.ts` compara músicas largas. Para melodías cortas, `3ds-sound-wave.ts`: el otro se deja engañar por los silencios.

**Con el PC libre.** Azahar lee los archivos en otro hilo: con el procesador ocupado, el juego tarda más fotogramas en cargar.
Con el núcleo publicado, curar, recibir la Carta y el final del combate se repitieron. El combate, con el procesador por debajo del 20 %; los otros dos
acabaron con otros programas ocupándolo (al 90 %) y dieron lo mismo. El resto se midió una vez, casi todo con entre el 30 % y el 100 %.
