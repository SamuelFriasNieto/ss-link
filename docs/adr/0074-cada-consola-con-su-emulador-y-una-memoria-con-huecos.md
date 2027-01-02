# 0074. Cada consola con su emulador, y una memoria con huecos

- Fecha: 2026-12-26

## Contexto

Todo suponía una sola consola: la app y las herramientas abrían siempre `melondsds_libretro.dll`, y `LibretroEmulator` llevaba dentro las opciones, el reloj y el OpenGL de melonDS. La 3DS (#403) usa Azahar (ADR 0073), y en ella nada de eso vale.

Su memoria tampoco se parece. La de la DS es un bloque seguido de 4 MB que el núcleo da entero. En la 3DS, el juego ve zonas sueltas por direcciones virtuales, que aparecen, crecen y se van mientras se juega: Pokémon Y usa unos 77 MB repartidos en 27 zonas entre `0x00100000` y `0x20000000`.

Además, hay ROMs de 3DS cifradas. Son de la consola, pero no se pueden jugar, y «Ningún sistema reconoce esta ROM» no ayuda a nadie.

## Decisión

**Cada núcleo tiene su perfil en el adaptador** (`CoreProfile`, en `core-profiles.ts`): su archivo, sus opciones, si dibuja con nuestro OpenGL, cómo se le pone la hora y cómo se llega a la memoria. `openEmulator` elige el perfil por el id del sistema. `SystemPlugin` no nombra ningún núcleo: es de escritorio, y en la web sería otro (ADR 0007).

**La consola se elige por la extensión del archivo** (`systemFor`), antes de leerlo: el núcleo es de todo el proceso (ADR 0005) y se abre antes que la ROM. Dos consolas no pueden compartir extensión.

**La memoria con huecos es una sola región que lo abarca todo**, y el puerto `Memory` no cambia de forma. Leer un trozo que el juego no usa entero da null, y leer la región entera, también. Quien pide la región entera, como `scanParty`, ya entiende ese null: no hay memoria que leer.

**En la 3DS también se escribe**, a trozos y todo o nada: uno que toque un hueco no escribe nada. Medido con Pokémon X e Y:

- `write` y `writeCode` van por `sslink_write`, que hace que Azahar olvide el código traducido de ese trozo. Cuesta menos de 1 µs, así que vale igual para datos en cada fotograma. Cambiar código no necesita guardar y cargar un estado, como en la DS (ADR 0037).
- `checkpoint` es un estado del núcleo (13,3 MB): para el juego 0,5 s al guardarlo y 0,8 al volver. Se acepta porque solo se usa al empezar un combate en pareja o para deshacerlo (ADR 0039). No lleva la partida guardada, que es un archivo: si el juego guarda antes de volver, la partida se queda con lo nuevo. Quien lo use no puede dejar guardar mientras tanto.

**En la GBA la región lleva también la ROM**, porque los juegos ejecutan su código desde ella. `main` va de `0x02000000` a `0x0A000000`, y dentro hay tres zonas: 256 KB, 32 KB y la ROM. mGBA dice dónde las tiene al dar el primer fotograma (`SET_MEMORY_MAPS`); antes no hay memoria que leer. Medido con Esmeralda y con un programa de prueba:

- `writeCode` es solo escribir. mGBA no traduce el código: lo cambiado, en la RAM o en la ROM, se ejecuta en el fotograma siguiente.
- Un estado de mGBA no repone la ROM ni la partida del cartucho. `checkpoint` guarda las dos aparte (unos 5 ms más), porque tiene que dejar el juego como estaba.
- Un estado guardado por el jugador no lleva la ROM. Un motor que cambie su código tiene que contar con que la RAM vuelve atrás y la ROM no.

**Las piezas del programa (CRO) se cambian en cuanto aparecen.** Un juego de 3DS carga y descarga trozos de código mientras funciona, como la DS (ADR 0044). En X e Y aparecen enteros de un fotograma a otro, a veces en otra dirección, y al irse dejan su memoria sin usar. Vuelven siempre limpios. Por eso `CodeHooks` de `systems/3ds` no lleva las esperas del de la DS, y no comparten código.

**Las funciones del juego se llaman desde su bucle principal** (`GameCaller` de `systems/3ds`). Un `bl` que el juego ejecuta en cada vuelta pasa a llamar a código nuestro, que mira un buzón, hace la llamada pedida, si la hay, y sigue con lo que el juego iba a hacer. El enganche se queda puesto. En X y en Y se probó con más de cien llamadas seguidas a unas 13 veces la velocidad normal, y cargando estados con lo nuestro dentro y sin ello.

**Lo nuestro va en memoria que se sabe libre**, no en la que está a cero:

- Lo que sobra de la última página del código y de la última de los datos (`programTails`), según la cabecera de la ROM: 292 y 1768 bytes en X e Y. Ahí va `GameCaller`.
- La que el propio juego le pide a la consola, con la función que ya lleva para la suya (`OwnMemory`, `svcControlMemory`). Sirve también para código. En X e Y se han llenado 4 MB, y el juego abre sus pantallas, guarda, combate y cambia de mapa sin tocarlos y sin ir más lento. Viaja en los estados guardados: al cargar uno de antes hay que pedirla otra vez.
- Nada de esto acaba en la partida guardada. Se comprobó con marcas.

**La partida de la 3DS va por `saveRam`, como la de DS**, aunque Azahar la escriba solo en una carpeta que imita la tarjeta SD. El perfil dice dónde está (`GameSave`), y ni el puerto ni la app cambian:

- La buena es el `.sav` de la app, con el contenido de `main`. La de la carpeta es una copia de trabajo: se borra al cargar la ROM y se pone la del `.sav`. La carpeta va por título, y si no, dos ROMs del mismo juego compartirían partida.
- El núcleo no dice cuándo termina de guardar. Pokémon X e Y escriben el archivo entero en un fotograma, pero otro juego podría tardar varios: `saveRam` solo da un archivo que lleva 30 fotogramas sin cambiar, y mientras, el anterior.
- La carpeta es siempre la misma, `saves/Azahar`: un estado guardado lleva dentro la ruta de la partida.
- Si `saves` no existía al cargar la ROM, Azahar guardaba en `%APPDATA%\Azahar` sin avisar (#588). La partida que quedó allí **se copia, no se mueve**, porque esa carpeta puede ser de quien usa Azahar por su cuenta. La app la escribe como `.sav` antes de arrancar, y solo si no hay `.sav` y el juego no ha funcionado nunca con la carpeta buena. Quien juega en Azahar y abre ese juego por primera vez en ss-link empieza con una copia de su partida: no se distingue de quien la perdió, y perderla es peor. Los estados de entonces siguen guardando allí, así que, tras cargar uno, lo nuevo de esa carpeta también llega al `.sav`.

**`SystemPlugin.readHeader` falla, con un mensaje para el jugador, si la ROM es de la consola pero no sirve.** Null sigue siendo «no es de esta consola».

## Alternativas consideradas

- **Que cada sistema diga su DLL**: lo más corto, pero metería el escritorio en una capa que no sabe de plataformas.
- **Una clase de emulador por núcleo**: casi todo (cargar, avanzar, mandos, imagen, sonido, estados) es libretro, igual para los dos.
- **Una región por zona**: las zonas cambian mientras se juega, y las regiones de un sistema son fijas. Además, un dato que cruza dos zonas seguidas no se podría leer de una vez.
- **Dar la región entera con ceros en los huecos**: serían 1 GB por copia, y un cero no se distingue de un hueco.
- **Dejar la ROM fuera de la región de la GBA**: habría que añadir otra forma de cambiar código, y el puerto ya sabe hacerlo.
- **Que la app recoja el archivo de Azahar**: repetiría para una consola las copias, los avisos y los estados que ya funcionan con `saveRam`.
- **Una carpeta de Azahar por ROM**: separa las partidas igual, pero al cambiarla de sitio los estados guardarían en la vieja sin avisar.
- **Comprobar las sumas de la partida**: dirían si está entera, pero son de cada juego, y el adaptador no sabe de juegos.
- **Separar en el núcleo escribir datos y escribir código**: olvidar el código traducido no cuesta nada que se pueda medir, y serían dos funciones para lo mismo.
- **Que `checkpoint` guarde solo las zonas del juego**: pararía menos, pero la consola tiene también hilos, la tarjeta gráfica y el sonido, y volver sin ellos dejaría el juego a medias.
- **Engancharse a una tarea, como en la DS** (ADR 0028): habría que encontrar una que exista siempre. El bucle principal está desde el arranque.
- **`0x661F00`, el sitio de la primera prueba**: está a cero, pero el programa nombra esa página (`0x661000`) junto a su lista de piezas. Que algo esté a cero no dice que sobre.
- **Un puerto que diga qué zonas hay**: solo lo necesitan los volcados de las herramientas. Está en el adaptador (`zones`), no en el contrato.

## Consecuencias

- Una consola nueva es un sistema, un perfil y una línea en `cores.ts`. La app y las herramientas la ofrecen cuando su sistema entra en `plugins.ts`.
- Lo que un motor meta en un juego de 3DS empieza por pedir `OwnMemory`, y sin ella no se ofrece. Antes de usarla en otro juego, `tools/free-memory` comprueba que no le falta.
- Un motor de 3DS pide siempre trozos. Lo que recorre la memoria entera buscando algo no vale en ella.
- A más resolución (ADR 0070), Azahar dibuja él solo y no necesita nuestro OpenGL: la que se pide es la que hay. mGBA no sabe: es siempre la de la consola. Lo dice `upscaling`, en el perfil.
- El sonido de la 3DS no se puede dejar a 1× con el juego acelerado: lo de la DS cambia el programa de sonido de Nintendo (ADR 0021). Suena más rápido, con su tono.
- Al empezar de cero, el juego crea su partida al arrancar, y la app escribe un `.sav` y avisa de que ha guardado aunque el jugador no lo haya hecho.
- Si se cierra nada más guardar (hasta 50 fotogramas, 0,8 s de juego), queda la partida anterior.
- Si se mueve la carpeta de datos de la app, los estados de antes guardan en la ruta vieja. Evitarlo pide un parche en el núcleo.
