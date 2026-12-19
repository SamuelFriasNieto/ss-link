# 0048. Salvajes en pareja

- Estado: Propuesto
- Fecha: 2026-12-19
- Amplía: 0040

## Contexto

Los salvajes en pareja (#53, #61, #74) son un combate doble de los dos de la pareja contra dos Pokémon salvajes, en el que cada uno puede capturar. Se montan con lo mismo que los combates en pareja (ADR 0038): el modo por conexión del juego, el conector, la espera, el punto de retorno (ADR 0039) y la red (ADR 0040). Pero no caben en el contrato ni en el formato de hoy:

- **No hay pregunta.** La pareja entra sola si está cerca, libre y con su opción encendida. Quien provoca el encuentro tiene que saberlo **antes** de que el encuentro exista, para retenerlo (y para soltar uno de cada dos).
- **No hay entrenador.** El compañero no puede sacar la entrada ni la música de un entrenador: tienen que llegarle del otro juego.
- **Pasan cosas fuera de los paquetes del juego** y en un momento exacto del combate: a qué salvaje apunta cada Ball, que el compañero vea la Ball, quién ha capturado qué y las Balls que el compañero gasta en la mochila del otro juego. Si llegan desordenadas respecto al combate, las dos consolas se separan.
- `DuoChallenge` solo sabe de entrenadores, y `DuoOutcome` no sabe de capturas.

## Decisión

**La capacidad `DUO_BATTLE` se amplía** (`families/pokemon`), sin romper a quien no la usa:

- `DuoChallenge.wild?: { species: number[]; transition: number; music: number }`: un reto de dos salvajes, con `trainers` vacío. La entrada, la música y las especies son números del juego, como `scene`.
- `expect(partner, wild?)`: `wild` dice que la pareja está cerca y puede unirse a un salvaje ya. Con eso, el motor arma la espera de los encuentros de andar.
- `wildReady()`: si este juego puede unirse ya a un salvaje (mapa libre, Pokémon que pueden luchar, sin Repelente). Opcional: un motor que no la tiene no ofrece salvajes en pareja, y la app no los ofrece (ADR 0009).
- `aim?(battler)`: a cuál de los dos salvajes apunta la Ball de este jugador, si se elige desde la app.
- `DuoOutcome.caught?: { name: string; byMe: boolean }[]`: lo capturado en el combate.

**Quién está cerca lo decide la funcionalidad, con la posición que ya viaja** por el canal del panel (`FriendState`, ADR 0015): mismo mapa y 8 casillas o menos. El motor no sabe de salas ni de posiciones de otros.

**El formato de red del canal `friend-panel.battle` (ADR 0040) se amplía con campos opcionales, sin cambiar `v: 1`:**

- `ready.wild?: boolean`: puedo unirme ya a un salvaje tuyo. Una app anterior no lo manda, y a ella nunca se la arma: nunca recibe una invitación que no entienda.
- `invite` con `wild: { species, transition, music }` y `trainers: []`. Se contesta sin preguntar a la persona. Si se cruzan dos, vale la de número de combate menor.
- **Lo propio de ss-link durante el combate va dentro de `data`,** como paquetes con tipos reservados (`0xF0` a `0xFF`, que el juego no usa): el blanco de una Ball, una Ball lanzada (a quién, sacudidas, si captura), un Pokémon capturado por el compañero (236 bytes) y una Ball del compañero que no se le devuelve. Van en la misma fila que los del juego: los ordena el retado, se confirman y se repiten tras un corte como los demás, y nunca llegan al juego (el motor los recoge antes).
- `isSafe` los comprueba como a los del juego: tamaño exacto, el lado que puede mandarlos y, el Pokémon, que se descifre entero.

## Alternativas consideradas

- **Mensajes propios fuera de `data`** (como hace LinkCable): habría que ordenarlos con los paquetes, confirmarlos y repetirlos tras un corte, que es justo lo que ya hace `data`.
- **Que cada juego mire si el otro está cerca:** cada uno vería una posición distinta del otro en un momento distinto, y podrían retener los dos o ninguno. Decide quien provoca el encuentro, con lo que sabe en ese fotograma.
- **Preguntar «¿Te unes?» como con los entrenadores:** lo descartó #53. Un salvaje sale muy a menudo, y retener el juego hasta contestar rompería el ritmo.
- **Una capacidad nueva en vez de ampliar `DUO_BATTLE`:** compartiría el conector, el buzón y el estado de la pareja con la de hoy, y las dos tendrían que ponerse de acuerdo para no pisarse.
- **Subir a `v: 2`:** una app anterior dejaría de hablar con la nueva también para los entrenadores.

## Consecuencias

- Una app anterior sigue haciendo combates en pareja contra entrenadores con una nueva. Los salvajes en pareja solo salen si los dos tienen esta versión.
- Los tipos `0xF0` a `0xFF` dentro de `data` quedan reservados para ss-link en todos los juegos que usen este canal.
- El motor que los ofrezca tiene que cerrar cada lado con lo capturado y la Pokédex. Ninguna partida puede acabar con un Pokémon o una Ball de la otra. En HG/SS, la red de seguridad del cierre acepta un equipo que crece, siempre que los Pokémon de antes sigan en su sitio.
- `tools/duo-battle` lo prueba con los casos de los salvajes en pareja.
