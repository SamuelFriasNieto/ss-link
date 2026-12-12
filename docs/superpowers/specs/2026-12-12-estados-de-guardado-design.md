# Estados de guardado: 4 huecos y deshacer la última carga (diseño)

- Fecha: 2026-12-12
- Estado: aprobado (2026-12-12)
- Parte de: `main` con los PR #10 y #11 integrados

## Intención

El usuario quiere guardado rápido de partidas: hacer una foto del juego tal como está y volver a ella cuando quiera, como en LinkCable. Pidió:

- hasta **4 estados** guardados;
- **deshacer la última carga**, por si alguien carga el que no era (lo aclaró: es deshacer una carga, como LinkCable, no deshacer un guardado);
- que funcione **como LinkCable**.

Es parte del bloque 3 de la barra («la partida: importar, exportar, recargar, recuperación, estados», `2026-12-12-barra-emulador-design.md`). Este diseño cubre solo los estados.

### Cómo lo hace LinkCable (referencia)

Sacado de sus novedades (`linkcable.app/news`, 8 de noviembre de 2026) y del código de su web:

- Un hueco elegido, del 1 al 4, que se recuerda. Cada hueco enseña cuándo se guardó: la hora si fue hoy y la fecha si no.
- «Guardar estado» y «Cargar estado» actúan sobre el hueco elegido.
- F1–F4 eligen el hueco y lo cargan; Mayús+F1–F4 lo eligen y guardan en él. Se puede invertir o apagar en los controles.
- **Deshacer carga:** antes de cada carga guardan el juego en un hueco oculto; «Deshacer carga» vuelve a él. Solo existe tras una carga y deshacer no se puede deshacer.
- «Cargar un estado nunca deshace tu guardado del juego»: copian la memoria de guardado antes de cargar y la reponen después.
- Además tienen descargar y subir estados, copia en la nube, «nueva suerte» en los combates al cargar, y los desactivan durante intercambios y combates por enlace.

## Objetivos

1. Guardar el juego en uno de 4 huecos y cargarlo después, también tras cerrar y abrir la app.
2. Ver qué huecos tienen estado y cuándo se guardó cada uno.
3. Deshacer la última carga: volver a donde estaba el jugador justo antes.
4. Que cargar un estado **no cambie la partida guardada en el disco** (`.sav`) mientras el jugador no guarde dentro del juego.
5. Hacerlo desde la barra y con el teclado.

### Cómo sabremos que funciona

Con SoulSilver y una **copia** del `.sav`:

- Guardar en el hueco 1, andar, cargar el 1: el juego vuelve exactamente a ese momento. «Deshacer carga» devuelve a donde estaba antes de cargar.
- **La promesa de LinkCable:** estado en T0, guardar dentro del juego en T1, cargar T0, cerrar la app y abrirla. El juego empieza desde el guardado de T1.
- **Sin descuadres:** estado en T0, guardar dentro del juego en T1 y en T2, cargar T0, guardar dentro del juego en T3, cerrar y abrir. El juego empieza en T3 y el equipo y las cajas del PC son los de T3. El `.sav` de T2 queda en la copia de seguridad.
- Los huecos y sus horas siguen ahí al cerrar y abrir la app.
- En una sala, el amigo ve saltar tu posición y nada se rompe.
- F1–F4 no hacen nada mientras se escribe en el chat. Tras usar los estados con el ratón, el foco vuelve al juego.

## Fuera de alcance

- Descargar y subir estados, y la copia en la nube.
- «Nueva suerte» en los combates: es de cada juego y necesitaría su propio diseño.
- Cambiar las teclas (bloque 4).
- Bloquear los estados durante intercambios o combates: aún no existen en ss-link. Cuando lleguen, tendrán que decidirlo.
- Estados automáticos (el «Auto-resume» de LinkCable), recargar la partida, importar o exportar el `.sav`, y miniaturas de cada hueco.

## Lo que sería un fracaso aunque funcione

- Que cargar un estado, o deshacer una carga, cambie el `.sav` sin que el jugador haya guardado dentro del juego.
- Que un guardado dentro del juego hecho después de cargar quede descuadrado: que al reiniciar gane un guardado anterior, o que se mezclen cajas del PC.
- Que cargar un estado de otra ROM, o de otra versión del emulador, deje el juego roto en vez de rechazarse.
- Que una tecla F guarde o cargue mientras se escribe en un campo de texto.
- Que guardar un estado congele el juego de forma notable.

## Lo que se ha comprobado (leyendo el código)

