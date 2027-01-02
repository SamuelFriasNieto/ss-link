# 0082. Intercambiar Pokémon: los dos juegos se paran, y la escena y el guardado son del juego

- Fecha: 2026-12-31

## Contexto

Dos amigos de la sala quieren cambiarse un Pokémon del equipo, con sus evoluciones (#530). El juego ya sabe hacerlo, pero solo desde sus salas de comunicación. Un intercambio toca dos partidas a la vez: si una lo hace y la otra no, un Pokémon se pierde o queda repetido. No hay un tercero que decida: el servidor de salas solo reparte mensajes.

## Decisión

La familia Pokémon define la capacidad **`TRADE`** (`trade.ts`): estado, equipo, preparar, seguir, soltar. La usa el panel de amigos, que pone de acuerdo a los dos por su canal **`friend-panel.trade`** (`logic/trade/wire.ts`). Los Pokémon viajan enteros (`WirePokemon`, con los bytes del juego) y solo a quien se le ofrecen. El panel nunca toca el juego.

**Los dos o ninguno**, en tres pasos:

1. Cada uno ofrece uno y dice que sí a **los dos Pokémon que ve**: cada oferta lleva su número, y cambiarla, retirar el sí o no poder prepararse le da otro número y anula lo aceptado, también lo que aún viaja.
2. Con los dos síes, cada motor para su juego en el mapa (`prepare`). Aún no se ha tocado nada, y se puede soltar sin dejar rastro. Con el juego parado, se lo dice al otro (`prepared`), y lo repite.
3. Un juego empieza (`go`) cuando el suyo está parado y sabe que el del otro también. Desde ahí ya no depende de la sala: acaba aunque el otro se vaya. Si a uno no le llegó la respuesta, vuelve a preguntar, y quien ya lo hizo se lo confirma.

**En la 4.ª generación** todo lo hace el juego, con sus funciones encontradas por huella (ADR 0028): una tarea nuestra del mapa cambia el Pokémon, guarda, pone la escena del intercambio, evoluciona si toca, apunta la Pokédex y vuelve a guardar. **Se guarda dos veces**, como en el juego: la primera, antes de la escena, para que quien cierre la app a mitad no conserve el Pokémon que ya ha dado; la segunda, con la evolución.

**En Blanco y Negro** es igual, con un evento del mapa en lugar de una tarea. La escena es la de los intercambios con un personaje, que no necesita la conexión, con los dos Pokémon cambiados. Ese evento del juego nunca llega a mirar si el recibido evoluciona: lo pide el nuestro, con las funciones del juego y diciéndole por quién se cambia, porque Karrablast y Shelmet solo evolucionan el uno por el otro.

**En X e Y** también es un evento del mapa, en memoria pedida a la consola (ADR 0074). El juego no tiene uno que se pueda reutilizar entero, así que el nuestro da los pasos del intercambio por conexión con sus funciones: lo que el juego apunta en el recibido (su dueño de ahora, la amistad, el recuerdo), la escena, la evolución y los dos guardados. En las calles de Ciudad Luminalia no se puede: guardar allí estropea la partida (ADR 0077).

Lo que hace la app es común a los motores (`GameTrade`, de la familia): qué se puede dar, escribir el bloque y seguirlo. Cada motor pone su código y lo que su juego no conoce.

**Los cinco juegos de la 4.ª generación se cambian entre sí**, como en las consolas: `TradeStatus.rules` es el mismo en todos, y no el de los combates, que sí separa los programas. Cada motor rechaza al recibirlo lo que su juego no conoce (`refuses`), con el motivo: objetos que no existen en él y, en Diamante y Perla, las formas de Rotom, Giratina y Shaymin que llegaron con Platino; Blanco y Negro lo leen de su ROM. Lo ve quien lo recibiría, que no puede aceptar.

**`STATE_LOCK`** (`state-lock.ts`, del núcleo) dice que hay algo en marcha con otro jugador. Mientras, la app no guarda ni carga estados, ni exporta ni importa la partida. Volver atrás después sí se puede: un estado de antes devuelve el Pokémon que se dio, como ya pasaba con las copias de la partida. No se intenta impedir: es entre amigos.

No se cambian, y se dice por qué: el último Pokémon capaz de luchar, los que llevan una carta (lo escrito no se puede comprobar), los que no cuadran por dentro, lo que el otro juego no conoce y el Pichu de la oreja picuda, que el juego tampoco deja.

## Alternativas consideradas

- **Abrir la sala de intercambio del propio juego:** habría que imitar toda su comunicación, en cada juego y con su menú, y llevar allí a los dos jugadores.
- **Cambiar los bytes del equipo desde fuera, sin escena:** más corto, pero la evolución, la Pokédex y el guardado los tendríamos que rehacer nosotros.
- **Que el servidor de salas decida:** no conoce los juegos, y seguiría sin saber si cada partida se ha guardado.
- **Cambiar solo con el mismo programa**, como en los combates: dejaría sin intercambio a dos amigos con SoulSilver y Platino, y los datos de un Pokémon son los mismos en los cinco.
- **Guardar solo al final:** cerrar durante la escena repetiría los dos Pokémon.
- **Mandar los Pokémon por `PARTY` o por el estado del panel:** el resumen (ADR 0015) no basta para rehacer uno, y los bytes completos no tienen por qué llegar a toda la sala.

## Consecuencias

- **Queda un hueco.** Si, con los dos juegos ya parados, se corta la conexión, o uno cierra la app o sale de la sala, justo entre que el otro empieza y él se entera, uno lo hace y el otro no. Entre dos partes con una conexión que puede fallar no se puede cerrar del todo; dura lo que tarda un mensaje.
- El primer guardado tarda unos 16 segundos a 1×, con el mapa quieto. Quien cierre la app en ese rato conserva su partida de antes, con el Pokémon que daba, y el otro se queda con el cambio hecho. La app avisa de que no se cierre.
- Mientras dura no hay ningún diálogo de la app: la evolución necesita las teclas del juego.
- Solo se cambia con quien tenga las mismas `rules` y el mismo `format`, en cualquier idioma: hoy, los cinco juegos de la 4.ª generación, Blanco con Negro, y X con Y. Rubí Omega, Zafiro Alfa y Esmeralda no ofrecen `TRADE` todavía (#597), y el panel dice por qué.
- Blanco y Negro no guardan si el cartucho tiene la partida de otro: entonces no se puede.
- En el Subsuelo de Sinnoh no se puede: allí el juego ya usa la conexión para lo suyo.
- Una app anterior no abre el canal: con ella, el botón sale apagado.
- Probado con `tools/trade` en SoulSilver, Platino (española e inglesa), Diamante, Perla, Blanco (español e inglés), Negro y X, y con dos apps en una sala. **Faltan HeartGold e Y**, sin ROM a mano: usan el mismo código y los mismos datos que su pareja.
