# Salvajes en pareja (diseño)

- Fecha: 2026-12-19
- Estado: aprobado (2026-12-19); hecho, con lo que cambió al desarrollar al final
- Ticket: #74 (mapa #45)
- Decisiones de las que parte: #53 (cómo funcionan), #59 (qué cambiar en HG/SS, con el informe `docs/research/hgss-salvajes-en-pareja.md` de la rama `research/hgss-salvajes-en-pareja`), #61 (detalles que se ajustan al juego) y #47 (el modo por conexión).
- Se apoya en: [Combates en pareja](2026-12-14-combates-en-pareja-design.md) y los ADR 0038, 0039, 0040 y 0044.

## Intención

Que la pareja, andando junta por la hierba, se encuentre con **dos salvajes a la vez** y luche contra ellos en un combate doble, cada uno con sus Pokémon, y que **cualquiera pueda capturar a cualquiera de los dos**.

Decidió el propietario (en #53, #61 y al empezar este ticket):

- **Solo entran en pareja los encuentros de andar** (hierba, cuevas y Surf). La pesca, Golpe Cabeza, Golpe Roca y Dulce Aroma son siempre a solas, igual que los legendarios, los encuentros con guion, los errantes, el Parque Safari y el Concurso de Captura de Bichos. *Esto corrige a #61, que los metía en pareja.*
- La pareja entra **sin preguntar** si está en el **mismo mapa**, a **8 casillas o menos** (la mayor de la distancia horizontal y la vertical), **libre** (sin combate, diálogo ni menú), con algún Pokémon que pueda luchar, sin Repelente activo y con la opción **«Unirme a los salvajes de mi pareja»** encendida. Es una opción de cada jugador y viene encendida.
- **Los dos salvajes salen del juego de quien provoca el encuentro.** El segundo se saca de la tabla de encuentros del mapa en la ROM, del grupo del primero, como hace LinkCable. En las Ruinas Alfa, el segundo Unown copia la letra del primero.
- **Mientras el combate saldría en pareja, se suelta uno de cada dos encuentros de andar en la espera**: juntos sale algo menos de la mitad. El overlay 2 no se toca.
- **Captura:** cualquiera captura a cualquiera, y uno solo puede capturar los dos. Si dos Balls van al mismo salvaje, gana la que el juego tira primero y la otra se devuelve sin gastarse. Sin sitio en el equipo ni en las cajas, no se puede lanzar. Lo que captura la pareja llega a su equipo o a su caja sin mote.
- **Pokédex:** los dos apuntan como vistos a los dos salvajes, y como capturado solo quien lo captura.
- **Final:** huir siempre sale y acaba el combate para los dos. Pierden los dos cuando caen los 3 Pokémon que lucha cada uno, como contra entrenadores. Si uno se queda sin nada pero el otro gana, captura o huye, no va al Centro Pokémon. Si no le queda nadie en pie en el equipo, el primero se queda con 1 PS.
- **Si los dos juegos sacan un encuentro a la vez,** vale el primero que llega. El del otro se anula y ese jugador entra como pareja.
- Un solo PR, con este documento y el ADR, desarrollado por fases con commits.

## Lo que verá el usuario

Ana y Samuel son pareja y andan juntos por la Ruta 32. A Ana le sale un Rattata en la hierba:

- En el juego de Ana empieza un combate doble: «¡Un Rattata y un Bellsprout salvajes!». En el de Samuel, a la vez, empieza el mismo combate. Nadie ha tenido que pulsar nada.
- Cada uno lleva sus tres primeros Pokémon que puedan luchar y elige con los suyos. Ana está a la izquierda y Samuel a la derecha, como en los combates contra entrenadores.
- En «Mochila», cada uno abre la suya. Con una Ball, si quedan dos salvajes, **elige a cuál apunta** (ver «Decidido al revisar el diseño», 1).
- Si Samuel captura al Bellsprout, este desaparece de las dos pantallas y el combate sigue contra el Rattata. Al acabar, el Bellsprout está en el equipo de Samuel (o en su caja si lo lleva lleno), sin mote, y su Pokédex lo apunta como capturado. Los dos lo tienen como visto.
- El panel lo cuenta en una línea: «Habéis capturado a Bellsprout (Samuel).» Y, como hoy, la experiencia y quién sube de nivel.
- Si alguien huye, sale siempre y acaba para los dos. Se aceptan la pregunta «¿Abandonar el combate?» y el mensaje de rendirse del modo por conexión.
- En el panel, dentro de la pareja, una casilla nueva: **«Unirme a los salvajes de mi pareja»**, marcada de fábrica.

Si Samuel está lejos, en otro mapa, en un menú, en otro combate, con un Repelente activo o con la casilla desmarcada, Ana tiene su encuentro normal, a solas, y con la frecuencia de siempre.

**Sería un fracaso aunque funcionara** que se perdiera un Pokémon capturado, que una partida acabara con un Pokémon o una Ball de la otra, que un capturado llevara el nombre o el ID del otro jugador, o que el juego se quedara colgado esperando.

## Fuera de esta versión

- Los encuentros que no son de andar (ver arriba) y Dulce Aroma.
- Que el segundo salvaje siga Sincronía, Gran Encanto, Imán, Electricidad Estática, los enjambres o los sonidos de la radio.
- Poner mote a lo que captura la pareja (se lo puede poner el Encargado de Motes).
- HeartGold y los demás idiomas: se ofrece en toda versión donde aparezcan las huellas. Se prueba con SoulSilver ES y EN.

## Cómo se construye

| Capa | Qué gana |
|---|---|
| `families/pokemon` | `DUO_BATTLE` amplía su contrato: un reto puede ser de dos salvajes (`DuoChallenge.wild`), saber si este juego puede unirse ya a un salvaje y lo capturado en `DuoOutcome` |
| `engines/pokemon-hgss` | `src/duo-battle/`: la espera de los salvajes, el segundo salvaje, el tipo de combate, los parches del combate (overlay 12) y de la mochila (overlay 8), el cierre ampliado de los dos lados, la entrega de lo capturado y la Pokédex |
| `features/friend-panel` | `src/logic/duo/`: cuándo armar la espera de salvajes (distancia, opción y estado de la pareja), la invitación de un salvaje sin preguntar, los mensajes nuevos y la casilla de la opción |
| `tools/duo-battle` | Casos nuevos con el juego real: salvaje en pareja, capturar cada uno, dos Balls al mismo, huir, perder, guardar y recargar |

Todo va donde ya están los combates en pareja: los salvajes en pareja son un tipo más de combate en pareja, con el mismo conector, la misma red, el mismo punto de retorno y el mismo reparto de experiencia.

### La espera de los salvajes

- **Un literal más.** Hoy la espera cambia la tarea a la que pasa un combate de la historia (`CallTask_StartEncounter` → `Task_StartEncounter`). Los encuentros de andar pasan por `sub_02050B08`, que crea `Task_WildEncounter` con otro literal en el código fijo. Se cambia **solo ese literal** por un envoltorio nuestro, `wild`. El de `FieldSystem_StartForcedWildBattle` (pesca, Golpe Cabeza, Golpe Roca, Dulce Aroma) no se toca, y así esos quedan a solas sin más.
- **Huellas nuevas** (código fijo): `sub_02050B08` y `Task_WildEncounter`. El literal se reconoce porque apunta a `Task_WildEncounter`, como hoy `encounterTaskAt`. Si falta alguna, los salvajes en pareja no se ofrecen, y los combates contra entrenadores siguen igual.
- **El envoltorio** lee el paso en el entorno de la tarea (`WildEncounter.state`, `+0`) y no en la tarea. Retiene solo si:
  - la app lo ha armado (`armedWild` en el buzón), y
  - el tipo del `BattleSetup` es 0: un salvaje corriente. Los errantes llevan `BATTLE_TYPE_ROAMER` y pasan solos.
- **La mitad de los encuentros:** el envoltorio lleva una cuenta. De cada dos encuentros armados, uno se suelta entero en el propio juego, antes del paso 0 (`Encounter_Delete` y la tarea acaba) y el otro se retiene. Sin armar, la cuenta no cambia.
- **Armar** lo decide la app en cada fotograma, como LinkCable: la pareja está, ha dicho que puede unirse a un salvaje ya (`ready.wild`), y su última posición está en el mismo mapa y a 8 casillas o menos. La posición ya viaja por el canal del panel (`FriendState`).
- **El juego retenido se queda en el paso 0**, con el mapa aún en marcha y sin tocar nada. Si la pareja no contesta en 3 segundos, o dice que no, sigue a solas como si no hubiéramos estado.
- **Si llega una invitación de salvaje teniendo uno retenido,** el propio se suelta entero (no hay combate) y se entra como pareja. Si las dos invitaciones se cruzan, gana la del número de combate menor: los dos llegan a la misma conclusión sin hablar más.

### Convertir el encuentro

En el juego de quien lo provoca, que hace de **retado** (lado 0, el que decide), con el mismo guion que hoy (`asChallenged`), cambiando:

- **El segundo salvaje.** Se lee de la ROM la tabla de encuentros del mapa (`a/0/3/7`, como ya se leen los equipos de los entrenadores y la experiencia). Se busca el grupo que contiene la especie y el nivel del primero (hierba de mañana, día o noche, cueva o Surf), y se elige una entrada según sus probabilidades y un nivel en su rango. Unown copia la forma del primero. El Pokémon lo crea el juego (`CreateMon` del código fijo, IV al azar) en el equipo del lado 3. Si no se puede (no hay tabla, la especie no está en ninguna fila), el combate sigue a solas.
- **El tipo:** `DOUBLES | LINK | MULTI | FRONTIER`, el de hoy sin `TRAINER`: con `TRAINER` la Ball rebota. `FRONTIER` hace falta para que los rivales lleguen al compañero, y el fondo de la pantalla táctil ya lo arregla `FRONTIER_CHECK`.
- **Los equipos:** los 3 del retado en el lado 0, el primer salvaje en el 1, el compañero en el 2 y el segundo salvaje en el 3. Las entradas (`trainers[]`) se rellenan con los datos de cada jugador, como LinkCable.
- **La invitación lleva** la entrada y la música del combate (`BattleSetup_GetWildTransitionEffect` y `…Music` del retado), el escenario (`scene`, como hoy) y las especies, para el panel. El compañero no tiene entrenador que cargar: no llama a `loadTrainers`.
- **El compañero** entra como hoy (`asPartner`): punto de retorno, tarea quieta, `newSetup`, `fillLinkSetup`, `connect`, `become`. Para los salvajes no espera a que su mapa quede libre: si no lo está, contesta que no.

### La mochila y las Balls (overlay 12 y overlay 8)

Parches nuevos en el código del combate, buscados por su huella en el overlay 12 leído de la ROM y puestos al cargarse, igual que los de `exp-share` (ADR 0044). Con los datos de nuestro bloque a cero, hacen lo mismo que el juego: solo actúan en un salvaje en pareja.

| Punto (pret) | Qué cambia |
|---|---|
| `BattleControllerPlayer_SelectionScreenInput` | Deja abrir la mochila con `LINK`/`FRONTIER` |
| `BattleControllerPlayer_ItemInput` | El blanco de la Ball es el elegido, no uno al azar. Si su blanco ya no está, no se lanza, no se gasta y se dice. Si la lanza el compañero (lado 2), no se quita de la mochila del retado: se apunta en nuestro bloque |
| `Task_GetPokemon` | Lanza al blanco elegido y no siempre al primero. Tras una captura, en vez de acabar, quita al capturado del campo y sigue; acaba con «capturado» cuando no queda ninguno. Si lo capturó el compañero, ni ficha de la Pokédex, ni mote, ni `Party_AddMon` en el equipo del retado: lo copia a nuestro bloque |
| `ov08_02222B8C` (mochila) | «No queda sitio» mira el sitio de la partida de quien lanza (un dato nuestro) y no el equipo del combate, que tiene 3 |

- **El compañero no ve la Ball** porque `Task_GetPokemon` la dibuja sin pasar por los mensajes del combate. Al compañero le llega, en orden con los paquetes, qué salvaje recibe una Ball, cuántas sacudidas y si se captura, y su juego la dibuja con la misma tarea. Si eso no sale con la ROM, le basta con que el capturado desaparezca y el mensaje del juego (ver «Riesgos», 3).
- **Cada uno usa su mochila:** cada juego abre la suya, que es la copia de su partida (`fillLinkSetup`). La del retado vuelve a su partida al cerrar. La del compañero no vuelve nunca (ADR 0038), así que al cerrar se le quitan las Balls que lanzó y no se le devolvieron y los objetos que gastó (Pociones…), comparando su mochila del combate con la de antes.

### El cierre

**El retado** (en `encounter`, el envoltorio, antes de que el juego copie el combate a la partida):

- Hoy `merge` pone al día a los que lucharon y no añade ni quita. Ahora, **lo que capturó el retado se añade**: al equipo si hay hueco y, si no, a la primera caja con sitio (`PCStorage_PlaceMonInBoxFirstEmptySlot`). La red de seguridad (`check`) acepta un equipo con más Pokémon, siempre que los de antes sigan en su sitio.
- **La Pokédex:** como vistos, los dos salvajes; como capturado, lo suyo (`Pokedex_SetMonSeenFlag` y `…CaughtFlag`, llamadas al juego).
- El resultado sigue la regla del juego (`IsBattleResultWin`): capturar y huir son «ganar». Solo con `LOSE`, el Centro Pokémon.

**El compañero** (con el mapa libre, como hoy los PS y la experiencia):

- El resultado, con la misma regla: hoy va al Centro Pokémon si no es exactamente «ganar», y con un salvaje iría tras capturar o huir.
- **Lo que capturó** le llega del retado (los 236 bytes del Pokémon). Se valida entero (se descifra, especie y nivel posibles, sin huevo). Se le **rehacen los datos de entrenador** con los suyos (`sub_020720FC`: nombre, ID, juego de origen, Ball, lugar). Si no, contaría como intercambiado. Se guarda con `Party_AddMon` o en la primera caja con sitio. No se pone mote.
- La Pokédex, igual que el retado: los dos vistos y lo suyo capturado.
- Las Balls y los objetos gastados, como arriba.

### La red (ADR 0050)

*Así se pensó al principio. Lo que se hizo está en el ADR 0050 y en «Cambiado al desarrollar».*

Amplía el ADR 0040, con `v: 1` y campos nuevos opcionales, para que una app anterior siga entendiendo lo que ya entendía:

- `ready.wild`: puedo unirme ya a un salvaje tuyo (la opción encendida, el mapa libre, Pokémon que pueden luchar y sin Repelente). Una app anterior no lo manda: a ella nunca se la arma.
- `invite` de un salvaje: `trainers` vacío, `wild` con la entrada, la música y las especies. Se contesta sin preguntar.
- **Lo que no es del juego va con los paquetes del juego,** en `data`, con tipos reservados a ss-link (de `0xF0` en adelante, que el juego no usa). Así llega en orden con el combate, se repite tras un corte y lo ordena el retado como lo demás:
  - el blanco que elige cada uno para su Ball;
  - una Ball lanzada: a quién, sacudidas y si se captura;
  - un capturado del compañero: sus 236 bytes;
  - una Ball del compañero que no se le devuelve.
- `isSafe` comprueba también estos tipos: tamaño exacto, el lado correcto (lo que solo puede mandar el retado no vale si viene del compañero) y un Pokémon que se descifre entero.

### La capacidad `DUO_BATTLE`

*Así se pensó al principio. Lo que se hizo está en el ADR 0050 y en «Cambiado al desarrollar».*

Cambios en `families/pokemon/src/capabilities.ts`, todos opcionales para otros motores. Nada de esto da por hecha la Gen 4: la entrada, la música y las especies son números del juego, como hoy `scene`.

- `DuoChallenge.wild?: { species: number[]; transition: number; music: number }`, con `trainers` vacío.
- `expect(partner, wild?)`: `wild` dice si la pareja está cerca y puede unirse a un salvaje. El motor arma la espera con eso.
- `wildReady(): boolean`: si este juego puede unirse ya a un salvaje. Un motor sin salvajes en pareja no la tiene, y la app no los ofrece (ADR 0009).
- `aim?(battler)`: a cuál de los dos salvajes apunta la Ball de este jugador, si se elige desde la app. Con la decisión (a) no hace falta: solo si (a) no sale.
- `DuoOutcome.caught?: { name: string; byMe: boolean }[]`: lo capturado, para contarlo.

## Fases (commits en la misma rama)

Primero lo que más puede fallar con la ROM, para no construir encima de algo que no sale:

0. **Pruebas con la ROM** (`tools/duo-battle`, sin la app): el combate sin `TRAINER` contra dos salvajes; abrir la mochila; lanzar a cada blanco; seguir tras una captura en las dos consolas sin que se separen; la pantalla del mote y la ficha de la Pokédex en el retado con el compañero esperando. Lo que salga aquí puede cambiar el diseño: si cambia, se avisa al propietario antes de seguir.
1. **El combate:** la espera (huellas, literal, envoltorio, la mitad), el segundo salvaje desde la ROM, el tipo, la invitación y el compañero, huir y perder con la regla del juego en los dos cierres. Sin mochila.
2. **Capturar:** los parches de los overlays 12 y 8, el blanco, las Balls del compañero, seguir tras capturar, devolver la Ball sin blanco.
3. **El cierre:** añadir lo capturado del retado, entregar lo del compañero con sus datos de entrenador, la Pokédex, restar Balls y objetos del compañero.
4. **El panel:** armar por distancia, la opción, `ready.wild`, las invitaciones cruzadas, contar lo capturado.
5. **Pruebas con el juego real:** `tools/duo-battle` (casos nuevos) y `tools/coop` con dos apps, SoulSilver ES y EN, guardar y recargar las dos partidas, y capturas para el PR.

## Cómo se prueba

- **Tests de cada pieza** con memoria de mentira y el intérprete de Thumb: el envoltorio (retener, soltar uno de cada dos, dejar pasar errantes y sin armar), el literal que se busca, la tabla de encuentros y el segundo salvaje (Unown incluido), los parches con los datos a cero (igual que el juego), el cierre de cada lado con capturas, la red de seguridad con un equipo que crece, los mensajes nuevos bien y mal formados, `isSafe` con los tipos reservados.
- **`tools/duo-battle`** con casos nuevos: salvaje en pareja, capturar el retado, capturar el compañero, capturar los dos, dos Balls al mismo, sin sitio, huir, perder los dos, y una Ball sin blanco. Tras cada uno guarda, reabre y compara equipo, cajas, mochila y Pokédex de las dos partidas.
- **`tools/coop`**: dos apps en una sala local, andando juntas por la hierba; lejos, en otro mapa, en un menú y con la opción apagada; pescar estando juntos.

## Riesgos, por orden de comprobación

1. **Seguir tras una captura** sin que las dos consolas se separen: es el cambio más grande en el código del combate, y LinkCable lo hace con un bloque que no se ha descifrado. Si no sale, la alternativa es que capturar acabe el combate para los dos.
2. **El mote y la ficha de la Pokédex del retado** en un combate por conexión, con el compañero esperando. Si se cuelga, el retado tampoco pone mote (lo pondría el Encargado de Motes) y la ficha no sale.
3. **Dibujar la Ball en la pantalla del compañero.** Si no sale, ve desaparecer al capturado con el mensaje del juego.
4. **Las huellas de los overlays 12 y 8** (el 8 aún no lo toca nadie), y que sean únicas en ES y EN.
5. **Qué resultado deja huir con `FRONTIER`** en cada consola, sin comprobar.
6. **El Repelente** del compañero: dónde está su cuenta de pasos en la partida.
7. **Cruzarse con el PR #86** (dificultad), que cambia los mismos archivos y el ADR 0040: se une `main` antes de publicar.

## Decidido al revisar el diseño (2026-12-19)

1. **Cómo se elige a cuál apunta la Ball** con dos salvajes delante. (a) El menú de elegir blanco del propio juego, el de los movimientos: es lo natural en el juego, pero es otro parche en el overlay 12. (b) Desde el panel de la app, con un botón por salvaje mientras dura el combate (`aim`): más sencillo, y ya se ve el combate con el panel al lado. (c) El juego elige: el primero que quede. **Decidido: (a).** Si no sale en la fase 0, se vuelve a preguntar.
2. **El mote de lo que captura el retado:** el juego lo pregunta, y se mantiene si sale en la fase 0. Si no, ninguno de los dos pone mote. **Decidido así.**
3. **Día de Pago** en un salvaje en pareja: el dinero va a quien lo gana si el juego lo cuenta por lado; si no, se queda el retado (es poco dinero). Hay que mirarlo con la ROM. **Decidido así.**

## ADR que lleva

- **0050, Salvajes en pareja:** amplía la capacidad `DUO_BATTLE` y el formato de red de los combates en pareja (ADR 0040), con los tipos reservados dentro de `data`. El ADR 0040 pasa a «Ampliado por 0050».

## Cambiado al desarrollar

- **Orden de las fases.** La fase 1 (el combate) fue antes que las pruebas de la fase 0, porque estas necesitaban el combate para probar la captura. Todo lo que se iba probando con la ROM está en `tools/duo-battle`.
- **Huir quedaba como derrota.** En el modo por conexión, abandonar deja el combate como «perder», y los dos iban al Centro Pokémon. Con `MULTI` solo se pierde si no queda nadie en pie, así que el cierre lo cambia a «huir» si queda alguien.
- **Seguir tras capturar** (decidido con el propietario): si queda el otro salvaje, o si captura el compañero, no hay ficha de la Pokédex ni mote. El capturado se guarda en una lista nuestra, sus PS pasan a 0 (sin «se debilitó» ni experiencia) y el combate sigue. La última captura del retado va como en el juego, con su ficha y su mote.
- **El blanco de la Ball** sale con el menú de elegir blanco del juego, con el alcance que solo deja elegir rivales (`RANGE_FRONT`). Si solo queda uno, va a ese sin preguntar.
- **El segundo salvaje** sale de la tabla de encuentros que el juego ya tiene cargada (`MapEvents`), no de la ROM. Lo crea el juego (`CreateMonWithNature`), con el ID del jugador y, si es Unown, la letra del primero.
- **El cierre de lo capturado** no lo hace el juego, sino el motor después, con el mapa libre y con funciones del juego:
  - `Party_AddMon` o la caja.
  - Las marcas de la Pokédex de la partida.
  - Los datos de entrenador del compañero (`sub_020720FC`).
  - Todas se encuentran desde el propio código de combate y desde `fillLinkSetup`.
- **La mochila del compañero:** al acabar se copia la del combate a su partida (así cuentan sus Pociones) y se restan las Balls que lanzó y no se le devolvieron. Al retado se le devuelven las del compañero y las suyas devueltas.
- **El Repelente** se lee de los errantes de la partida (`Save_Roamers_Get`, `repelSteps`).
- **El contrato y la red** quedaron más pequeños que lo pensado (ADR 0050):
  - Sin `aim`: el blanco lo elige cada uno en el menú del juego, que viaja como cualquier otro.
  - `caught` son solo los nombres de lo capturado por esa partida.
  - `wildReady` y `drop` son opcionales.
  - Los tipos reservados son tres: el capturado del compañero (`0xF0`), una Ball suya (`0xF1`) y una Ball suya devuelta (`0xF2`).
  - La Ball no se dibuja en la pantalla del compañero.
- **Sin poder capturar en su ROM** (sin el código de combate o el de la mochila), un juego ni se une a unos salvajes ni retiene los suyos: lo capturado se perdería.
- **Lo que falta, aceptado como en «Riesgos»:**
  - El compañero no ve la Ball volar ni «¡Ya está!».
  - La barra de PS del capturado sigue en las dos pantallas hasta el final.
  - Día de Pago: sin comprobar con la ROM.