- **melonDS DS 1.4.0** (el núcleo fijado) tiene `retro_serialize_size`, `retro_serialize` y `retro_unserialize`. El tamaño solo se sabe con la ROM cargada; el estado de otro tamaño se rechaza. Los estados de otra versión mayor del formato, también.
- **El estado lleva dentro la memoria de guardado** del cartucho (`CartRetail::DoSavestate`). Al cargarlo, melonDS la escribe entera en el búfer que devuelve `retro_get_memory_data(SAVE_RAM)`. Ese búfer es lo que ss-link guarda cada 5 s en el `.sav`. Sin hacer nada, **en 5 s el `.sav` volvería al momento del estado**.
- **No se puede reponer la memoria de guardado como LinkCable.** En melonDS DS ese búfer es una copia: el cartucho emulado solo lo lee al arrancar. Y aunque se pudiera, en HeartGold y SoulSilver no conviene. El juego apunta en su RAM con qué número guardó por última vez, en qué mitad del archivo y qué cajas del PC han cambiado desde entonces (`src/save.c` de pret/pokeheartgold: `saveCounter`, `lastGoodSector`, `boxModifiedFlags`). Con la RAM del estado y el archivo de después, el siguiente guardado escribiría con un número atrasado o solo parte de las cajas.
- **Los plugins no necesitan aviso de que se ha cargado un estado:** leen la memoria en cada aviso `frame`. El bloque de la partida de HG/SS se sigue por un puntero fijo, o se valida en cada lectura si se buscó (`save-block.ts`).

## Enfoques considerados

### Qué pasa con la partida guardada al cargar (elegido por el usuario: c)

- **a) Como LinkCable: reponer la partida guardada de antes.** Desde fuera es igual que LinkCable. Pero en melonDS DS no se puede reponer en el cartucho, y en HG/SS descuadraría el siguiente guardado dentro del juego.
- **b) El estado trae su partida guardada.** Al cargar, el `.sav` vuelve al momento del estado, con copia del anterior. Nunca se descuadra, pero cargar y cerrar sin guardar pierde el último guardado del juego: lo contrario de lo que promete LinkCable.
- **c) El `.sav` no se toca hasta que se guarde dentro del juego (elegido).** El juego cargado usa la memoria de guardado del estado, coherente con su RAM. ss-link no escribe el `.sav` hasta que el juego guarde de verdad. Cargar y cerrar deja el `.sav` como estaba, como en LinkCable. Guardar dentro del juego guarda sobre la partida del estado, como en una consola, y el `.sav` anterior queda en una copia de seguridad.

### Dónde vive

- **En la app (elegido),** como la velocidad (ADR 0022): la barra en la ventana y el guardado y la carga en el anfitrión del motor. Vale para cualquier juego y necesita el bucle del emulador y el guardado del `.sav`, que son del anfitrión.
- **Como una funcionalidad.** Solo existiría con juego cargado, y para mandar sobre el emulador y sobre el guardado necesitaría puertos nuevos que ninguna otra funcionalidad debería tener.

## Lo que verá el usuario

En la barra, un control nuevo junto al de la partida guardada, con un desplegable como el del sonido:

```
┌ [SoulSilver] [Guardado hace 5 min] [⧉ Estado 2 ▾] │ [4× ▾] [Sonido ▾] … ┐
                                     ┌──────────────────────────────────────────┐
                                     │ Estados                                  │
                                     │ [1 · 14:32] [2 · 10/12] [3 · vacío] [4 · vacío] │
                                     │ [Guardar estado]  [Cargar estado]        │
                                     │ [↶ Deshacer carga]                       │
                                     │ F1–F4 cargan · Mayús+F1–F4 guardan       │
                                     └──────────────────────────────────────────┘
```

- **Huecos:** el elegido se marca. Cada uno dice la hora si se guardó hoy, la fecha si no, o «vacío». Elegir un hueco no guarda ni carga nada.
- **Guardar estado** escribe en el hueco elegido sin preguntar, como LinkCable.
- **Cargar estado** está desactivado si el hueco elegido está vacío.
- **Deshacer carga** solo se activa después de una carga en esta sesión. Tras deshacer se desactiva, hasta la siguiente carga.
- **Teclado:** F1–F4 eligen el hueco y lo cargan; Mayús+F1–F4 lo eligen y guardan en él. No hacen nada mientras se escribe en un campo de texto. Funcionan también a pantalla completa.
  - **Solo vale la Mayús izquierda.** La derecha es Select en la consola, y llega al juego antes que la F: en SoulSilver abre el objeto registrado (puede subir a la bici), y el estado lo guardaría así. Con la Mayús derecha pulsada, F1–F4 no hacen nada. *(Decisión de diseño; el bloque 4 podrá cambiar las teclas.)*
