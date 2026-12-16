# Opciones de LinkCable: dificultad, tope de nivel y combates entre jugadores

Investigación del issue #46 (mapa #45). Solo hechos de LinkCable con su fuente; no propone diseño para ss-link.

**Fuentes** (todas de linkcable.app, descargadas el 16-12-2026):

- **[G]** Guía general (`/guide`), apartados «Trading and battling» y FAQ «How strong are Co-op bosses?» y «My strong team lost to a much lower-level one».
- **[GH]** Guía «HeartGold & SoulSilver Co-op» (`/guide/heartgold-soulsilver-coop`).
- **[G4]** Guía de la Gen 4 (`/gen4`, actualizada el 11-12-2026).
- **[N fecha]** Novedades (`/news`), por fecha de la entrada.
- **[HTML]** La página de la sala (`sala.html`): controles, valores de fábrica y comentarios del propio código.
- **[I18N]** Textos de la interfaz (`i18n-tYjGLnl8.js`), por su clave.
- **[JS]** Lógica de la sala (`play.js` del mismo día, con saltos de línea añadidos). Los nombres de variables son letras sueltas que cambian en cada versión; se citan por los textos, claves e `id` que tocan.

Los nombres de las opciones van en inglés y entre comillas, tal como aparecen en su interfaz. En la prosa se usan las palabras del glosario: dificultad, tope de nivel, igualar niveles, pareja, jefe, combate en pareja, combate entre jugadores.

## Resumen

