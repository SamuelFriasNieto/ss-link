# 0050. Salvajes en pareja

- Fecha: 2026-12-19
- Amplía: 0057

## Contexto

Los salvajes en pareja (#53, #61, #74) son un combate doble de los dos de la pareja contra dos Pokémon salvajes, en el que cada uno puede capturar. Se montan con lo mismo que los combates en pareja (ADR 0038): el modo por conexión del juego, el conector, la espera, el punto de retorno (ADR 0039) y la red (ADR 0057). Pero no caben en el contrato ni en el formato de hoy:

- **No hay pregunta.** La pareja entra sola si está cerca, libre y con su opción encendida. Quien provoca el encuentro tiene que saberlo **antes** de que el encuentro exista, para retenerlo (y para soltar uno de cada dos).
- **No hay entrenador.** El compañero no puede sacar la entrada ni la música de un entrenador: tienen que llegarle del otro juego.
- **Pasan cosas fuera de los paquetes del juego** y en un momento exacto del combate: a qué salvaje apunta cada Ball, que el compañero vea la Ball, quién ha capturado qué y las Balls que el compañero gasta en la mochila del otro juego. Si llegan desordenadas respecto al combate, las dos consolas se separan.
- `DuoChallenge` solo sabe de entrenadores, y `DuoOutcome` no sabe de capturas.

## Decisión

**La capacidad `DUO_BATTLE` se amplía** (`families/pokemon`), sin romper a quien no la usa:

- `DuoChallenge.wild?: { species: number[]; transition: number; music: number }`: un reto de dos salvajes, con `trainers` vacío. La entrada, la música y las especies son números del juego, como `scene`.
- `expect(partner, wild?)`: `wild` dice que la pareja está cerca y puede unirse a un salvaje ya. Con eso, el motor arma la espera de los encuentros de andar.
- `wildReady?()`: si este juego puede unirse ya a un salvaje (mapa libre, Pokémon que pueden luchar, sin Repelente). Opcional: un motor que no la tiene no ofrece salvajes en pareja, y la app no los ofrece (ADR 0009).
- `drop?()`: anular, sin combate, los salvajes que esperan. Es para cuando la pareja ha encontrado los suyos a la vez y se entra en los de ella.
- `DuoOutcome.caught?: string[]`: los nombres de lo que ha capturado esta partida, para contarlo.

**Quién está cerca lo decide la funcionalidad, con la posición que ya viaja** por el canal del panel (`FriendState`, ADR 0015): mismo mapa y 8 casillas o menos. El motor no sabe de salas ni de posiciones de otros.

**El formato de red del canal `friend-panel.battle` (ADR 0057) se amplía con campos opcionales, sin cambiar `v: 1`:**

- `ready.wild?: true`: puedo unirme ya a un salvaje tuyo. Una app anterior no lo manda, y a ella nunca se la arma: nunca recibe una invitación que no entienda.
- `invite` con `wild: { species, transition, music }` y `trainers: []`.
  - Se contesta sin preguntar a la persona: sí, si su opción está encendida y su juego puede (`wildReady`).
  - Si no contesta en 3 s, a solas.
  - Si se cruzan dos, vale la de número de combate menor: el otro anula sus salvajes (`drop`) y entra en los de la pareja.
- **Lo propio de ss-link durante el combate va dentro de `data`,** como paquetes con tipos reservados (`0xF0` a `0xFF`, que el juego no usa). Todos los manda el retado:
  En los juegos de DS de 4.ª generación:
  - `0xF0`: un Pokémon que ha capturado el compañero (236 bytes), en cuanto lo captura.
  - `0xF1`: una Ball que ha lanzado el compañero (su objeto, 2 bytes): el juego del retado la resta de su propia mochila, y la del compañero no.
  - `0xF2`: una Ball del compañero que se le devuelve sin lanzarse, porque su blanco ya estaba capturado.

  En Blanco y Negro, que ya usaban de `0xF0` a `0xF2` para lo suyo (ADR 0057):
  - `0xF3`: el salvaje que ha capturado el compañero (220 bytes), antes del final del combate.
  - `0xF4`: una Ball que ha lanzado el compañero (su objeto, 2 bytes). Su juego la gasta al recibirlo, y no por su cuenta.

  En X e Y, donde `0xF0` y `0xF1` ya son el saludo y el final (ADR 0038):
  - `0xF2`: lo que decide las capturas en el juego del retado (52 bytes), justo antes del saludo: la hora, el tiempo y el terreno, las marcas del encuentro, el Poder O de captura, cuántas especies tiene y si tiene ya las dos que han salido.
  - `0xF3`: el salvaje que ha capturado el compañero (260 bytes), antes del final del combate.

  En Esmeralda, donde de `0xF0` a `0xF6` ya son los del combate contra entrenadores (ADR 0038):
  - `0xF7`: el salvaje que ha capturado el compañero (100 bytes), justo antes del final.
- Van en la misma fila que los del juego: los ordena el retado, se confirman y se repiten tras un corte como los demás, y nunca llegan al juego (`takeIn` los salta).
- `isSafe` los comprueba como a los del juego: tamaño exacto, que vengan del retado, un objeto posible y, el Pokémon, que se descifre entero.
- El blanco de cada Ball no viaja: lo elige cada uno en el menú de blanco del propio juego, que el retado manda como cualquier otro menú del combate.

## Alternativas consideradas

- **Mensajes propios fuera de `data`:** habría que ordenarlos con los paquetes, confirmarlos y repetirlos tras un corte, que es justo lo que ya hace `data`.
- **Que cada juego mire si el otro está cerca:** cada uno vería una posición distinta del otro en un momento distinto, y podrían retener los dos o ninguno. Decide quien provoca el encuentro, con lo que sabe en ese fotograma.
- **Preguntar «¿Te unes?» como con los entrenadores:** lo descartó #53. Un salvaje sale muy a menudo, y retener el juego hasta contestar rompería el ritmo.
- **Una capacidad nueva en vez de ampliar `DUO_BATTLE`:** compartiría el conector, el buzón y el estado de la pareja con la de hoy, y las dos tendrían que ponerse de acuerdo para no pisarse.
- **Subir a `v: 2`:** una app anterior dejaría de hablar con la nueva también para los entrenadores.

## Consecuencias

- Una app anterior sigue haciendo combates en pareja contra entrenadores con una nueva. Los salvajes en pareja solo salen si los dos tienen esta versión.
- Los tipos `0xF0` a `0xFF` dentro de `data` quedan reservados para ss-link en todos los juegos que usen este canal.
- El motor que los ofrezca tiene que cerrar cada lado con lo capturado y la Pokédex. Ninguna partida puede acabar con un Pokémon o una Ball de la otra.
- En HG/SS y en Platino, el cierre del juego no lo hace:
  - Lo capturado entra después, con el mapa libre: en el equipo, o en la caja si está lleno.
  - Lo del compañero lleva antes sus propios datos de entrenador.
  - Las Balls se cuadran en la mochila de cada uno.
  - La red de seguridad del cierre no cambia: se comprueba antes de añadir nada.
- Para capturar, el código de combate (trozo 12; en Platino, el 16; en Diamante, el 11) y la mochila (trozo 8; en Platino, el 13; en Diamante, el 9) se cambian solo mientras dura un combate de salvajes en pareja, como `FRONTIER_CHECKS` (ADR 0038). Los demás combates no se tocan.
- En Platino y Diamante, con el Pokéradar en marcha los salvajes son a solas: la tarea del juego cuida su cadena en pasos que retener o soltar el encuentro se saltaría.
- **En Blanco y Negro** el juego ya deja capturar en un combate doble, y se usa tal cual:
  - Una sola captura acaba el combate para los dos. Con los dos salvajes en pie se puede lanzar la Ball, y va al primero.
  - El segundo salvaje sale de la misma tabla de la zona que el primero, sin objeto. Si el primero no está en la tabla (enjambres y errantes), es a solas.
  - Son a solas la hierba oscura, que ya trae dos, y los salvajes de un guion.
  - Lo del compañero lo acaba su propio juego, como si lo hubiera capturado él: el mote, la Pokédex y la caja si no le cabe.
  - El juego del compañero lleva detrás una copia del combate que puede separarse de la del retado, que es la que se ve. En ella un turno puede no jugarse, y la Ball no se gastaba: por eso lo dice el retado (`0xF4`).
- **En X e Y** el juego también deja capturar en un combate doble, pero solo cuando queda un salvaje: se respeta, y capturarlo acaba el combate para los dos.
  - El segundo salvaje sale del mismo grupo de la tabla del mapa que el primero, sin objeto y con el dueño del primero. Los dos van en el mismo equipo de enfrente: el juego busca lo capturado solo en ese.
  - Son a solas las hordas, los que están al acecho (arbustos, sombras, cubos de basura), el Safari Amistad, los de un guion y los que llevan una marca propia, como los del Pokéradar.
  - Las dos consolas hacen la misma cuenta de la captura, con el mismo azar, pero parte de lo que cuenta es de cada partida: la Pokédex, la hora y el Poder O. Si no coincidiera, en una se escaparía lo que en la otra se captura. Por eso el compañero usa todo lo del retado (`0xF2`): cuatro funciones que `DllBattle` solo llama desde esa cuenta contestan por él mientras dura el combate.
  - Cada juego gasta su propia Ball, sin que se le diga. Quién la ha lanzado va en los turnos que manda el retado.
  - Lo del compañero lo acaba su propio juego, como en Blanco y Negro.
- **En Esmeralda** el juego no tiene combates contra dos salvajes, y lo capturado lo guarda quien lleva la cuenta. Con el combate del ADR 0038:
  - El segundo salvaje sale de la tabla del mapa del primero, con las probabilidades del juego y sin objeto. Si el primero no está en ella (brotes), es a solas; también los de un guion, el errante, la Zona Safari, la Pirámide y el Pike, que son de otra clase de combate.
  - Se puede lanzar una Ball con los dos en pie, y va al de enfrente; si ese ha caído, al otro. Así no hace falta un menú de blanco, que ahí el juego no tiene. Una captura acaba el combate para los dos.
  - De la bolsa solo se pueden usar Balls: lo demás cambiaría un solo juego. Cada uno gasta la suya al elegirla, y la que no llega a lanzarse vuelve a su bolsa.
  - El guion de la captura (Pokédex, mote y sitio en el equipo o la caja) sigue en el juego de quien ha lanzado la Ball, con su equipo ya devuelto, y el otro lo salta. Lo del compañero pasa antes a ser suyo; si brilla, con otro PID con el que le siga brillando.
- `tools/duo-battle` lo prueba con los casos `salvaje`, `salvaje-huir`, `salvaje-perder`, `salvaje-capturar`, `salvaje-capturar-lleno`, `sala-salvaje`, `sala-salvaje-lejos`, `sala-salvaje-repelente` y `sala-salvaje-radar` (solo en Platino y Diamante); y, en Blanco y Negro, además, `salvaje-capturar-b`, `salvaje-capturar-segundo`, `salvaje-anular`, `salvaje-corte` y `salvaje-corte-a`. En X e Y, `duo-xy`: `salvaje`, `salvaje-huir`, `salvaje-huir-b`, `salvaje-perder`, `salvaje-capturar`, `salvaje-capturar-b`, `salvaje-capturar-lleno`, `salvaje-anular`, `salvaje-corte`, `sala-salvaje`, `sala-salvaje-lejos` y `sala-salvaje-repelente`. En Esmeralda, `duo-gba`, los mismos que `duo-xy`, más `salvaje-capturar-segundo` y `salvaje-corte-a`.
