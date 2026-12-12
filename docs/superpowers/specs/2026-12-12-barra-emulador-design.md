# Barra del emulador: velocidad, sonido y pantallas (diseño)

- Fecha: 2026-12-12
- Estado: aprobado (2026-12-12)
- Parte de: `main` con el PR #6 integrado

## Intención

El usuario quiere que ss-link tenga las comodidades generales de emulador que ofrece la barra de LinkCable: no las de cada juego, sino velocidad, sonido y colocación de las pantallas. Hoy en ss-link todo eso es fijo.

Lo que pidió el usuario:

- las opciones generales de la barra de LinkCable (mandó una captura: SoulSilver, guardado, 4×, sonido, pantalla completa, tamaño, tamaño de la pantalla de arriba y «lado a lado, arriba mayor»);
- que el sonido se mantenga a 1× aunque el juego vaya acelerado, **activado por defecto**;
- subir la resolución, en el bloque siguiente.

Es el primero de cuatro bloques, en el orden que aprobó el usuario: **1. esta barra**, 2. resolución, 3. la partida (importar, exportar, recargar, recuperación, estados), 4. teclas, mando, turbo y filtros. Cada uno con su diseño.

## Objetivos

1. Cambiar la velocidad del juego entre 0,5× y 5×, desde la barra o con el teclado.
2. Que la música y los efectos suenen a su velocidad y tono normales a cualquier velocidad del juego.
3. Silenciar y regular el volumen.
4. Elegir cómo se colocan las dos pantallas y cuánto ocupa cada una, y jugar a pantalla completa.
5. Ver cuándo se guardó la partida por última vez.
6. Que todo se recuerde entre sesiones.

### Cómo sabremos que funciona

- En el PC del usuario, con SoulSilver y andando por el mapa, 3× se mantiene de verdad con los paneles abiertos.
- A 2×, 3× y 4×, la música del mapa dura y suena como a 1×, sin chasquidos. Lo mismo en un combate, con efectos y gritos.
- Si el PC no llega a la velocidad elegida, la barra dice a cuál va y el sonido sigue limpio.
- El táctil acierta en todas las disposiciones y tamaños, también a pantalla completa.
- Después de usar cualquier control de la barra con el ratón, las flechas y Enter vuelven a mover el juego.
- Al cerrar y abrir la app, todo está como se dejó.
- A 5×, un amigo de la sala recibe la posición al mismo ritmo que a 1×.

## Fuera de alcance

- Resolución, partida, teclas, mando, turbo y filtros: son los bloques siguientes.
- Volumen separado de música y efectos.
- La vista «Fused» de LinkCable, partidas en Google Drive, Events, Time y Gameplay.
- Escribir nada de un juego concreto. Lo único que se toca es el programa de sonido, que es de la consola.

## Lo que sería un fracaso aunque funcione

- Que acelerar estropee o pierda una partida guardada.
- Que el parche de sonido cuelgue un juego, o que cambie la ROM del disco.
- Que una tecla del juego accione la barra sin querer, o que un deslizador se quede con las flechas.
- Que jugar acelerado multiplique los mensajes al servidor de salas.
- Que una consola futura de una sola pantalla obligue a rehacer la barra.

## Lo que se ha comprobado

Pruebas desechables con el PC del usuario (Ryzen 5 5600X), su SoulSilver y una copia de la partida. Medidas sin ventana ni paneles, así que en la app serán algo peores.

| Prueba | Resultado |
|---|---|
| Velocidad máxima hoy, andando por el mapa | 1,8×–2,7× |
| Igual, pero aceptando las opciones que anuncia el núcleo | 3,7×–5,9× |
| Música a 4× y 2,5× con el sonido frenado, comparada con 1× real | parecido 0,69 y 0,70 (un control a 1× da 0,72; a 4× sin frenar, 0,08) |
| El mismo programa de sonido en el SoulSilver inglés | idéntico byte a byte |

- **Por qué hoy va lento.** El adaptador rechaza las opciones del núcleo y este arranca sin JIT, su modo rápido. Basta con aceptarlas: con los valores por defecto el JIT se activa.
- **5× no está garantizado** ni en este PC. Por eso la barra enseña la velocidad real.
- **Sin probar:** efectos, gritos, melodías cortas y 0,5× con el sonido frenado. Nadie ha escuchado aún el resultado; solo está medido.