- **Dificultad (solo en salas cooperativas).** Tres opciones que **comparte la pareja**: «Boss teams» (Vanilla, Hard, Harder; de fábrica Vanilla), «Boss levels» y «Route trainer levels» (los dos: «As in the game» o «Your duo's level» ± n, de fábrica −2). Cualquiera de los dos las cambia cuando quiera, y al otro le llega un aviso. Si los dos cambian algo, gana el último cambio.
- **Tope de nivel (en todas las salas).** Es **de cada jugador**: Off (de fábrica), «Follow the next leader» ± n o «Set a level». En HG/SS el «siguiente líder» depende del **número de medallas**, contando Johto y Kanto (16), y acaba en Rojo. Con el tope alcanzado, el Pokémon no gana experiencia.
- **Combates entre jugadores.** Las opciones las pone **quien reta**: apuesta, EXP, EVs (solo con EXP) y combate doble. Quien recibe el reto acepta o rechaza. **«Scale levels» no se ofrece en las salas de DS**: solo en las de GBA. Los combates 2v2 y 2v1 no tienen apuesta ni EXP.

## 1. Dificultad de los combates en pareja

### Qué opciones hay y qué hacen

Están en Ajustes › Difficulty, en una sección «Co-op» que solo aparece en salas cooperativas [HTML `#coop-diff`; N 27-11-2026].

| Opción | Valores | De fábrica en HG/SS | Qué hace |
|---|---|---|---|
| «Boss teams» | Vanilla, Hard, Harder | Vanilla | Vanilla: el jefe trae su propio equipo. Hard: hasta **dos** Pokémon más. Harder: hasta un equipo **completo de seis** [GH «Extra Pokémon»; I18N `coopVanillaHelp`, `coopHardHelp`, `coopHarderHelp`] |
| «Boss levels» | «As in the game», «Your duo's level» | «Your duo's level», −2 | Con «Your duo's level», los Pokémon del jefe por debajo del nivel de la pareja más el desfase suben hasta él, y los que están por encima no cambian [GH «Difficulty»; I18N `coopLevelsHelp`] |
| Desfase de «Boss levels» | −50 a +50 | −2 | Lo que se suma al nivel de la pareja [HTML `#coop-boss-offset` min −50, max 50, value −2] |
| «Route trainer levels» | Las mismas | «Your duo's level», −2 | Lo mismo para los entrenadores de ruta, cuando la pareja lucha unida contra ellos [GH; I18N `coopLevelsHelp`: «Route trainers: when you battle them together»] |

- **El nivel de la pareja** sale del Pokémon más alto de los tres que lleva cada uno al combate, y se toma el del jugador que lo tenga más bajo [GH «Difficulty»]. El código coincide: cada jugador calcula el nivel máximo de lo que lleva y se queda el menor de los dos [JS: `coopTop`, unido con el mínimo de los dos valores].
- **Los entrenadores de ruta conservan su equipo:** «Boss teams» solo afecta a los jefes [GH «Difficulty»].
- **De dónde salen los Pokémon de más.** Del equipo posterior del propio jefe en el juego: el de revancha de los líderes y del Alto Mando, o el siguiente equipo del rival. Llegan al nivel del jefe, y en una forma anterior si a ese nivel aún no habrían evolucionado. En una partida aleatoria (Universal Randomizer) salen de los equipos aleatorizados [GH «Extra Pokémon»].
- **Los Pokémon de más que trae cada jefe en HG/SS** están en una tabla de la guía [GH]. Ejemplos: Falkner suma Starly y Hoothoot en Hard, y además Taillow y Murkrow en Harder. Las chicas kimono traen cada una la eeveelución de la siguiente. Lance, Blue y Rojo no suman nada, porque ya tienen seis. Archer y Ariana no aparecen en la tabla: traen solo su equipo.

### Opciones que existen en LinkCable pero no salen en HG/SS

Según qué sala sea, el código monta la sección «Co-op» de una forma u otra. Para HG/SS (igual que para Platinum, Renegade Platinum y Sacred Gold & Storm Silver) la configura así: `tiers: [0,1,2]`, jefes y entrenadores en «duo level» −2, **sin** `match`, **sin** `bag` y **sin** `gameGap` [JS: la configuración que se pasa al estado de la dificultad cooperativa, rama de las salas `heartgold-soulsilver-coop`, `platinum-coop`, `renegade-platinum-coop` y `sacredgold-stormsilver-coop`]. Por eso en HG/SS no aparecen:

- **«Match levels»**: «On: in trainer battles, the stronger Pokémon battle at the weaker team's level, then go back as they were, with no EXP. Off: both of you keep your own levels and gain EXP» [I18N `coopMatchHelp`]. Solo existe en Black & White, Black 2 & White 2 y Redux. La novedad lo dice expresamente: «HeartGold & SoulSilver Co-op already keeps both your levels and EXP» [N 30-11-2026]. En un combate en pareja de HG/SS, a quien se une se le avisa: «Your Pokémon battle for real, as in your own game: they gain EXP and can faint» [I18N `dsCoopAsked`].
- **«By the game's difficulty»** para los niveles: solo en Black 2 & White 2 (Easy, Normal y Challenge del propio juego) [HTML: la opción se esconde sin `gameGap`; G, tabla de la FAQ].
- **«Bag in trainer battles»**: solo en Emerald y FireRed & LeafGreen [JS: `bag: true` solo en esas salas].

### Quién la elige, cuándo se cambia y qué pasa si los dos eligen distinto

- **Quién:** la pareja. «Your duo shares these. Either of you can change them, and the other is told» [I18N `coopDiffInfo`; GH «Difficulty»].
- **Cuándo:** en cualquier momento. «Either of you can raise or lower anything, any time, and your partner gets a message when you do» [N 27-11-2026]. El aviso dice: «{name} changed your duo's co-op difficulty (Settings > Gameplay)» [I18N `coopDiffBy`].
- **Dónde se guarda:** en el navegador de cada jugador, con la clave `coopDifficulty:<id de la sala>` en `localStorage`, junto con la hora del cambio (`at`) [JS].
- **Cómo viaja:** cada jugador manda su copia en el mensaje de estado que envía a la sala (`setup`, campo `coopDiff`). Solo se aplica la que llega **de su pareja**, y solo si es **más reciente** que la propia (`at` mayor) [JS: la función que recibe `coopDiff` descarta lo que no sea más nuevo].
- **Si los dos eligen distinto:** no conviven dos valores. **Gana el último cambio**, y al otro le llega el aviso. *Deducido, sin confirmar:* si los dos cambian a la vez, se queda el de hora más reciente según el reloj de cada equipo.
- **Qué valor se usa en cada combate:** lo pone el jugador que empieza el combate, con su copia del ajuste compartido: los niveles (según sea jefe o entrenador de ruta) y los Pokémon de más (`extrasFor(trainer, bosses)`) [JS: los términos que se mandan al pedir el combate en pareja].

### Otras opciones del combate en pareja, que son de cada jugador

Están en el menú Gameplay y se repiten en Ajustes › Gameplay [HTML `#team-up-rows`, `#team-up-rows-s`; JS: se guardan en `localStorage` `battlePrefs`].

- **«Team up against trainers»** (de fábrica, activado). Desactivado, peleas solo contra los entrenadores de ruta y no te unes a los de tu pareja [I18N `teamTrainersHelp`]. En el código es la opción **de quien recibe** la llamada: si la tiene desactivada, contesta «ocupado», salvo contra un jefe [JS: respuesta `battle-busy` cuando `teamTrainers` está desactivado y el entrenador no es jefe]. Los jefes siempre llaman a la pareja [GH «Bosses»].
- **«Team up in wild battles»** (de fábrica, activado): lo mismo para los salvajes en pareja [I18N `teamWildHelp`; GH «Wild team-ups»].
- Sin pareja cerca, un jefe te pregunta si quieres el combate doble tú solo contra su equipo cooperativo [GH «Trainer battles»; I18N `aloneBossHelp`].

### En qué juegos se ofrece

Tabla de la FAQ [G «How strong are Co-op bosses?»]:

| Sala | Vanilla | Hard | Harder | Niveles |
|---|---|---|---|---|
| HeartGold & SoulSilver | Su equipo (de fábrica) | Hasta dos más | Hasta seis | Jefes y entrenadores de ruta, 2 por debajo del más alto |
| Platinum, Sacred Gold & Storm Silver | Su equipo | Hasta dos de su equipo posterior, añadidos o en lugar de los más débiles, nunca más de seis | Hasta seis con su equipo posterior, tres o más nuevos | — |
| Emerald, FireRed & LeafGreen, Black & White, B2W2 | Su equipo | Uno más | Hasta seis | Varía: B2W2 usa 5, 2 o 0 por debajo según Easy, Normal o Challenge |
| Radical Red | Su equipo | Hasta seis | No hay | Jefes 2 por debajo |
| Unbound | Lo decide la opción Battle Difficulty del propio juego | — | — | Como en el juego (no se puede cambiar) |

- En HG/SS, la guía dice que **la pareja de un HeartGold y un SoulSilver funciona** [GH «At a glance»]. En una partida aleatoria, luchan contra los equipos aleatorizados del jugador al que retó el entrenador [GH «Trainer battles»].
- Quedan en solitario el primer combate contra el rival y los que el juego te deja perder [GH «Bosses»].
- La guía dice: «Hosting with Original levels on starts your duo on Vanilla teams at their levels in the game» [GH «Difficulty»]. **No se ha encontrado** esa opción al crear la sala en el código ni en los textos bajados.

## 2. Tope de nivel

### Qué opciones hay y qué hacen

Está en Ajustes › Difficulty, como «Level cap». Hasta el 27-11-2026 estaba en Gameplay [N 27-11-2026; HTML `#cap-mode`].

| Opción | Valores | De fábrica | Qué hace |
|---|---|---|---|
| «Level cap» | «Off», «Follow the next leader», «Set a level» | **Off** | [HTML `#cap-mode`; JS: valor inicial `{ mode: "off", offset: 0, level: 50 }`] |
| «Levels above (+) or below (−) it» | −50 a +50 | 0 | Solo con «Follow the next leader»: se suma al nivel del líder [HTML `#cap-offset`] |
| «Cap at level» | De 1 al nivel máximo del juego | 50 | Solo con «Set a level» [HTML `#cap-level`] |

- **Efecto:** «At or past the cap, your Pokémon gain no EXP from battles. Following the next leader, it never drops below a leader you've already beaten» [I18N `capHelp`].
- **Qué se ve:** en Ajustes, «Next Gym Leader's strongest Pokémon: Lv {level}.» (o «The Champion's…») seguido de «Your cap: Lv {level}.» o «No cap now.». En el menú Gameplay se ve el tope vigente [I18N `capLeader`, `capChampion`, `capNow`, `capNone`; HTML `#cap-now`]. Si la tabla de líderes de un juego no se conoce, aparece «Follow the next leader sets no cap» [I18N `capUnknown`].
- **El cálculo:** con «Follow the next leader», el tope es el nivel de la tabla para el número de medallas, tomando el **máximo** de la tabla hasta ese punto (así nunca baja), más el desfase, entre 1 y el nivel máximo. Con «Set a level», es ese nivel [JS: las funciones que calculan el tope a partir de la tabla y del ajuste].

