# Núcleo de 3DS: Azahar con parches (ADR 0073)

ss-link usa [Azahar](https://github.com/azahar-emu/azahar) (GPL-3.0) para la 3DS, en su versión para libretro y con estos
cambios:

| Archivo | Qué es |
|---|---|
| `source.env` | De qué código sale: la versión de Azahar, su commit, la huella de su código y el número de compilación (`SSLINK_BUILD`) |
| `patches/01-files-over-2gb.patch` | Abre archivos de 2 GB o más: el `fstat` de MinGW los rechaza |
| `patches/02-own-vulkan.patch` | El núcleo abre Vulkan por su cuenta, sin ventana ni ayuda de la app, y entrega la imagen en memoria (XRGB8888). Sin Vulkan 1.1, rechaza el juego con un mensaje |
| `patches/03-background-pipelines.patch` | Prepara los gráficos nuevos en segundo plano. Mientras tanto calcula los vértices en el procesador, y lo que el juego sí espera va por una cola aparte |
| `patches/04-game-memory.patch` | `sslink_read`, `sslink_write` y `sslink_regions`: la memoria del juego por direcciones virtuales |
| `patches/05-clock.patch` | `sslink_set_clock`: la hora de la consola |
| `patches/06-unseen-frames.patch` | No trae de la tarjeta gráfica las imágenes que la app no va a enseñar (`GET_AUDIO_VIDEO_ENABLE` sin vídeo). El juego avanza igual |
| `patches/07-marked-roms.patch` | Abre las copias descifradas que siguen diciendo que están cifradas, las mismas que acepta `system-3ds` |
| `patches/08-sound-slowdown.patch` | `sslink_set_sound_slowdown`: el sonido, más despacio que el juego |
| `patches/09-repeated-pictures.patch` | Tampoco trae las imágenes repetidas: un juego a 30 por segundo enseña cada una dos veces |
| `patches/10-rgba-picture.patch` | Ofrece la imagen con los colores como los dan la tarjeta y como los quiere la ventana, para copiarla una sola vez |
| `patches/11-file-timing.patch` | Las operaciones con archivos tardan siempre lo mismo en tiempo de la consola, no lo que tarde el PC: sin esto, Rubí Omega se queda a veces en negro al arrancar |
| `build.sh` | Lo compila (MSYS2 MINGW64) y lo empaqueta con su licencia, los parches y `FUENTES.txt` |

Para usarlo, la opción `citra_graphics_api` tiene que ser `Vulkan`. Con OpenGL hace falta una ventana oculta y, en tarjetas
AMD, el juego se para 45 s la primera vez que entra al mapa.

## La imagen

Al cargar, el núcleo ofrece un formato de píxel que no es de libretro, `0x5353`: R, G, B y A, un byte cada uno, siempre opaca
y sin huecos entre filas. Si el frontend lo acepta, la recibe tal como la deja la tarjeta, y los datos valen hasta el
siguiente `retro_run`. Si lo rechaza, va en XRGB8888, como en cualquier otro núcleo.

Si ninguna pantalla ha cambiado desde la última entregada, llega un fotograma repetido (sin datos). Lo que cambie mientras
la imagen no se ve cuenta para la siguiente que sí. Una de cada diez repetidas llega con datos, por si algún programa pintara
en el búfer que se está viendo, que el núcleo no da por cambio. Pokémon X e Y no lo hacen: jugando, no se ha perdido ninguna.

## Lo que tardan los archivos

El PC lee en segundo plano, pero el juego recibe cada archivo cuando lo recibiría en una consola. Si el PC tarda más que
ella, la emulación espera. Así el juego carga siempre en el mismo orden: **sin tocar la memoria, dos arranques con los mismos
botones van iguales fotograma a fotograma**. Si dejan de ir iguales, algo ha vuelto a depender del reloj del PC.

## La memoria del juego

```c
bool sslink_read(uint32_t address, void *out, uint32_t size);         // todo o nada: false si algo no está en uso
bool sslink_write(uint32_t address, const void *data, uint32_t size); // también código: el JIT olvida lo traducido
uint32_t sslink_regions(uint32_t *out, uint32_t max);                 // pares (dirección, tamaño); devuelve cuántos hay
```

Desde el mismo hilo que `retro_run`, y nunca dentro de él.

## La hora

```c
bool sslink_set_clock(uint64_t milliseconds); // desde el 1-1-2000, en hora local; false sin juego
```

Desde ahí corre con el juego: acelerado, corre más. Un estado guardado no la lleva. Para que siga a la del PC, se pone antes
de cada fotograma. Mismas reglas que la memoria.

## El sonido, a su ritmo

```c
bool sslink_set_sound_slowdown(double slowdown); // cuántas veces más despacio que el juego; false fuera de 0,1 a 10
```

Con el juego a N× y el sonido N veces más despacio, se oye a su ritmo y con su tono: cada tramo se calcula igual, y lo que
cambia es cada cuánto toca el siguiente. 1 es el ritmo de la consola. Vale para el DSP y para CSND, se puede llamar sin juego
y cuenta desde el siguiente tramo. Un estado guardado no lo lleva: sigue el último que se puso.

## Quién lo compila

Lo normal es no compilarlo: `pnpm fetch-core` baja el que fija `tools/core/pinned-core.mjs`.
`.github/workflows/core-azahar.yml` lo compila y lo prueba en cada PR que toque esta carpeta, y al unirlo a `main` publica
la release `core-azahar-<versión>`. Una versión publicada no se cambia nunca. Allí no hay tarjeta gráfica ni juegos: se
prueba con un Vulkan por software y un programa libre (`azahar.test.ts` del adaptador). **El parón y la imagen del juego
real se miran a mano** con el núcleo que deja ese workflow en el PR, antes de unirlo.

Si un PR solo cambia `build.sh` y el núcleo sale igual, no hace falta subir `SSLINK_BUILD`: quien mantiene el repositorio
le pone la etiqueta `core-unchanged` y relanza el job que falló.

## Compilarlo en tu PC

1. Instala [MSYS2](https://www.msys2.org/) y, en su consola **MINGW64**:
   `pacman -S --needed patch mingw-w64-x86_64-toolchain mingw-w64-x86_64-cmake mingw-w64-x86_64-ninja`
2. Desde la raíz de ss-link, en esa consola: `tools/core/azahar/build.sh`
   El resultado queda en `%LOCALAPPDATA%\sslink-core-3ds\out`. Se le puede pasar otra carpeta de trabajo como argumento:
   **se vacía entera en cada compilación**, así que tiene que ser una que no exista o una que ya creó `build.sh`.
3. Para probarlo, copia `pkg/azahar_libretro.dll` de la carpeta de trabajo en `cores/`.

## Pasar a otra versión de Azahar

1. En `source.env`, la versión, su commit y la huella de `azahar-unified-source-<versión>.tar.xz` (la publican al lado).
   Vuelve `SSLINK_BUILD` a 1. Cambiar solo un parche es otra versión: sube `SSLINK_BUILD`.
2. Compila. Si un parche no se aplica, rehazlo sobre el código nuevo.
3. Prueba con un juego real y **gráficos que el controlador no haya visto** (con su caché apartada): entrar al mapa y a un
   combate sin parones de más de un segundo, la imagen, los estados guardados y la memoria. Arranca también Rubí Omega
   unas 70 veces, de seis en seis: con el fallo de los archivos, se queda en negro una de cada nueve.
4. Une el cambio: el workflow publica la release. Después, en otro cambio, apunta `pinned-core.mjs` a ella con sus huellas.

Azahar no admite contribuciones hechas en gran parte con IA (`AI-POLICY.md` en su repositorio): estos parches no se les
ofrecen tal cual.