- **«Deshacer carga» no tiene tecla**, como en LinkCable. Una pulsación sin querer, media hora después de cargar, tiraría esa media hora sin vuelta atrás. A pantalla completa, `Esc` devuelve la barra. *(Decisión de diseño.)*
- **Avisos breves sobre el juego** (los que ya enseñan «4×»): «Estado 2 guardado», «Estado 2 cargado», «Carga deshecha», «El hueco 3 está vacío», y los errores («No se pudo guardar el estado: …»). Hoy esos avisos solo salen a pantalla completa. Los de los estados salen **también en la ventana**, porque si no, una F sobre un hueco vacío o un fallo no se verían. Los de velocidad siguen como están: la barra ya enseña la velocidad. *(Decisión de diseño.)*
- Sin ROM cargada, el control sale desactivado.
- Al cerrar y abrir la app se recuerda el hueco elegido. Los estados son de cada ROM: otra ROM tiene sus propios 4 huecos.

## Diseño

### Emulador: guardar y cargar estados (núcleo + adaptador libretro, con ADR)

- El puerto `Emulator` gana dos métodos:
  - `saveState(): Uint8Array | null`: una copia del estado del juego, o null si ahora no se puede (sin juego o el núcleo no lo permite).
  - `loadState(data: Uint8Array): boolean`: false, sin tocar el juego, si el estado está dañado o el núcleo lo rechaza. No sabe de qué ROM es un estado: eso lo comprueba el anfitrión.
- **Quien carga estados es la app.** Ninguna funcionalidad lo hace por su cuenta: si alguna lo necesitara, iría con su propio ADR.
- El adaptador enlaza `retro_serialize_size`, `retro_serialize` y `retro_unserialize`, con el mismo patrón de copias por trozos que la memoria (`readNative`, `writeNative`; Electron no deja vistas directas). Pide el tamaño cuando se guarda, con la ROM ya cargada. Como melonDS no comprueba el contenido de un estado (con uno dañado puede colgarse), el adaptador lo sella con una suma y la comprueba antes de cargarlo (lo encontró la revisión).

### Anfitrión del motor

- **Dónde se guardan:** por el puerto `Storage`, con claves de cada ROM al lado de su partida (por ejemplo `states/<nombre de la ROM>/1.state`). La hora de cada hueco es la fecha del archivo (`savedAt`).
- **Un estado solo se carga en la misma ROM:** junto a los datos del núcleo va la huella SHA-1 de la ROM (`RomInfo.sha1`, la de antes de preparar el sonido). Si no coincide, o el núcleo lo rechaza, se avisa y el juego sigue como estaba.
- **La versión del núcleo se apunta, pero no se exige.** Va en el archivo para poder diagnosticar. Exigirla dejaría inservibles los estados de todos en cada actualización del núcleo, que se publica sola. Decide melonDS: rechaza un estado de otro tamaño o de otra versión mayor de su formato. Si aun así una carga sale mal, quedan la vuelta automática del paso 3 y «Deshacer carga». *(Decisión de diseño.)*
- **Guardar:** entre dos tandas de fotogramas (nunca a mitad de una), `saveState()` y se escribe el hueco. Avisa a la ventana con las horas nuevas de los huecos.
- **Cargar:**
  1. escribe en el `.sav` lo que el juego haya guardado y aún no esté en el disco (el guardado periódico tarda hasta 5 s, y tras cargar ya no se escribiría), y espera a que no quede ninguna escritura en curso. Mientras, el juego se para (unos milisegundos), para que no vuelva a guardar a medias. Si esa escritura falla, no carga (lo encontró la revisión);
  2. guarda en memoria el estado actual, que es el de «deshacer»;
  3. `loadState()`. Si falla, vuelve enseguida al estado del paso 2, por si el núcleo se quedó a medias;
  4. el `.sav` no se toca hasta que el juego guarde (abajo);
  5. el juego sigue desde ahí, sin intentar recuperar el tiempo que tardó la carga. Con la ventana a la vista, los refrescos que llegaron mientras el motor cargaba avanzan cada uno lo suyo: son unas decenas de milisegundos.
