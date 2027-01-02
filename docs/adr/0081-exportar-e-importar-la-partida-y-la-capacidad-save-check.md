# 0081. Exportar e importar la partida, y la capacidad `SAVE_CHECK`

- Fecha: 2026-12-31

## Contexto

La partida vive en la carpeta de datos de la app. Para llevársela a otro sitio o seguir una empezada fuera había que buscar esa carpeta y cambiar el archivo a mano (#578).

- **El emulador no protege de un archivo equivocado.** En DS y GBA, `writeSaveRam` acepta cualquier tamaño: deja fuera lo que sobra y, si falta, escribe solo un trozo. En la 3DS escribe el archivo tal cual.
- **El tamaño no dice de qué juego es.** Todas las partidas de Pokémon de DS miden 512 KB.
- **No se puede cambiar con el juego en marcha** (ADR 0025): el núcleo solo la lee al arrancar.

## Decisión

El núcleo define la capacidad opcional **`SAVE_CHECK`**: `accepts(save)`, si el archivo es una partida del juego cargado. Está en el núcleo, como `SAVE_REPAIR`, porque quien la usa es la app, que no sabe de juegos. La dan los cuatro motores, con las marcas y las sumas de cada formato. Solo la 3.ª generación las mira todas: la 4.ª mira la parte general y no las cajas; la 5.ª, el pie y los bloques que lee el motor; la 6.ª, dos bloques.

- **Se comprueba antes de preguntar, y no se toca nada hasta que el jugador confirma.** Siempre se compara el tamaño con el de la memoria de guardado. Sin `SAVE_CHECK` (un juego sin motor) solo se mira eso, y la pregunta lo dice. En la 3DS no hay tamaño hasta que se guarda: decide el motor, y sin él se pide guardar antes una vez.
- **Se importa como se repara** (ADR 0077): se escribe lo pendiente, se copia la partida, se cambia y se vuelve a abrir el juego.
- **Una copia por importación, con su fecha** (`<partida>.sav.antes-de-importar-<fecha>.bak`). No se borran solas, y se pueden volver a importar.
- **Se aceptan partidas normales y `.dsv` de DeSmuME**, a las que se les quita lo que llevan detrás. Se exporta siempre la normal.
- **En una sala se puede, y se avisa. Durante un combate en pareja, no**, como al cambiar de juego.
- **Los estados no se tocan**: siguen llevando a la partida de antes, y la pregunta lo avisa si hay alguno.
- **La ventana no ve rutas**: el proceso principal pregunta por el archivo y solo entrega o recibe sus bytes.

## Alternativas consideradas

- **Mirar solo el tamaño**, sin capacidad nueva: dejaría importar una partida de Platino en SoulSilver.
- **Una sola copia, como `.sav.reparada.bak`**: importar dos veces perdería la partida original.
- **Borrar los estados al importar**: se perdería algo que el jugador no ha pedido borrar.
- **Obligar a salir de la sala**: cambiar de juego tampoco obliga.

## Consecuencias

- Un archivo con las cajas dañadas puede pasar. La copia de antes evita la pérdida.
- Un motor nuevo debería dar `SAVE_CHECK`. Sin ella se puede importar, con menos garantías.
- Las ediciones con el mismo formato no se distinguen: HeartGold y SoulSilver, Diamante y Perla, Negro y Blanco, X e Y.
- Las copias se acumulan: medio megabyte cada una, solo cuando el jugador importa.