### En HeartGold y SoulSilver

- **Las medallas se cuentan sumando las de Johto y las de Kanto**, de 0 a 16 [JS: el lector de medallas de DS suma los bits de dos bytes cuando el juego es `hgss`].
- **La tabla de HG/SS tiene 17 niveles** y se indexa por ese número de medallas: `[13, 17, 19, 25, 31, 35, 34, 41, 50, 53, 54, 54, 55, 56, 59, 60, 88]` [JS: tabla de `heart-gold`, `soul-silver` y sus aleatorizados]. Las ocho primeras son los líderes de Johto, en el orden normal del juego. Con 8 medallas toca 50: el Pokémon más fuerte de Lance, el Campeón. De 9 a 15, 53–60: Kanto, en el orden de la tabla y no en el del líder concreto, porque solo cuenta cuántas medallas hay. Con 16 medallas, 88: Rojo. *Deducido de los valores, sin confirmar:* que cada número corresponde a esos líderes.
- El texto «The Champion's strongest Pokémon» sale solo en la última entrada, es decir, con 16 medallas [JS: `champion` es verdadero cuando las medallas llegan al final de la tabla].
- Como se toma el máximo, el 34 de Pryce (tras 6 medallas) no baja el tope del 35 de Jasmine [JS + I18N `capHelp`].
- **Cómo lo aplica en DS:** cada fotograma reescribe en memoria la comparación de nivel máximo de la rutina de experiencia del juego, la instrucción `cmp …, #100` de `GetExpTask` en el código de combate, cambiando el 100 por el tope. Usa una dirección por versión (`GetExpTask_maxLevel`) [JS: método `frame` del adaptador de DS y tabla de direcciones por SHA-1]. Es decir, **toca código del juego, no datos**.
- **En combates entre jugadores con EXP**, LinkCable calcula la experiencia después del combate. Un Pokémon que ya está en el tope de **su** jugador no gana experiencia **ni EVs** [JS: el cálculo de experiencia tras el combate de DS da 0 a los Pokémon con nivel ≥ tope].
- El reparto de experiencia de LinkCable también respeta el tope [N 25-11-2026 y 30-11-2026; I18N `expAllHelp`: «Pokémon at the level cap gain no EXP or EVs»].