## Enfoques considerados

### Sonido a 1×

- **Frenar el programa de sonido de la consola (elegido).** Casi todos los juegos de DS usan el de Nintendo. A 4× se le hace marcar el compás una de cada cuatro veces y tocar las notas cuatro veces más graves; al reproducirlo a 4× queda como a 1×. Es continuo y vale para música y efectos. A cambio, hay que parchear la copia de la ROM en memoria, y los juegos que no usen ese programa se quedan fuera.
- **Reproducir trozos a 1× saltándose el resto.** Vale para cualquier juego, pero la música suena a cortes y los efectos llegan tarde.
- **Tocar la música por nuestra cuenta** leyendo la ROM. Es reescribir un sintetizador entero, y habría que saber qué suena en cada juego.

### Colocación de las pantallas

- **En la ventana (elegido).** El núcleo sigue dando una sola imagen con las dos pantallas y la ventana las coloca. El cambio es instantáneo y no afecta al emulador.
- **Con las opciones del núcleo.** Tiene disposiciones propias, pero no un reparto libre, y mezcla la colocación con el táctil.

### Dónde vive la barra

- **En la app (elegido),** como la sala (ADR 0013): existe sin ROM, vale para cualquier juego y maneja cosas que un plugin no ve, como el bucle del emulador.
- **Como una funcionalidad.** Solo existiría con un juego cargado y necesitaría puertos nuevos para mandar sobre el motor.

## Lo que verá el usuario

```
┌ [SoulSilver] [Guardado hace 5 min] │ [4× ▾] [Sonido ▾] [⛶] [Tamaño ──●] [Pantalla de arriba ──●] [Lado a lado, arriba mayor ▾] [⇄] ┐
├────────────────────────────────────────────────────────────────────────────────────────────────────────┬─────────────────┤
│   ┌──────────────────────────────┐ ┌──────────────┐                                                    │ Sala            │
│   │                              │ │   táctil     │                                                    │ Estado          │
│   │            arriba            │ └──────────────┘                                                    │ Amigos          │
│   └──────────────────────────────┘                                                                     │ …               │
└────────────────────────────────────────────────────────────────────────────────────────────────────────┴─────────────────┘
```

La barra sustituye a la cabecera actual. Cada control lleva icono y un texto de ayuda con su atajo. Si la ventana es estrecha, los controles pasan a una segunda línea.

**Juego.** Sin ROM dice «Cargar ROM», con «Última ROM» al lado. Con juego, muestra su nombre, y la ruta al pasar el ratón; al pulsarlo se elige otra ROM, como hoy.

**Guardado.** «Guardado hace 5 min» según la fecha real del `.sav` en disco; «Sin guardar» si no existe. Solo informa: las acciones llegan en el bloque 3.

**Velocidad.** Un desplegable con 0,5× · 1× · 1,5× · 2× · 2,5× · 3× · 3,5× · 4× · 4,5× · 5×. Las teclas `,` y `.` bajan y suben un escalón. Si el PC no llega, se lee por ejemplo «5× · va a 4,1×».

**Sonido.** El icono silencia. El desplegable tiene el volumen (0–100 %) y la casilla **«Música y efectos a 1×»**, marcada de fábrica. Sin marcar, la música va a la velocidad del juego, con su tono normal. Si el juego no lo permite, la casilla sale desactivada con el motivo y se comporta como sin marcar.

**Pantalla completa.** Solo se ven las pantallas del juego, sin barra ni paneles. Se sale con `Esc`. Los atajos siguen funcionando y, como la barra no se ve, un aviso breve sobre el juego dice el cambio («4×»).

**Tamaño.** Del 50 % al 100 % del hueco disponible.

**Pantalla de arriba.** Su parte del total, del 25 % al 75 %.

**Disposición:**

