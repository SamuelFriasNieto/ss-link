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

## Alternativas consideradas

- **Un combate con acompañante en cada juego,** pasando solo lo que elige cada uno: son dos combates calculados por separado, y una diferencia cualquiera daría resultados distintos.
- **Tablas de direcciones por versión,** como LinkCable: solo valdría para las de la lista, y el usuario no quiere código ni datos distintos para cada una.
- **Un solo equipo para los dos lados,** como en los dobles de un entrenador: con `MULTI`, el juego no mira a quién ha sacado ya el otro lado, y podría sacar dos veces al mismo.
- **Mandar el relevo del retado al compañero:** un paquete nuevo haría que una app anterior diera al otro por ido (ADR 0057), y no hace falta.
- **Volver al mapa por el camino del combate por conexión:** apunta el resultado en un historial que aquí no existe, y el juego se cuelga.
- **Devolver sus datos al compañero desde fuera del juego:** si se llega tarde, su partida acaba con el nombre y el dinero del otro. Pasó en la prueba.

## Consecuencias

- Comprobado con el juego real (`tools/duo-battle`): ganar, perder y a solas, con SoulSilver España, con SoulSilver Europa (inglés) y mezclados, a 1× y con el retraso equivalente a 4×, con Platino España y Europa (inglés), con Diamante España, con Perla Europa (inglés) y con las dos mezcladas, cada una de retada. **Falta HeartGold y cualquier otro idioma**: `--huellas` dice en un momento si una ROM vale.
- En este modo el juego no da experiencia ni premio: los reparte nuestro código al acabar el combate, y el premio el motor al volver al mapa.
- **No se puede guardar un estado durante un combate en pareja** (lo impide el anfitrión de la app): al cargarlo no habría nadie al otro lado, y cerrar ese combate cuelga el juego. Cargar uno de antes cuenta como irse.
- Si algo falla antes de empezar, el combate del retado vuelve a como estaba (se guarda una copia) y se suelta lo de la conexión. Lo prueban `duel.test.ts` con un juego de mentira y `tools/duo-battle` con el de verdad.
- El tipo de combate que usamos es el de la Frontera Batalla, y el juego pintaba en la pantalla táctil el fondo de allí. En cada combate en pareja, al cargarse el código del combate, se cambia la comprobación `BattleSystem_IsInFrontier` (por su huella, con `writeCode`) para que conteste que no: solo decide el dibujo de esa pantalla. Platino no tiene esa función: se cambian los siete sitios que miran el tipo para dibujarla. En Diamante no hay nada que cambiar. El escenario del combate (fondo y suelo) viaja en la invitación, y el compañero pelea en el mismo que el retado.
- El juego del compañero se entera del resultado porque el del retado se lo manda. Al ganar no siempre lo hace: ni contra salvajes ni, en Diamante, contra entrenadores, porque a su guion de victoria le falta esa orden (Platino se la añadió). Si se pierde sí llega. Por eso, si el combate se cierra sin resultado, el motor pone que ha ganado; sin él no habría experiencia ni evoluciones.
- `DuoBattle.phase()` dice `busy` en otro combate, que es pasajero; `available()` solo da motivos que duran, y el panel los enseña junto a la pareja.
- Un estado guardado puede llevar dentro nuestro código. Las direcciones encontradas van en el propio bloque, para reconocerlo al cargarlo en otra sesión.
- Cada función admite una lista de huellas alternativas sin nombre de juego. Cada alternativa lleva sus desplazamientos de lectura. Se usa la que aparece exactamente una vez en el trozo indicado por el programa (ADR 0008). Si ninguna sirve, se desactiva la capacidad que la necesita. Los números que van escritos en nuestro código (los campos del combate) son los de los datos del programa, y se le dan al ensamblarlo.