### Quién lo elige, cuándo se cambia y qué pasa si los dos eligen distinto

- **Quién:** cada jugador, para sí mismo. Se guarda en su navegador con la clave `levelCap:<id del juego>`, así que va **por juego**, no por sala ni por pareja [JS]. No es un ajuste de la pareja.
- **Cuándo:** en cualquier momento. Se recalcula cada segundo, a partir de las medallas [JS: comprobación cada 60 fotogramas].
- **Los juegos que ya traen su propio tope** (Radical Red, Unbound con su tope activado, Inclement Emerald…) lo enseñan en gris, con el tope del juego, y el de LinkCable no se aplica [N 27-11-2026; I18N `capByGame`, `capOwnGame`].
- **Si la pareja tiene topes distintos:**
  - En los cooperativos **de GBA**, LinkCable pregunta antes del combate: «You and {partner} are at different level caps. Both your teams can battle at Lv {level}, the lower cap, then go back to their own levels. The trainer's team keeps its own levels. No EXP». Botones: «Battle at Lv {level}» o «Keep levels» [I18N `capScaleTitle`, `capScaleText`; HTML `#cap-dialog`]. Para eso cada jugador publica su tope en la sala (campo `cap` del mensaje `setup`) [JS].
  - En **HG/SS** ese diálogo no está conectado: solo lo usan las clases cooperativas de GBA [JS: `askScale` solo se asigna al coordinador cooperativo de GBA]. *Deducido, sin confirmar:* en un combate en pareja de HG/SS, cada juego aplica su propio tope a su propia experiencia, porque la experiencia la da el juego y la comparación ya está reescrita en cada uno.