| Opción | Dirección | Parte de arriba |
|---|---|---|
| Apiladas (de fábrica, como hoy) | vertical | 50 % |
| Apiladas, arriba mayor | vertical | 65 % |
| Apiladas, táctil mayor | vertical | 35 % |
| Lado a lado | horizontal | 50 % |
| Lado a lado, arriba mayor | horizontal | 65 % |
| Lado a lado, táctil mayor | horizontal | 35 % |
| Lado a lado, táctil a la izquierda | horizontal, intercambiadas | 50 % |

Mover el deslizador cambia solo el nombre que muestra el desplegable. **Intercambiar** (`⇄` o la tecla `E`) pone cada pantalla en el hueco de la otra, con su tamaño: sirve para agrandar el táctil un momento y volver.

Los controles de pantallas no aparecen si la consola tiene una sola.

### Teclado y foco

- `,` `.` y `E` no hacen nada mientras se escribe en un campo de texto.
- Al soltar un deslizador, elegir en un desplegable o pulsar un botón **con el ratón**, el foco vuelve al juego. Quien navega con el tabulador conserva el foco donde lo puso.
- Enter es Start: nunca debe accionar un botón que se quedó con el foco tras un clic.

## Diseño

### Velocidad (motor)

- La ventana manda un mensaje nuevo, `playback`, con la velocidad y si el sonido va a 1×. Lo manda al conectar con cada motor y en cada cambio. El motor lo valida: solo acepta las velocidades de la lista.
- El bucle del anfitrión multiplica el tiempo transcurrido por la velocidad. El límite de recuperación crece con ella y, como hoy, si no se llega no se acumula retraso. Entre tandas hay que dejar pasar los mensajes: los controles no pueden ir con retraso.
- A la ventana se envían como mucho unos 60 fotogramas por segundo, sea cual sea la velocidad.
- El motor informa una vez por segundo de la velocidad real.
- Lo que hoy cuenta fotogramas pasa a depender del **tiempo real**:
  - el guardado, cada 5 segundos;
  - el evento `frame` de los plugins, que no pasa de su ritmo normal (unas 60 veces por segundo) aunque se emulen 300; por debajo de 1× llega menos a menudo, uno por fotograma. Así los paneles y el envío a los amigos no cambian, y ninguna funcionalidad tiene que saber que existe la velocidad.

### Opciones del núcleo (adaptador libretro)

El adaptador acepta la lista de opciones que anuncia el núcleo y responde con un mapa que recibe al crearse; lo que no esté en el mapa queda en su valor por defecto. Aquí basta con un mapa vacío. El bloque de la resolución usará lo mismo.

### Sonido a 1× (sistema DS + motor)

- **El parche es de la consola:** vive en `systems/nds`, como función pura. Busca por patrones el programa de sonido en el ARM7 de la ROM y devuelve qué bytes cambiar, o nada si no lo reconoce o si un patrón aparece más de una vez. Nunca parchea a medias.
- **Dos puntos:** la función que calcula el tono de cada canal y la que se ejecuta con el temporizador del compás. En la prueba, el código añadido iba en una zona de la memoria principal que el juego no usó. Es mejor que quepa en la propia ROM, reescribiendo más compacta la función del tono (71 instrucciones); eso está **sin probar**. Si no cabe, se usa la memoria principal, comprobando antes que la zona está libre.
- **Un solo dato variable:** el factor, en una palabra de la memoria principal que ningún juego use. **Si vale 0 se toma como 1×**, para que la ROM parcheada funcione aunque nadie escriba el factor.
- El anfitrión aplica los cambios a su copia en memoria **después de identificar la ROM**, para que su huella no cambie, y antes de dársela al emulador.
- El sonido que sale del emulador se reduce por el mismo factor antes de mandarlo a la ventana, que siempre recibe un flujo a ritmo normal.
- **El factor sigue a la velocidad real, no a la elegida.** Si se elige 5× y se llega a 4×, usar 5 dejaría huecos en el sonido.
- **Cuando no se puede o no se quiere** (programa no reconocido, o casilla sin marcar), el sonido se comprime en el tiempo conservando el tono. También es una función pura del motor.
- Los gritos pueden ir por otro camino (un canal lanzado directamente, sin pasar por el cálculo del tono). Si es así, el parche tiene que cubrirlo también.

