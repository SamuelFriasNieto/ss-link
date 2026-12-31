# 0028. Amigos en el mapa, con personajes del propio juego

- Fecha: 2026-12-13
- Revisado: 2026-12-25, con Blanco y Negro (#349), y 2026-12-30, con Esmeralda (#488) y con la ropa de cada uno en X e Y (#582).
- Precisado por 0036: los amigos siguen en el mapa durante los diálogos que no guardan.
- Precisado por 0049: cada amigo lleva detrás su Pokémon, con los números 239 a 245.

## Contexto

El usuario quiere ver a los demás jugadores de la sala andando por su mapa, y que funcione entre versiones de HeartGold y SoulSilver. Platino tiene el mismo mapa por dentro (#217).

- **Para que se vean bien tienen que ser personajes del juego.** Dibujados encima de la imagen taparían casas, árboles y menús.
- **Crear un personaje exige llamar a funciones del juego.** Moverlo no: basta con escribirle órdenes en su memoria. Un DeSmuME modificado podría llamarlas desde fuera; melonDS DS no lo permite, y el usuario decidió seguir con él.
- **`Memory.write` no sirve para cambiar código que el juego ya ha ejecutado** (ADR 0021), pero sí para poner código nuevo donde nunca ha habido.
- **El juego guarda en la partida a todos los personajes que hay en el mapa.** Comprobado: con uno nuestro delante al guardar, al reabrir la partida sigue ahí, plantado y sólido.
- **Las direcciones cambian de una versión a otra,** y no tenemos las ROMs para comprobarlas.

## Decisión

**La familia Pokémon gana la capacidad `OVERWORLD`** (`Overworld`), sin respaldo genérico: la ofrece cada motor que sepa.

- `self()` da cómo se te ve: mundo, mapa, casilla, si es exterior, hacia dónde miras, aspecto y paso.
- `show(friends)` recibe en cada `frame` la lista completa de quién debe verse, y devuelve a quién se ve.
- Quien pide decide **a quién** enseñar. El motor decide **cuándo y cómo** es seguro, porque de eso depende la partida.

**El motor de la 4.ª generación la implementa así**, en HG/SS, Platino y Diamante (`packages/engines/pokemon-gen4/src/overworld/`):

- **Encuentra las funciones por su huella** (`game-code.ts`): sus primeras instrucciones, sin los saltos, que son lo que cambia. Si alguna no aparece **exactamente una vez**, en esa versión no se escribe nada. Las huellas son del juego, no de una versión, como la forma del bloque de la partida (ADR 0018).
- **Llama al juego con un trocito de código y un buzón** (`game-call.ts`, de `system-nds`). Van en los últimos 256 bytes de la memoria que el sistema del juego declara libre. El código se engancha a la tarea que mueve al protagonista, se ejecuta una vez dentro del bucle normal del juego y deja la tarea como estaba. El buzón dice también si la función sigue en marcha: crear un personaje puede durar más de un fotograma, y no se pide otra cosa hasta que acaba.
- **Cada amigo es un personaje con un número propio** (del 232 al 238), atravesable y no permanente. El propio código lo marca al crearlo, así que nunca hay uno nuestro sin marca.
- **Con una tarea del mapa en marcha no hay amigos.** Un menú, un diálogo, una puerta o el principio de un combate los quitan a todos, y vuelven al terminar. El juego solo guarda dentro de una tarea de esas, también cuando guarda la historia.
- **Lo que tenga uno de esos números y no toque se borra**, aunque no haya sala: restos de un estado de guardado, de un combate o de una partida.
- Antes del primer cambio se comprueba que el protagonista está donde dice el mapa. Si con un mapa en marcha no cuadra durante 10 segundos, se dice que la versión no se reconoce.
- En el mismo mapa se ve a los amigos hasta a 256 casillas: la casilla la escribe otro jugador, y una disparatada no debe llegar al juego.

**El motor de la 5.ª generación** (`packages/engines/pokemon-gen5/src/overworld/`) lo hace igual, con `GameCaller`, los mismos números y las mismas órdenes, salvo en esto:

- **Los amigos siguen en el mapa mientras se guarda**, y también con menús y diálogos. El juego tiene una marca para que un personaje no entre en la partida, la que pone a los jugadores de la Zona Nexo. Nuestro código la pone en la misma llamada que crea al amigo. Uno nuestro que no la lleve se quita.
- **Al llegar a un mapa no se crea a nadie hasta que el jugador puede moverse:** antes, el juego aún lo está montando.
- **Donde no se anda por casillas** (Ciudad Porcelana, algunos puentes) no hay órdenes que dar: se escribe la posición de cada amigo en cada fotograma, con el sitio exacto que manda (ADR 0029).
- **El Pokémon de Surf es un efecto suelto:** no se va con su personaje, y si se queda sigue escribiendo en su hueco. Se quita antes que a él. Como el juego solo tiene un modelo para todos, los efectos apuntan a una función nuestra que lo coloca antes de cada dibujo.

**El motor de la 6.ª** (`packages/engines/pokemon-gen6/src/overworld/`) sigue al de la 5.ª: los amigos siguen en el mapa mientras se guarda, con la marca del juego que los deja fuera de la partida, puesta en la misma llamada que los crea. Cambia esto:

- **Van con la ropa, el peinado y el tono de piel que lleva cada uno** (`wardrobe.ts`), montados por piezas con los modelos del jugador (2 y 1). La ropa se pide al cargador del juego, en los huecos que él no usa, y solo entonces se crea al amigo: mientras carga (de uno a tres segundos) no se le ve.
- **Quien no cabe vestido lleva los modelos de Calem y Serena como rivales** (147 y 148), los del aspecto de fábrica sin sombrero, que ocupan mucho menos. También quien juega con una app anterior o manda una ropa que el juego no conoce. Caben cinco vestidos en la Ruta 2, de dos a tres en una tienda y los siete en Luminalia. Antes de vestir a uno se mira que en los dos montones de memoria quede lo que el juego gasta al cambiar de zona y el sitio de los modelos sin vestir: si falta, el juego se para.
- **Quien ya va vestido se queda vestido**, aunque llegue otro más cerca: cambiar a uno por otro serían varios segundos sin ver a ninguno de los dos.
- **La ropa se suelta un poco después de quitar a quien la lleva.** Mientras se está dibujando, el juego se cuelga.
- **Los modelos se piden al crear a cada uno**, y eso gasta memoria del juego: antes se comprueba que cabe uno más, y se dejan siempre seis huecos de personaje para los suyos.
- **No se usa la función que quita a un personaje y descarga su modelo**: lo descarga cuando aún se está dibujando, y con uno pedido así el juego se cuelga. Se usa la que solo quita al personaje. Lo mismo hace el juego con los de una zona al pasar andando a otra, así que los nuestros llevan la marca de los que se quedan.
- **Al volver de un combate siguen, pero sin modelo**, porque el juego solo carga los de los suyos. Se quitan y se hacen otra vez.
- **A los que van en bici, en patines o montados se les ve correr a su velocidad**, y a los que hacen Surf, nadar: el mismo modelo, corriendo hundido hasta la cintura. Los modelos de fábrica no saben hacer nada más, y los Pokémon que se montan gastarían la memoria que hace falta para los amigos.
- **En las calles de Luminalia el jugador va por raíles y los nuestros no:** se les pone en las coordenadas del mapa, que el juego dibuja igual. Hacia dónde mira el jugador sí hay que pasarlo del raíl al mapa.
- **No hay órdenes de andar que dar:** se escribe dónde está cada uno en cada fotograma, a paso constante hacia lo último que mandó.

**El motor de la 3.ª** (`packages/engines/pokemon-gen3/src/overworld/`) sigue la misma idea con otra consola. Los amigos (200 a 206) siguen en el mapa mientras se guarda. Cambia esto:

- **El código va al final de la ROM en memoria**, en lo que el juego no usa, y cinco funciones del juego saltan a las nuestras. En la GBA `writeCode` es solo escribir, y como la RAM no guarda punteros a nuestro código, un estado de guardado con amigos se puede abrir en una sesión que aún no lo ha puesto. Salvo el que se guardó con el juego en mitad de nuestro código, así que se pone nada más encenderse la consola. El buzón va en la RAM que el juego no usa.
- **Las funciones van con su dirección en `versions/*.json`**, y antes de escribir se comprueba la huella entera de cada una. Aquí sí tenemos las dos ROMs. Si una no cuadra no se escribe nada.
- **El juego no tiene marca para dejar a un personaje fuera de la partida:** la función que los copia pasa a ser nuestra, y deja vacío el hueco de los amigos.
- **Solo hay 16 personajes a la vez.** Si el juego necesita un hueco y no lo hay, un amigo le cede el suyo; al revés, el amigo no se crea. Así no hay que reservar huecos ni contar los de cada mapa.
- **Chocar con un amigo y pulsar A ante él son dos funciones que no los ven.** Sin la segunda, el juego buscaría el guion de un personaje que no existe.
- **Cada mapa cuenta sus casillas desde cero.** `grid.ts` numera seguidas las de una zona con las conexiones de la ROM, y esa es la casilla de `self()`, con la zona en `area`; `POSITION` sigue dando la del mapa. La vuelta a Hoenn no cierra por dos casillas, así que entre dos mapas que se tocan se cuenta por donde se tocan.
- **La altura viaja en `exact`**, una casilla por nivel sobre el suelo corriente.
- **El que no es como el jugador lleva una copia de su dibujo con otra paleta**, en el lugar de seis muñecos que el juego no usa: los suyos cambiarían los colores del jugador.
- **Bucear viaja como `surf`**, y en un mapa submarino se dibuja buceando. Las dos bicis viajan como `bike`, y se dibuja la de carreras.

**`Memory.read` y `SessionContext.memory` pueden leer solo un trozo** (`MemoryPart`). Esto lee en cada fotograma, y copiar los 4 MB costaba 0,65 ms cada vez.

## Alternativas consideradas

- **Vestir en X e Y a los más cercanos, y no a los primeros:** andando entre varios, se quitarían y se volverían a cargar sin parar.
- **Enseñar en X e Y al amigo sin vestir mientras carga su ropa:** se le vería cambiar de golpe, y serían dos modelos en vez de uno.
- **Cambiar a un DeSmuME modificado, o compilar un melonDS DS propio:** habría que mantener un emulador, y los estados de guardado actuales no valdrían con el primero. No hace falta: desde dentro se puede llamar a cualquier función.
- **Las direcciones de cada versión en `versions/*.json`:** solo valdría para las versiones de la lista, y sin las ROMs no se pueden comprobar.
- **Cambiar la ROM al cargarla, como con el sonido (ADR 0021):** el código del ARM9 va comprimido.
- **Quitar a los amigos solo al guardar:** no hay una señal común a todos los guardados.
- **Limpiar solo al cargar:** la partida abierta en otro emulador o en una consola tendría un personaje de más.

- **En Blanco y Negro, quitar a los amigos al guardar, como en la 4.ª generación:** no protege más, porque la marca ya los deja fuera, y desaparecerían con cada menú y cada cartel.

## Consecuencias

- Comprobado con SoulSilver España y Europa (inglés): aparecer, andar, correr, bici, estados, combates, casas y cambio de zona. También dos apps en una sala, una con cada versión, y a 5×. Al guardar a 5× sin soltar la A y con siete amigos, la partida sale limpia: desde que se toca Guardar, se van en 38 fotogramas y la partida no empieza a escribirse hasta los 322. **Falta HeartGold y cualquier otro idioma.**
- Comprobado con Platino España y Europa (inglés): lo mismo, y también la Plaza Amistad, bajar al Subsuelo (que guarda la partida) y, en España, dos apps en una sala con Surf y con Vuelo. Desde que se abre el menú, se van en 64 fotogramas y la partida no empieza a escribirse hasta los 336.
- Comprobado con Diamante España: lo mismo, con el Subsuelo, y dos apps en una sala, las dos con Diamante (también con Surf) y una con Platino. Falta Vuelo. Los tiempos son los de Platino. Con Perla Europa (inglés), lo mismo sin el Subsuelo, y dos apps, una con cada edición.
- Comprobado con Blanco y Negro España, guardando de verdad: con siete amigos en el mapa, la partida que queda no lleva ninguno, y sin la marca sí. También andar, correr, bici, casas, cambio de zona, menús, bolsa, combates, estados, Vuelo, Surf con el jugador también en el agua, Ciudad Porcelana, la Calle Victoria, cinco puentes y la Zona Nexo sin conexión. **Falta** la C-Gear encendida.
- Comprobado con X e Y Europa: lo que repite `tools/overworld`, con siete amigos y guardando de verdad; Surf con el jugador también en el agua; y dos apps en una sala, una con cada juego, en Luminalia. **Falta** cruzar a pie de una calle de Luminalia a otra: en las partidas de prueba la historia aún corta el paso. La ropa la repite `tools/overworld/outfits.ts` en los dos: aparecer e irse, cambiarse, Surf, otra zona, una puerta, Luminalia, comprarse una gorra en la boutique con ellos delante, combates, pantallas, un estado guardado a media carga y guardar; en Y, también con una jugadora.
- Comprobado con Esmeralda España y EE. UU. (inglés): lo que repite `tools/overworld` (con siete amigos, guardando de verdad, Surf, buceo y un charco que refleja) y dos apps en una sala, una con cada versión. **Falta** Vuelo, y jugar con la chica.
- **Diamante y Platino se ven entre ellos:** comparten mundo, y los mapas 0 a 558 son el mismo sitio en los dos salvo el 454 y el 464, que Platino usa para otra cosa. Esos dos están en `hiddenMaps` de Diamante: allí no se ve a nadie, tampoco entre dos Diamante.
- `tools/overworld` repite esa comprobación con el juego real. Hay que pasarla al tocar `overworld/` o al subir de versión del núcleo.
- Cuesta 0,17 ms por fotograma con siete amigos.
- **Es la única parte de la app que ejecuta código en el juego.** `GameCaller` solo lo usan los motores: si otra cosa lo necesita, será por una capacidad del motor, con su ADR (los combates, 0038; los intercambios, 0082).
- Al hablar con alguien, los amigos desaparecen un momento.
- Un personaje del juego con un número del 232 al 238 se borraría. No se conoce ninguno.
- Los estados de guardado pueden llevar dentro nuestro código y algún amigo. Al cargarlos, se limpia el amigo y se actualiza el código.
- Quien implemente `Memory` (la web, ADR 0007) tiene que aceptar `part`.