## 3. Combates entre jugadores

### Cómo se empieza

Con «Battle» junto al nombre del jugador en el panel de jugadores, o yendo hasta él en el juego, mirándolo y pulsando A. Los dos tienen que estar en el mapa, no en un menú, una conversación o un combate [G «Trading and battling»]. En la Gen 4, HG/SS combaten también con Diamond, Pearl y Platinum, y entre idiomas [G4; N 28-11-2026].

### Las opciones del diálogo «Battle {name}» en una sala de DS

| Opción | Valores | De fábrica | Qué hace | Fuente |
|---|---|---|---|---|
| «Wager» | ₽0 hasta lo que tengan **los dos** (el menor de los dos saldos), con un máximo de 999 999, de 100 en 100, con botones «No wager» y «All in: ₽{max}» | 0 (o la última usada) | «Winner takes it: up to ₽{max}, the most you both have.» El dinero se suma o se resta en la memoria de cada juego al terminar | HTML `#battle-wager`; I18N `wagerMax`, `wagerNone`, `wagerAll`; JS |
| «EXP» | sí / no | No | «Pokémon gain EXP, levels and moves as in game, and may evolve afterwards.» Desactivada con «Not available for these games yet.» si el juego del rival no lo admite | HTML `#battle-exp`; I18N `expOption`, `expUnavailable` |
| «EVs» | sí / no | **Sí** | Solo con EXP: «With EXP, Pokémon also gain EVs from the ones they beat, as in game.» En DS cuentan los objetos Power, el Brazal Firme, el Pokérus y el Repartir Experiencia | HTML `#battle-evs`; I18N `evsOption`; N 22-11-2026 |
| «Double battle» | sí / no | No | Dos Pokémon cada uno en el campo. Los dos necesitan dos que puedan combatir | HTML `#battle-double`; I18N `doubleOption`; N 05-11-2026 |
| «Your partner» / «Their partner» | un jugador de la sala o nadie | nadie | 2v2, o 2v1 si se deja uno vacío. En DS cada uno de una pareja elige tres Pokémon en la ventana del combate, y quien va solo lleva hasta seis. **Sin apuesta, sin EXP y sin objetos de la bolsa** | HTML `#battle-partner`; I18N `teamNone`; G; N 02-11-2026 |
| «2v2 with partners» | sí / no | — | Solo en salas cooperativas: tu pareja contra la del rival | HTML `#battle-duo`; JS |

**No aparecen en las salas de DS** [JS: el código que abre el diálogo enseña estas filas solo cuando el combate es de GBA]:

- **«Scale levels»** (Max, 50 o 100): «Every Pokémon on both sides battles at the same level, then goes back to its own. No EXP» [I18N `scaleOption`]. Max es el nivel más alto de **cualquiera** de los dos equipos [G FAQ «My strong team lost…»; N 29-10-2026]. En los 2v2 de GBA también se ofrece, y todos ven el nivel antes de aceptar [N 11-11-2026]. La guía no dice que sea solo de GBA; lo dice el código.
- **«Items»**: usar objetos de la bolsa en el combate. Solo en algunos hacks de GBA.
- **«Gimmicks»** (Mega, Z, Dinamax, Tera): solo en algunos hacks de GBA.
- **«Arena»** (temporizador, efectos de campo, música): solo Black 2 & White 2 [HTML `#battle-arena`].

### Quién elige y qué pasa si los dos eligen distinto

