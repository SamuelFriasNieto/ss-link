# 0025. Estados de guardado: el emulador los guarda y los carga, y cargar no escribe la partida guardada

- Fecha: 2026-12-12

## Contexto

El usuario quiere guardado rápido: 4 huecos de estados y deshacer la última carga.

- **El estado lleva dentro la memoria de guardado.** En melonDS DS 1.4.0, el estado incluye la memoria de guardado del cartucho, y al cargarlo melonDS la escribe entera en el búfer de `retro_get_memory_data(SAVE_RAM)` (`CartRetail::DoSavestate`). Ese búfer es el que el anfitrión copia cada 5 s en el `.sav`. Sin hacer nada, cargar un estado devolvería el `.sav` a ese momento.
- **La memoria de guardado que había antes de cargar no se puede reponer con melonDS DS:** ese búfer es una copia, y el cartucho solo lo lee al arrancar.
- **Aunque se pudiera, en HeartGold y SoulSilver descuadraría el siguiente guardado.** El juego apunta en su RAM con qué número guardó, en qué mitad del archivo y qué cajas del PC han cambiado (`src/save.c` de pret/pokeheartgold). Con la RAM del estado y el archivo de después, el siguiente guardado escribiría con un número atrasado o solo parte de las cajas.
- **melonDS DS no comprueba el contenido de un estado.** Solo mira el tamaño y la versión de su formato. Con uno dañado del tamaño correcto lo acepta o se queda colgado dentro de `retro_unserialize`, y el estado de otra ROM del mismo tamaño también lo acepta. Un archivo así es realista: tras un corte de luz, el disco puede dejarlo con el final a ceros.

## Decisión

- **El puerto `Emulator` gana `saveState(): Uint8Array | null` y `loadState(data): boolean`.**
  - `LibretroEmulator` los implementa con `retro_serialize_size`, `retro_serialize` y `retro_unserialize`, copiando por trozos como la memoria.
  - El tamaño se pide en cada guardado, nunca antes de cargar la ROM.
  - **El adaptador sella sus estados** con una suma CRC-32 al final (`state-seal.ts`), y `loadState` la comprueba antes de llamar al núcleo: un estado dañado devuelve false sin tocar el juego.
  - `loadState` no sabe de qué juego es un estado. Eso lo comprueba quien carga (abajo, la huella).
- **Solo la app guarda y carga estados.** Los maneja el anfitrión del motor, desde la barra del emulador (ADR 0022, «Barra del emulador en la app»). Ninguna funcionalidad lo hace por su cuenta: si alguna lo necesitara, irá con su propio ADR. El puerto `EMULATOR` llega a todos los plugins, así que la regla la vigila la revisión, como ya pasa con `writeSaveRam`: los plugins son propios (ADR 0002).
- **Los estados son de cada ROM.** Se guardan por `Storage`, al lado de su partida, con la huella SHA-1 de la ROM (la de antes de preparar el sonido) y la versión del núcleo.
  - Un estado con otra huella no se carga.
  - La versión del núcleo se apunta, pero no se exige. Un estado de otra versión del núcleo se le da igualmente: melonDS rechaza otro tamaño u otra versión mayor de su formato, y el sello garantiza que el archivo está entero. Si aun así no sale bien, queda «Deshacer carga».
- **Cargar un estado no escribe el `.sav` hasta que el juego guarde.**
  - Antes de cargar (o de deshacer), se escribe lo que el juego haya guardado y aún no esté en el disco: tras la carga ya no se escribiría. Mientras, el juego se para, para que no vuelva a guardar a medias. Si esa escritura falla, no se carga.
  - El juego cargado usa la memoria de guardado del estado, coherente con su RAM.
  - Justo después de cargar, esa memoria cuenta como ya escrita, así que el guardado periódico y el del cierre no escriben nada hasta que el juego guarde de verdad.
  - Antes de esa primera escritura, el `.sav` del disco se copia en un archivo de seguridad aparte.
- **Deshacer carga:** antes de cada carga, el anfitrión guarda en memoria el estado actual. Si la carga falla, vuelve a él enseguida.

## Alternativas consideradas

- **Reponer la memoria de guardado de antes:** no se puede en melonDS DS y descuadraría el siguiente guardado de HG/SS (ver Contexto).
- **Dejar que el estado traiga su partida guardada al disco:** nunca se descuadra, pero cargar y cerrar sin guardar perdería el último guardado del juego, justo lo que no debe pasar.
- **Los estados como funcionalidad:** solo existirían con juego cargado, y para mandar sobre el emulador y el guardado del `.sav` necesitarían puertos que ninguna funcionalidad debe tener.
- **Exigir la misma versión del núcleo:** cada actualización del núcleo, que llega sola a las apps instaladas (ADR 0017), dejaría inservibles los estados de todos.

## Consecuencias

- Tras cargar un estado y guardar dentro del juego, la partida guardada sigue la línea del estado, como en una consola. El guardado anterior queda en la copia de seguridad.
- Si se carga un estado y se cierra sin guardar, el `.sav` queda como estaba.
- **En la GBA, el estado de mGBA no repone la partida del cartucho** al cargarlo: el juego se quedaría con la memoria de un momento y la partida de otro. El adaptador la añade detrás, dentro del mismo sello, y la repone (`mgba-save.ts`). No se usa la copia que mGBA mete en su estado: su formato es suyo, y puede faltar si aún no sabe qué memoria lleva el cartucho. Los 16 bytes que otro emulador haya puesto detrás de la partida no van en el estado: se quedan los que hay.
- En la 3DS el estado no lleva la partida guardada, sino la ruta de su archivo (ADR 0074). Cargarlo no la toca, y el siguiente guardado del juego la escribe entera.
- Cualquier adaptador nuevo del emulador (la web, ADR 0007) tiene que implementar `saveState` y `loadState`, o devolver null y false.
- Los plugins no reciben aviso de una carga: leen la memoria en cada `frame`. Si alguno llegara a guardar datos del juego entre lecturas, necesitará un evento nuevo, con su ADR.
- Cuando existan intercambios o combates por la sala, habrá que decidir si los estados se bloquean mientras duran.
