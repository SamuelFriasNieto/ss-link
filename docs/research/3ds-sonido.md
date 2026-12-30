# 3DS: música y efectos a su ritmo con el juego acelerado (#505)

**Se puede, con unas pocas líneas en el núcleo y para todos los juegos de 3DS.** Probado con Pokémon X (`EK2A`) a 3× y a 5×.
Pokémon Y no se ha probado: no había ROM.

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

## Lo medido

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
- **Escuchado por una persona**: el combate y la subida de nivel, a 1× y a 3× frenado, suenan bien.

## Sin comprobar

- Las canciones por partes: solo se han visto en las músicas de arriba.
- Pokémon Y, los vídeos del juego, los gritos por separado y las melodías que el juego sí espera (curar en un Centro Pokémon,
  conseguir un objeto o una medalla). Si espera a que acaben, durarán lo mismo que a 1×, como en la DS (ADR 0021).
- La app: todo se ha medido sin ventana, y la velocidad del jugador se calcula con los fotogramas.

## Para la segunda parte (#506)

- El parche, en `tools/core/azahar/patches/`, con `SSLINK_BUILD=3`. Después de publicarse el núcleo, su huella en `pinned-core.mjs`.
- `SystemPlugin.soundPacing(rom)` no vale para la 3DS: pide la ROM entera en memoria (2 GB, ADR 0072) y escribe en la memoria
  del juego. Hace falta que el emulador pueda ofrecer el freno él mismo: es un cambio de contrato, con su ADR (0021, 0073 y 0074).
- El sonido ya sale a 1×: la app no tiene que remuestrearlo, como hace con el de la DS (`SoundSpeed`, `slowed`).
- La app tiene que poner el freno en cada fotograma con la velocidad que mantiene de verdad (`governor.target`), y 1 con la
  opción apagada.

## Repetirlo

1. Con el parche en su carpeta, `tools/core/azahar/build.sh`, y el núcleo a `cores/`.
2. Desde `tools/`: `tsx research/3ds-sound.ts <rom> <copia de main> <salida> <mapa|menu|combate|cambio> <velocidad> <freno>`.
   Para `menu` y `combate`, la copia tiene que estar al sur de la Ruta 3; `3ds-walk.ts` la hace, con los pasos que dice su cabecera.
3. `3ds-sound-compare.ts` compara músicas largas. Para melodías cortas, `3ds-sound-wave.ts`: el otro se deja engañar por los silencios.

**Con el PC libre.** Azahar lee los archivos en otro hilo: con el procesador ocupado, el juego tarda más fotogramas en cargar.
