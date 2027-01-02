# 0038. Combates en pareja con el modo por conexión del juego y un solo código para todas las versiones

- Fecha: 2026-12-14

## Contexto

La pareja comparte la historia (ADR 0030), pero cada uno pelea solo. El usuario quiere pelear los combates de la historia con su compañero, desde donde esté cada uno, y que funcione en todas las versiones de HeartGold y SoulSilver **con un solo código**. El mismo código sirve para Platino, con sus datos y sus huellas (#223).

## Decisión

**La familia gana la capacidad `DUO_BATTLE`** (`DuoBattle`). Quien la usa decide con quién y lleva los paquetes de un juego al otro; quien la implementa decide cuándo y cómo, sin saber de salas.

**El combate es el que el juego ya trae para dos consolas conectadas contra dos entrenadores.** Un solo juego, el del retado, lo decide todo, y el otro lo sigue. El juego se lo daría al de la versión más alta del código de combate (cada uno manda la suya, paquete 24, y si empatan lleva el combate el retado): no todas las ediciones e idiomas tienen la misma (Diamante España, `0x120`; Perla Europa, `0x110`). Por eso los datos de ese paquete llegan a cero a los dos juegos (`wire.ts`).

**Contra un entrenador solo, su equipo se reparte entre los dos lados,** porque este modo pide un equipo para cada uno (con un número impar, el primero lleva uno más). El juego solo busca relevo en el equipo del lado que se queda vacío, así que se lo pasamos nosotros (`relief.ts`, #317): al caer el último de un lado, entra en él el primero que espere en el otro, y en su sitio queda un debilitado. Si caen los dos y solo espera uno, se queda en su lado. Cada juego lo calcula por su cuenta con las órdenes del combate, que son las mismas y en el mismo orden para los dos: no se manda nada nuevo. Con una app anterior al otro lado el combate acaba igual; solo su panel del rival y parte de su experiencia pueden no cuadrar. Contra dos entrenadores, cada uno saca a los suyos.

**Se ejecuta código nuestro dentro del juego**, en la memoria que declara libre, delante del de los amigos del mapa (ADR 0028):

- **El conector:** ocho funciones de comunicación del juego se sustituyen. Lo que manda va a una cola y lo que llega se lo entrega el juego a sí mismo. Sin un combate en pareja contestan lo mismo que el juego sin conexión.
- **La espera:** todos los combates de la historia pasan por un sitio. Ahí se retienen los de entrenador hasta que se decide si son a solas.
- **El cierre:** antes de que el juego copie el resultado a la partida, se le pone delante lo que esa partida ya tenía, con sus Pokémon que han luchado al día. No añade ni quita ninguno. Si se gana sin nadie en pie, el primero se queda con 1 PS, antes de volver al mapa: HG/SS se cuelga si no hay quien siga al jugador. Además se guarda una copia antes de empezar y, si la ficha o quiénes son los Pokémon no coinciden al volver, se restaura.

**Ninguna dirección del juego está escrita.** Las funciones se buscan por su huella, y los datos se leen del código encontrado. Si una no aparece exactamente una vez, en esa versión no hay combates en pareja y no se toca nada. `versions/*.json` no cambia, y un test (`packages/engines/pokemon-gen4/src/testing/one-code.test.ts`) impide que el código mire qué versión es. Como las direcciones van dentro del código, este se ensambla al arrancar (`thumb-asm.ts`, del sistema `nds`, que también guarda la búsqueda por huella: sirven a cualquier juego de DS).

**En Blanco y Negro** (`engines/pokemon-gen5/src/duo-battle/`, #351) la idea es la misma y casi todo lo demás es otro código:

- **La conexión** son cuatro funciones que se sustituyen mientras dura el combate (las dos que mandan, quién es cada uno y cuántos hay), y los puntos en los que un juego espera al otro, que se le contestan cuando han llegado los dos.
- **Un entrenador solo ocupa los dos puestos de su lado:** en este modo el juego admite que dos puestos sean del mismo participante, y busca relevo en el equipo entero. No hace falta repartirlo ni el relevo de la 4.ª generación.
- **El combate del compañero** es un evento de entrenador que crea su propio juego. El que está retenido se convierte en su sitio, sin otro.
- **La experiencia** la calcula el juego, pero solo en el del retado y mal. Se apunta lo que calcula con la parte y el tope de cada uno (ADR 0044 y 0056) y se reparte en los dos al acabar, antes de que cada juego mire las evoluciones.
- **Si cualquiera de los dos se va a mitad, los dos vuelven a antes del combate** (ADR 0039), y el retado lo pelea a solas. Nadie contesta por el que falta, como sí se hace en la 4.ª generación: el juego del retado espera lo de los dos en cada paso, y contestar por el otro es otro combate que mantener. Cuesta repetir el combate.

**En X e Y** (`engines/pokemon-gen6/src/duo-battle/`, #454) también es el combate de dos consolas contra dos entrenadores, y el juego hace más por su cuenta:

- **La conexión** son diecisiete funciones que se sustituyen mientras dura el combate, y se devuelven al acabar. Lo que había va guardado al lado, en nuestra memoria (ADR 0074): un estado guardado puede traerlas cambiadas.
- **El combate se retiene en la clase de su evento,** en la función que el juego llama en cada fotograma. Ahí se espera dos veces: antes de empezar, a que se decida si es a solas, y antes de cobrar, a que los dos juegos sepan cómo ha acabado. Las dos esperas tienen límite: si la app deja de contestar, el juego sigue solo.
- **La experiencia se apunta y se reparte al acabar,** en los dos juegos, cada uno a los suyos y con su reparto y su tope. Los dos hacen la cuenta entera del combate, y si cada juego la diera al caer un rival, como hace solo, sus Pokémon dejarían de ser iguales en las dos cuentas: la del compañero se paraba ahí, y se quedaba sin el resto de la experiencia y sin sus movimientos. Por eso los movimientos se aprenden también al acabar, y el que no cabe lo pregunta la app.
- **El premio y las evoluciones los lleva cada juego.** Solo hay que decirle al del compañero que han perdido: el suyo cree que ha ganado.
- **Un entrenador solo ocupa los dos puestos de su lado,** como en Blanco y Negro, con cuatro cambios en `DllBattle`.
- **Si cualquiera de los dos se va a mitad, los dos vuelven a antes del combate,** como en Blanco y Negro.

**En Esmeralda** (`engines/pokemon-gen3/src/duo-battle/`, #491) **no es el combate por cable, y cada uno lleva tres Pokémon.** El de la Torre Batalla para dos consolas coge los nombres, los dibujos y la forma de luchar de las tablas del Frente, y por cable el juego no da experiencia ni premio, no deja usar la bolsa y no cuenta las mejoras de las medallas: habría que cambiarlo en muchos sitios. Se usa el que el juego tiene para luchar junto a Máximo en Algaria:

- **El juego del retado lo lleva entero.** Este juego separa quien calcula el combate de quien lo enseña: a cada combatiente le manda órdenes y espera a que las acabe. Las órdenes viajan, y el juego del compañero, con la cuenta del combate parada, las repite en su pantalla. Lo único que manda es lo que elige su jugador. Es lo mismo que hace el juego por cable, con lo que una ROM española y una inglesa luchan juntas: los textos los pone cada una en su idioma, menos lo que dicen los entrenadores al perder, que llega en el del retado.
- **Tres Pokémon cada uno**, los tres primeros que puedan luchar: en este modo el juego parte los seis huecos del equipo en dos mitades. Más pediría otro combate.
- **Un entrenador solo ocupa los dos puestos de su lado** y saca a los dos del mismo equipo, entero. Si solo lleva uno, se le presta otro parecido.
- **Sin sitio libre en el programa, el código va en el hueco del final de la ROM.** Los cambios que duran lo que un combate se apuntan antes con lo que había (`Loans`), también en ese hueco: los estados guardados no llevan la ROM, y una sesión que se cortó a mitad dejaría el juego cambiado.
- **La experiencia se apunta y se reparte al acabar**, en los dos, como en X e Y.
- **Si cualquiera de los dos se va a mitad, los dos vuelven a antes del combate,** como en Blanco y Negro.
- **Junto a Máximo, el compañero ocupa su sitio.** El juego ya ha apartado el equipo y ha dejado a los tres elegidos.

## Alternativas consideradas

- **Un combate con acompañante en cada juego,** pasando solo lo que elige cada uno: son dos combates calculados por separado, y una diferencia cualquiera daría resultados distintos.
- **Tablas de direcciones por versión:** solo valdría para las de la lista, y el usuario no quiere código ni datos distintos para cada una.
- **Un solo equipo para los dos lados,** como en los dobles de un entrenador: con `MULTI`, el juego no mira a quién ha sacado ya el otro lado, y podría sacar dos veces al mismo.
- **Mandar el relevo del retado al compañero:** un paquete nuevo haría que una app anterior diera al otro por ido (ADR 0057), y no hace falta.
- **Volver al mapa por el camino del combate por conexión:** apunta el resultado en un historial que aquí no existe, y el juego se cuelga.
- **Devolver sus datos al compañero desde fuera del juego:** si se llega tarde, su partida acaba con el nombre y el dinero del otro. Pasó en la prueba.

## Consecuencias

- Comprobado con el juego real (`tools/duo-battle`): ganar, perder y a solas, con SoulSilver España, con SoulSilver Europa (inglés) y mezclados, a 1× y con el retraso equivalente a 4×, con Platino España y Europa (inglés), con Diamante España, con Perla Europa (inglés) y con las dos mezcladas, cada una de retada. **Falta HeartGold y cualquier otro idioma**: `--huellas` dice en un momento si una ROM vale.
- En X e Y, comprobado con `tools/duo-battle/xy.ts`, con cada juego de retado: ganar, perder, relevo, un entrenador solo, con un Pokémon prestado, a solas, irse cualquiera, un acompañante, una megaevolución por jugador y un combate de la historia con su escena. Sin comprobar: las ROMs que no son las europeas 1.0.
- En Esmeralda, comprobado con `tools/duo-battle/gba.ts` en España y EE. UU. (inglés), cada una con la suya y las dos mezcladas: ganar, perder, relevo, un entrenador solo, con un Pokémon prestado, un combate doble, a solas, irse cualquiera, Máximo, y que en la partida guardada solo cambie lo del combate. No hay salvajes en pareja (ADR 0050) ni combates de un jugador contra otro (ADR 0059).
- En la 4.ª y la 5.ª generación, en este modo el juego no da experiencia ni premio: los reparte nuestro código al acabar el combate, y el premio el motor al volver al mapa.
- **No se puede guardar un estado durante un combate en pareja** (lo impide el anfitrión de la app): al cargarlo no habría nadie al otro lado, y cerrar ese combate cuelga el juego. Cargar uno de antes cuenta como irse.
- Si algo falla antes de empezar, el combate del retado vuelve a como estaba (se guarda una copia) y se suelta lo de la conexión. Lo prueban `duel.test.ts` con un juego de mentira y `tools/duo-battle` con el de verdad.
- El tipo de combate que usamos es el de la Frontera Batalla, y el juego pintaba en la pantalla táctil el fondo de allí. En cada combate en pareja, al cargarse el código del combate, se cambia la comprobación `BattleSystem_IsInFrontier` (por su huella, con `writeCode`) para que conteste que no: solo decide el dibujo de esa pantalla. Platino no tiene esa función: se cambian los siete sitios que miran el tipo para dibujarla. En Diamante no hay nada que cambiar. El escenario del combate (fondo y suelo) viaja en la invitación, y el compañero pelea en el mismo que el retado.
- El juego del compañero se entera del resultado porque el del retado se lo manda. Al ganar no siempre lo hace: ni contra salvajes ni, en Diamante, contra entrenadores, porque a su guion de victoria le falta esa orden (Platino se la añadió). Si se pierde sí llega. Por eso, si el combate se cierra sin resultado, el motor pone que ha ganado; sin él no habría experiencia ni evoluciones.
- `DuoBattle.phase()` dice `busy` en otro combate, que es pasajero; `available()` solo da motivos que duran, y el panel los enseña junto a la pareja.
- Un estado guardado puede llevar dentro nuestro código. Las direcciones encontradas van en el propio bloque, para reconocerlo al cargarlo en otra sesión.
- Cada función admite una lista de huellas alternativas sin nombre de juego. Cada alternativa lleva sus desplazamientos de lectura. Se usa la que aparece exactamente una vez en el trozo indicado por el programa (ADR 0008). Si ninguna sirve, se desactiva la capacidad que la necesita. Los números que van escritos en nuestro código (los campos del combate) son los de los datos del programa, y se le dan al ensamblarlo.