- **Quien reta** pone la apuesta, la EXP, los EVs y el combate doble [G «Before a battle, the challenger can set a wager… and turn on EXP»].
- **Quien recibe el reto** lee un resumen y acepta o rechaza. En DS el resumen es: «{name} wants to battle.» + «For ₽{wager}: the winner takes it from the loser.» + «With EXP: …» + «No EVs.» + «A double battle.» + «A link battle, as at a Pokémon Center's Colosseum: you each choose your own moves. Your Pokémon come back as they were: no fainting, no items used up.» [I18N `dsBattleAsked`, `dsBattleWager`, `dsBattleExp`, `noEvs`, `wantsDouble`, `dsBattleHow`; JS]. Al recibirla, la apuesta se recorta a lo que tenga quien recibe el reto [JS: los términos se toman con el mínimo entre la apuesta y su dinero].
- **Si los dos se retan a la vez**, los términos se juntan a la baja: la apuesta menor, EXP solo si la querían los dos, EVs solo si ninguno los quitó, y combate doble solo si lo querían los dos [JS: la unión de los términos en `battle-request` y `battle-accept`].
- **EVs.** La guía y la novedad dicen que «either player can turn them off» y que «if either of you turns it off, nobody gets EVs from that battle» [G; N 22-11-2026]. En el código de DS, el único sitio donde se juntan las dos preferencias de EVs es esa unión de términos. **No se ha encontrado** un interruptor de EVs para quien recibe el reto en el resumen de DS.
- **Cuándo se puede cambiar:** solo antes de retar. El diálogo recuerda las últimas opciones usadas, en memoria de la página [JS: variable con los últimos términos].

### Qué pasa durante y después

- **Sin EXP,** el equipo vuelve exactamente como estaba [G; I18N `dsBattleHow`].
- **Con EXP,** al terminar sale «Working out EXP…» y LinkCable calcula y escribe la experiencia: «{mon} gained {exp} EXP», subidas de nivel, «{mon} learned a new move.», evoluciones. Llama a funciones del propio juego para fijar valores en cada Pokémon [I18N `dsExpWorking`, `dsExpGained`, `dsExpGrew`, `dsExpLearned`, `dsExpEvolved`; JS].
- **Apuesta:** el ganador recibe la cantidad y el perdedor la pierde. Si el rival se va de la sala a mitad, cuenta como victoria de quien se queda: «{name} left the battle, so it counts as your win.» [JS; I18N `dsBattleLeftWon`].
- **Una partida con tope propio** (Run & Bun, Contemporary Emerald) también lo aplica a la EXP de los combates entre jugadores [N, entradas de Run & Bun y Contemporary Emerald].

## 4. Arreglos y cambios con fecha (casos límite)

| Fecha | Cambio | Fuente |
|---|---|---|
| 28-10-2026 | «Double battle» y «Scale levels» en el diálogo de combate, en las salas de GBA | N |
| 29-10-2026 | «Scale levels» pasa a tener menú: Max (de fábrica), 50 o 100 | N |
| 02-11-2026 | 2v2 y 2v1 en DS: cada uno de una pareja elige hasta tres Pokémon, y quien va solo hasta seis | N |
| 05-11-2026 | Combate doble entre dos jugadores en la sala de la Gen 4 | N |
| 11-11-2026 | «Scale levels» en 2v2, 1v2 y 2v1 (GBA); todos ven el nivel en el aviso antes de aceptar | N |
| 22-11-2026 | EVs en combates entre jugadores con EXP; nuevo interruptor «EVs», activado de fábrica. En DS los EVs son nuevos | N |
| 27-11-2026 | Nueva pestaña Difficulty: el tope de nivel pasa allí desde Gameplay; sección «Co-op» compartida por la pareja | N |
| 28-11-2026 | HG/SS Co-op: «Boss teams» Vanilla, Hard (hasta dos más, de su equipo de revancha) o Harder (hasta seis), y niveles de los entrenadores | N |
| 30-11-2026 | «Match levels» en los cooperativos de BW; HG/SS ya conservaba los niveles y la EXP de cada uno | N |
| 30-11-2026 | Reparto de experiencia en DS; respeta el tope; los combates entre jugadores y en pareja no cambian | N |

## 5. Lo que no se ha podido confirmar

- La opción «Original levels» al crear la sala, que cita la guía de HG/SS: no aparece en el código ni en los textos bajados.
- Cómo quita los EVs quien recibe el reto en DS, más allá del caso de dos retos cruzados (ver §3).
- Qué pasa en un combate en pareja de HG/SS si los dos tienen topes distintos: deducido del código (cada juego aplica el suyo), sin probar.
- Que la tabla de 17 niveles de HG/SS corresponda a los líderes que se indican: deducido de los valores.
- Si hay dos cambios de dificultad casi a la vez, depende del reloj de cada equipo: deducido de que se compara la hora del cambio.