- **Deshacer carga:** carga el estado guardado en el paso 2, con las mismas reglas del `.sav`, y lo descarta. Vive solo en memoria: se pierde al cerrar o cambiar de ROM, como en LinkCable.
- **El `.sav` no se toca hasta que el juego guarde (enfoque c).** Justo después de cargar (o deshacer), lo que hay en la memoria de guardado pasa a contar como ya escrito. El guardado periódico, que solo escribe lo que ha cambiado, no escribe nada hasta que el juego guarde de verdad. Al cerrar, igual.
- **Copia de seguridad tras una carga.** Antes de la primera escritura del `.sav` después de cargar un estado, se copia el `.sav` que había en el disco en un archivo de seguridad aparte. Es distinto del `.sav.bak` de cada sesión, y solo se guarda el último. Si la copia falla, no se toca el `.sav`, como hoy con el `.sav.bak`.

### Mensajes (contrato con la ventana)

- La ventana pide guardar, cargar o deshacer, con el hueco. El motor valida el hueco (1–4) y la orden se apunta en `WINDOW_ORDERS`.
- El motor manda las horas de los 4 huecos y si se puede deshacer: en `session` y después de cada guardado, carga o deshacer. Manda también el resultado de cada orden, para el aviso breve.
- Los estados no viajan a la ventana: se quedan en el motor.

### Ventana

- El control va en `Toolbar.tsx`, con `useFocusBack` como los demás.
- Los atajos F1–F4 y Mayús+F1–F4 van en `shortcuts.ts`, que hoy ignora cualquier tecla con modificador: hay que dejar pasar la Mayús izquierda solo para estas, y saber si la derecha (Select) está pulsada.
- El hueco elegido va en `settings.ts`, validado como los demás ajustes.
- README: los estados en la sección de la barra y en la tabla de teclas, y qué pasa con la partida guardada al cargar.

### ADR

**0025**, en el mismo cambio que lo implementa: el puerto `Emulator` guarda y carga estados (y solo la app los carga); los estados son de cada ROM y van con su huella; cargar un estado no escribe el `.sav` hasta que el juego guarde; y por qué no se repone la partida guardada como en LinkCable.

## Pruebas

Con TDD, como siempre. Lo que no puede faltar:

- **Anfitrión** (con el emulador falso de `test/engine/fakes.ts`, que gana los dos métodos):
  - guardar y cargar cada hueco, y cargar un hueco vacío;
  - deshacer solo tras una carga, una sola vez;
  - tras cargar, el guardado periódico y el de cerrar no escriben el `.sav`; tras guardar dentro del juego, sí, y antes se hace la copia de seguridad;
  - la carga espera a un guardado en curso;
  - una huella distinta o un rechazo del núcleo dejan el juego como estaba;
  - un hueco fuera de 1–4 se ignora.
- **Adaptador** (con la DLL real, se salta si no está): guardar, cargar y volver al mismo punto; un estado dañado del mismo tamaño y uno de otro tamaño se rechazan sin tocar el juego. Que tras cargar la memoria de guardado es la del estado lo comprueba el script con el juego real: la ROM mínima de los tests no tiene memoria de guardado.
- **Ventana:** atajos con y sin Mayús, al escribir y a pantalla completa; foco tras usar el control con el ratón; hueco guardado corrupto en los ajustes.
- **Con el juego real** (en local; la integración continua no tiene ROM): un script en `tools/` con la ROM y una **copia** del `.sav`. Comprueba que guardar y cargar vuelve al mismo punto (misma memoria tras los mismos fotogramas), que tras cargar la memoria de guardado es la del estado y que el `.sav` no se escribe. No intenta guardar dentro del juego: llevar el menú con pulsaciones es frágil y depende de dónde esté la partida. *(Decisión de diseño.)*

Que un guardado dentro del juego después de cargar no se descuadra no depende de ss-link: melonDS repone juntas la RAM y la memoria de guardado del estado, así que es como seguir jugando desde ahí en una consola. Lo que sí depende de ss-link (no escribir el `.sav` hasta que cambie, y escribirlo entero cuando cambie) lo cubren las pruebas del anfitrión. Aun así, antes del PR **el usuario prueba la app**: guarda, carga y deshace en el mapa y en un combate, y repite a mano los escenarios «la promesa de LinkCable» y «sin descuadres».

## Entrega

En commits que dejan la app funcionando: 1) emulador y ADR, 2) anfitrión, mensajes y protección del `.sav`, 3) la barra, los atajos, los ajustes y el README. Un solo PR. Unirlo a `main` lo publica para todos los que tienen la app, así que lo decide el usuario.

## A criterio de quien lo construya

- La forma exacta de los mensajes, de las claves de `Storage` y del archivo del estado (cómo va la huella junto a los datos del núcleo).
- El nombre del archivo de seguridad tras una carga.
- Iconos, textos de ayuda y medidas del control, dentro del aspecto de la barra.
- Si el sonido que quedaba en la cola de la ventana se vacía al cargar.
