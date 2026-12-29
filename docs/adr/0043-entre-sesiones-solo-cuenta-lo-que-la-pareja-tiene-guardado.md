# 0043. Entre sesiones solo cuenta lo que la pareja tiene guardado

- Fecha: 2026-12-14

## Contexto

Con la historia en pareja (ADR 0030, 0031 y 0033), dos jugadores vencen a un entrenador, salen **sin guardar** y vuelven. Los dos han vuelto a un momento anterior, pero el entrenador sigue vencido (issue 37).

- Cada app recuerda lo último que sabe de lo que ha vencido su pareja, y esa lista solo crecía (ADR 0031). No distinguía lo guardado en la partida de lo que solo estaba en la memoria del juego. Al volver, cada una le daba a la suya lo que recordaba de la otra.
- En la misma sala pasa igual: dos personas no cargan un estado ni reinician en el mismo instante. A quien vuelve primero, el otro, que aún no ha vuelto, se lo da otra vez. Y después, él al otro.

## Decisión

**`Story` gana `saved()`:** los jefes y los entrenadores corrientes vencidos (`StoryProgress`) en lo último que se ha guardado dentro del juego. Está todo vacío si en el cartucho no hay nada o la partida es de otro entrenador, y no está disponible si no se puede saber.

**El motor HG/SS lo lee de la memoria de guardado** (`story/cartridge.ts`), por `Emulator.saveRam()`. Solo lee. El cartucho tiene dos mitades (en 0 y en `0x40000`), cada una con 0xF628 bytes de datos y pie: las veces que se ha guardado, el tamaño y un CRC-16. Vale la más reciente cuyo CRC cuadra, así que una a medio escribir no cuenta. Los datos son los del bloque de la memoria sin su cabecera de 16 bytes, y se leen con el mismo código. En Platino cambian los tamaños, que son datos del juego, y el pie lleva un segundo contador: el general solo sube cuando también se guardan las cajas, así que puede ser igual en las dos mitades y entonces decide el segundo, como hace el juego. En Blanco y Negro hay dos copias seguidas (en 0 y en `0x24000`) y el juego escribe las dos en cada guardado; una vale si cuadran su pie y los bloques que se leen. En X e Y es un solo archivo, sin copia, con una suma por bloque: vale si cuadran los que se leen.

**El `state` de la pareja gana `saved`,** con la misma forma: `{ beaten, trainers }`. Es opcional y `DUO_VERSION` sigue en 1. Si no va (una app anterior, o un motor que no lo sabe), cuenta como guardado todo lo vencido, como antes.

**Qué se le da a una partida:**

- **Con la pareja fuera,** lo que se sabe que tiene guardado. Esa lista se sustituye por la última que haya mandado; ya no crece sin más.
- **Con la pareja en la sala,** todo lo que ha vencido, guardado o no, como hasta ahora. Se quita solo lo que esta partida ha deshecho y la pareja aún no tiene guardado.

**Una partida ha deshecho algo cuando lo tenía vencido y ya no:** salió sin guardar, reinició o cargó un estado. Para saberlo también tras cerrar la app, se guarda con la pareja lo que tenía la última vez (`mine`) y lo deshecho (`undone`). Deja de estar deshecho cuando vuelve a tenerlo, cuando la pareja lo guarda o cuando la pareja tampoco lo tiene: si alguien lo vence después, es nuevo.

**El archivo de la pareja pasa a `v: 2`.** De uno con `v: 1` se conservan la pareja y «unirme siempre», pero no lo que había vencido: pudo no guardarse nunca.

## Alternativas consideradas

- **Compartir solo lo guardado:** más sencillo, pero el otro tendría que pelear con un entrenador ya vencido hasta que su pareja guardara. Se perdería lo que pidió el usuario en el ADR 0033.
- **Que la lista recordada siga a la pareja sin mirar lo guardado:** lo último que manda antes de salir aún lleva lo que va a perder.
- **Avisar al salir sin guardar:** un cierre de golpe o un corte no avisan.
- **Un evento del anfitrión al escribir el `.sav`:** dice cuándo se guarda, no qué hay guardado al abrir la partida, ni sirve tras cargar un estado.

## Consecuencias

- Si los dos salen sin guardar, los dos vuelven de verdad a ese momento, salgan y entren en el orden que sea.
- Si solo guarda uno, al otro le vuelve a llegar: su pareja lo tiene de verdad.
- Quien salió sin guardar y tiene a su pareja en la sala sin haber guardado tampoco, no lo recupera hasta que ella guarde. Antes le volvía enseguida.
- Al actualizar, lo que venció la pareja sin estar tú no llega hasta volver a coincidir con ella una vez.
- Mientras uno de los dos tenga una app anterior, el fallo puede seguir.
- Tras cargar un estado, la memoria de guardado es la del estado (ADR 0025): eso es lo que cuenta como guardado hasta que se vuelva a guardar o se reabra la partida.
- Quien implemente `STORY` en otro motor tiene que saber leer su partida guardada, o decir que no lo sabe.
- Comprobado con SoulSilver España, en el juego: lo guardado se lee bien al abrir, antes y después de guardar, y tras vencer los dos a un sabio de la Torre Bellsprout y volver atrás sin guardar, vuelve a retar. Falta HeartGold.
