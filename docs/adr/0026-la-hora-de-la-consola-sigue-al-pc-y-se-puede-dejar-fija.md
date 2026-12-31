# 0026. La hora de la consola sigue al PC y se puede dejar fija

- Fecha: 2026-12-13

## Contexto

El usuario quiere un selector en la barra para dejar el juego de mañana, de día, de tarde o de noche, o que siga la hora del PC.

- **Las opciones de hora de melonDS DS solo valen al arrancar.** Con cualquiera de ellas hay que reiniciar el juego para cambiar.
- **Hoy la hora se desvía.** El núcleo la coge del PC al cargar la ROM y después el reloj va con el juego: a 4× corre cuatro veces más. Un estado de guardado trae la suya (ADR 0025).
- **Con `melonds_start_time_mode = sync`, el núcleo pone la hora en cada fotograma.** Se la pide a `localtime`, de `msvcrt.dll`, que la calcula con la zona horaria que guarda en sus variables `_timezone` y `_daylight`.
- **Node y Electron no usan `msvcrt.dll`** para la hora: llevan su propia biblioteca.

## Decisión

- **El núcleo arranca siempre con el reloj sincronizado.** La consola tiene la hora del PC a cualquier velocidad, también tras cargar un estado.
- **El puerto `Emulator` gana `setClockHour(hour: number | null): void`.** Con un número de 0 a 23, la consola se queda en esa hora; con null, sigue al PC. La fecha, los minutos y los segundos son siempre los del PC.
- **Y `clockHour?(): number`, opcional, la dice:** la elegida o la del PC. Los motores la usan para lo que depende de la hora del juego, como qué salvajes salen (ADR 0050 y 0060); sin ella, toman la del PC. Leerla del reloj que guarda el juego en su memoria pediría buscar dónde está en cada juego.
- **`LibretroEmulator` lo consigue cambiando la zona horaria de `msvcrt.dll`** (`core-clock.ts`). Antes de cada fotograma mira si el desfase sigue valiendo: cambia con cada hora del PC, a medianoche no se lleva la fecha y tiene en cuenta el horario de verano. Al seguir al PC o al descargar, la zona vuelve a ser la del sistema.
- **No se usa la variable de entorno `TZ`,** que es de todo el proceso.
- **En macOS la zona la lleva el propio núcleo** (`sslink_set_zone`), porque allí la biblioteca de C también es de todo el proceso (ADR 0081). Lo demás es igual.
- **La hora la manda solo la app,** desde las opciones (ADR 0022, «Barra del emulador en la app»), con la orden `clock` de la ventana. Las franjas y su hora (8, 13, 18 y 22) están en `protocol.ts`: son horas del día normales, no datos de un juego.

## Alternativas consideradas

- **Cambiar la hora dentro de un estado de guardado y cargarlo:** funciona (probado), pero para el juego 30–40 ms en cada cambio y otra vez cada hora, depende del formato interno de los estados y el reloj seguiría corriendo de más a 4×.
- **Escribir en la memoria del juego:** HeartGold y SoulSilver tienen una función para congelar la hora, pero solo sirve para ellos y hay que encontrar su dirección en cada versión.
- **Las opciones de hora del núcleo:** obligan a reiniciar el juego, y se pierde lo que no esté guardado.
- **Parar el reloj del todo:** lo que el juego cuenta en minutos, como el concurso de captura de bichos, no terminaría nunca.
- **Una versión propia del núcleo con una función para la hora:** habría que compilarla y mantenerla.

## Consecuencias

- Cambiar la hora es inmediato, no toca el juego ni su partida y no depende de qué juego de DS sea.
- **Depende de un detalle del núcleo:** que sea una DLL que pide la hora a `msvcrt.dll`. La versión está fijada (ADR 0016), y `clock-hour.test.ts` y `libretro.electron.test.ts` fallan si una nueva lo hace de otra manera. Entonces habrá que escribir en la biblioteca que use.
- Lo que el juego mide con el reloj ya no se acelera con la velocidad: a 4×, 20 minutos de concurso son 20 minutos de verdad.
- Con la hora fija, una vez por hora el reloj del juego pasa de 22:59 a 22:00. Adelantar la hora cuenta para el juego como tiempo pasado; atrasarla, no.
- Otro adaptador del emulador (la web, ADR 0007) tendrá que implementar `setClockHour` a su manera.
- **En la GBA vale lo mismo** (`CoreClock`): mGBA lee la hora de `msvcrt.dll` cada vez que el juego le pregunta al reloj del cartucho. Lo prueba `mgba-memory.test.ts`.
- **Pokémon Esmeralda cuenta desde la hora que puso el jugador** en el reloj de su habitación, y guarda cuánto se aparta de la del cartucho. La app fija la del cartucho: si el jugador no puso la hora de verdad, «noche» no es de noche en el juego (con las 10:00 que propone el juego puestas a las 16:00, sus 22:00 son las 16:00). Lo mismo si pone ese reloj con una hora fija elegida y después vuelve a la del PC. La app no lo corrige, solo lo avisa en Opciones con las consolas que lo declaran (`SystemPlugin.clockSetInGame`): corregirlo pide saber dónde guarda cada juego esa diferencia, y eso es de su motor. La partida no se estropea: al atrasar la hora, las bayas esperan a que se alcance la última que contó.
- Las franjas están pensadas para HeartGold y SoulSilver. Un juego con otras (Negro y Blanco las cambian con la estación) puede necesitar otras horas, y entonces las tendría que dar su familia.
