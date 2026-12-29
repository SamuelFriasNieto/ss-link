# 0028. Amigos en el mapa, con personajes del propio juego

- Fecha: 2026-12-13
- Revisado: 2026-12-25, con Blanco y Negro (#349).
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

- **Llevan los modelos de Calem y Serena como rivales** (147 y 148), que son los del aspecto de fábrica sin sombrero. Los del jugador se montan por piezas con su ropa y ocupan mucho más.
- **Los modelos se piden al crear a cada uno**, y eso gasta memoria del juego: antes se comprueba que cabe uno más, y se dejan siempre seis huecos de personaje para los suyos.
- **No se usa la función que quita a un personaje y descarga su modelo**: lo descarga cuando aún se está dibujando, y con uno pedido así el juego se cuelga. Se usa la que solo quita al personaje. Lo mismo hace el juego con los de una zona al pasar andando a otra, así que los nuestros llevan la marca de los que se quedan.
- **Al volver de un combate siguen, pero sin modelo**, porque el juego solo carga los de los suyos. Se quitan y se hacen otra vez.
- **A los que van en bici, en patines o montados se les ve correr a su velocidad**, y a los que hacen Surf, nadar: el mismo modelo, corriendo hundido hasta la cintura. Los modelos de fábrica no saben hacer nada más, y los Pokémon que se montan gastarían la memoria que hace falta para los amigos.
- **En las calles de Luminalia el jugador va por raíles y los nuestros no:** se les pone en las coordenadas del mapa, que el juego dibuja igual. Hacia dónde mira el jugador sí hay que pasarlo del raíl al mapa.
- **No hay órdenes de andar que dar:** se escribe dónde está cada uno en cada fotograma, a paso constante hacia lo último que mandó.

**`Memory.read` y `SessionContext.memory` pueden leer solo un trozo** (`MemoryPart`). Esto lee en cada fotograma, y copiar los 4 MB costaba 0,65 ms cada vez.

## Alternativas consideradas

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
- Comprobado con X e Y Europa: lo que repite `tools/overworld`, con siete amigos y guardando de verdad; Surf con el jugador también en el agua; y dos apps en una sala, una con cada juego, en Luminalia. **Falta** cruzar a pie de una calle de Luminalia a otra: en las partidas de prueba la historia aún corta el paso.
- **Diamante y Platino se ven entre ellos:** comparten mundo, y los mapas 0 a 558 son el mismo sitio en los dos salvo el 454 y el 464, que Platino usa para otra cosa. Esos dos están en `hiddenMaps` de Diamante: allí no se ve a nadie, tampoco entre dos Diamante.
- `tools/overworld` repite esa comprobación con el juego real. Hay que pasarla al tocar `overworld/` o al subir de versión del núcleo.
- Cuesta 0,17 ms por fotograma con siete amigos.
- **Es la única parte de la app que ejecuta código en el juego.** `GameCaller` solo lo usan los motores: si otra cosa lo necesita (intercambios, combates), será por una capacidad del motor, con su ADR.
- Al hablar con alguien, los amigos desaparecen un momento.
- Un personaje del juego con un número del 232 al 238 se borraría. No se conoce ninguno.
- Los estados de guardado pueden llevar dentro nuestro código y algún amigo. Al cargarlos, se limpia el amigo y se actualiza el código.
- Quien implemente `Memory` (la web, ADR 0007) tiene que aceptar `part`.
