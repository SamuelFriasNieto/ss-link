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

**En HeartGold y SoulSilver** todo lo hace el juego, con sus funciones encontradas por huella (ADR 0028): una tarea nuestra del mapa cambia el Pokémon, guarda, pone la escena del intercambio, evoluciona si toca, apunta la Pokédex y vuelve a guardar. **Se guarda dos veces**, como en el juego: la primera, antes de la escena, para que quien cierre la app a mitad no conserve el Pokémon que ya ha dado; la segunda, con la evolución.

**`STATE_LOCK`** (`state-lock.ts`, del núcleo) dice que hay algo en marcha con otro jugador. Mientras, la app no guarda ni carga estados, ni exporta ni importa la partida. Volver atrás después sí se puede: un estado de antes devuelve el Pokémon que se dio, como ya pasaba con las copias de la partida. No se intenta impedir: es entre amigos.

No se cambian, y se dice por qué: el último Pokémon capaz de luchar, los que llevan una carta (lo escrito no se puede comprobar), los que no cuadran por dentro y el Pichu de la oreja picuda, que el juego tampoco deja.

## Alternativas consideradas

- **Abrir la sala de intercambio del propio juego:** habría que imitar toda su comunicación, en cada juego y con su menú, y llevar allí a los dos jugadores.
- **Cambiar los bytes del equipo desde fuera, sin escena:** más corto, pero la evolución, la Pokédex y el guardado los tendríamos que rehacer nosotros.
- **Que el servidor de salas decida:** no conoce los juegos, y seguiría sin saber si cada partida se ha guardado.
- **Guardar solo al final:** cerrar durante la escena repetiría los dos Pokémon.
- **Mandar los Pokémon por `PARTY` o por el estado del panel:** el resumen (ADR 0015) no basta para rehacer uno, y los bytes completos no tienen por qué llegar a toda la sala.

## Consecuencias

- **Queda un hueco.** Si, con los dos juegos ya parados, se corta la conexión, o uno cierra la app o sale de la sala, justo entre que el otro empieza y él se entera, uno lo hace y el otro no. Entre dos partes con una conexión que puede fallar no se puede cerrar del todo; dura lo que tarda un mensaje.
- El primer guardado tarda unos 16 segundos a 1×, con el mapa quieto. Quien cierre la app en ese rato conserva su partida de antes, con el Pokémon que daba, y el otro se queda con el cambio hecho. La app avisa de que no se cierre.
- Mientras dura no hay ningún diálogo de la app: la evolución necesita las teclas del juego.
- Solo se cambia con quien tenga las mismas `rules` y el mismo `format`, en cualquier idioma. Los demás juegos no ofrecen `TRADE` todavía (#597), y el panel dice por qué.
- Una app anterior no abre el canal: con ella, el botón sale apagado.
- Probado con SoulSilver de España y europea (`tools/trade`, y dos apps en una sala). **Falta HeartGold**, sin ROM a mano: usa el mismo código y los mismos datos.