**Efecto conocido:** cuando el juego espera a que termine una melodía, esa espera dura lo mismo que a 1×. Es lo esperable con esta opción, y quien lo prefiera puede desmarcar la casilla.

### Cambios en los contratos del núcleo (con ADR)

- `SystemPlugin` gana dos cosas:
  - `screens`: los rectángulos de cada pantalla dentro de la imagen y cuál es táctil. En DS, dos de 256×192;
  - de forma opcional, la preparación del sonido: los cambios en la ROM y dónde se escribe el factor.
- `Memory` gana la escritura en una región. Estaba prevista en el diseño de la arquitectura.
- `Storage` gana la fecha de la última escritura de una clave.
- El evento `frame` pasa a significar «el juego ha avanzado, a ritmo normal», no «un fotograma emulado».
- El mensaje `session` lleva las pantallas, si el sonido a 1× es posible y la fecha del guardado. Cada guardado avisa con un mensaje nuevo.

Dos ADR en el mismo cambio que los implementa: **0019**, velocidad y sonido a 1× (parche, factor, escritura en memoria, ritmo de `frame`); **0020**, la barra es de la app y las pantallas las declara el sistema.

### Ventana

- **Cada pantalla es un lienzo propio**, pintado con su parte de la imagen. Dónde va cada uno lo calcula una función pura a partir del hueco, la disposición, el reparto y el tamaño, sin deformar ninguna pantalla.
- **El táctil** escucha solo en el lienzo táctil y traduce a las coordenadas de la imagen completa, que es lo que espera el núcleo. Arrastrar fuera lo deja en el borde.
- El hueco del juego ocupa lo que sobra y los paneles pasan a una columna de ancho fijo con su propio desplazamiento. Hoy es al revés.
- **Ajustes** en `localStorage`, como los de la sala, con validación: un valor que no se entienda vuelve al de fábrica sin afectar a los demás. Se recuerdan velocidad, volumen, silencio, sonido a 1×, tamaño, reparto, disposición e intercambio. La pantalla completa, no.
- Los atajos son acciones de la app, separadas de los botones de la consola, para que el bloque 4 pueda cambiarlos.
- `--screenshot` copia el lienzo `#screen` cuando Windows no deja capturar: hay que adaptarlo a dos lienzos.

## Pruebas

Con TDD, como siempre. Lo que no puede faltar:

- **Motor:** cuántos fotogramas se emulan por velocidad; ritmo de `frame` y del guardado a 5×; límite de recuperación; velocidades no válidas; máximo de fotogramas enviados.
- **Parche:** con una ROM sintética: reconoce, no reconoce, patrón repetido, y que sin factor se comporte como 1×.
- **Sonido:** duración y tono de salida a cada velocidad con una señal conocida, en las dos formas.
- **Pantallas:** todas las disposiciones en huecos anchos y altos; el táctil en cada una, con intercambio y arrastrando fuera.
- **Barra:** foco tras usar el ratón, atajos al escribir, ajustes corruptos y consola de una pantalla.
- **Con el juego real** (en local; la integración continua no tiene ROM): un script en `tools/` que repita la comparación de sonido entre 1× y otras velocidades, siempre con una **copia** del `.sav`.

Antes del PR, el usuario prueba la app: escucha música, un combate, un grito y una melodía corta a 1×, 2× y 4×. Es lo que los tests no cubren.

## Entrega

En commits que dejan la app funcionando: 1) opciones del núcleo y velocidad, 2) sonido, 3) pantallas, 4) la barra completa, guardado y ajustes. Un solo PR. Unirlo a `main` lo publica para todos los que tienen la app, así que lo decide el usuario. El README estrena una sección de la barra y los atajos en la tabla de teclas.

## A criterio de quien lo construya

- Forma exacta de los mensajes y de los tipos, siempre que cubran lo descrito.
- Dónde va la palabra del factor, comprobando que está libre en los juegos que tenemos.
- Cómo se suaviza la velocidad real para que el tono no oscile.
- Algoritmo para comprimir el sonido conservando el tono.
- Iconos (dibujados en el proyecto o una librería ligera), colores y medidas, dentro del aspecto actual.
- Saltarse la conversión de los fotogramas que no se van a enseñar, si hace falta para llegar a la velocidad.
