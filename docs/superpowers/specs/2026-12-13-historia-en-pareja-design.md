# Historia en pareja (diseño)

- Fecha: 2026-12-13
- Estado: aprobado (2026-12-13)
- Parte de: `main` con el PR #18 integrado (amigos en el mapa)

## Intención

El usuario quiere «compartir y hacerse la historia juntos» con su compañero de sala, como en el modo Co-op de LinkCable: cada uno juega su propia partida, pero avanzan juntos. Se hace en dos fases, y el usuario pidió empezar por la primera:

1. **Historia compartida (este diseño).** Dos jugadores se emparejan, y lo que uno consigue contra un jefe (medalla, MT y la historia que sigue) llega también a la partida del otro.
2. **Combatir juntos (después).** Los combates contra entrenadores pasan a ser dobles, uno con cada jugador. Antes hacen falta dos pruebas desechables (ver «Fase 2»).

Lo marcado como «propuesta» es decisión nuestra y se puede corregir.

## Lo que verá el usuario

No hay panel nuevo: decidió el usuario que la pareja vaya en el panel «Amigos» que ya existe, con un botón al lado de cada amigo. Los textos, en español como el resto de la app (propuesta): «Emparejar» y «Deshacer pareja».

```
Amigos
Ana — Pokémon Edición Plata SoulSilver (España)          [Emparejar]
Mapa 3 · X 10 · Y 20
(su equipo)
```

Al pulsar «Emparejar», a Ana le sale un diálogo encima de la app (decisión del usuario), como la ventana Controles:

```
┌ ¿Hacer la historia en pareja? ─────────────────────────────┐
│ Samuel quiere hacer la historia contigo en esta partida.   │
│ Lo que gane cada uno contra un jefe contará en la partida  │
│ del otro.                                                  │
│                                    [Rechazar]  [Aceptar]   │
└────────────────────────────────────────────────────────────┘
```

- **El juego sigue** detrás, pero el teclado va al diálogo mientras está abierto (propuesta, como LinkCable).
- **Se cierra solo** si pasa un minuto sin contestar, o si Samuel cancela o se va de la sala. Cerrarlo sin contestar es rechazar.
- **Mientras, Samuel ve** en la línea de Ana: «Esperando a que Ana conteste… [Cancelar]» (propuesta). Si Ana rechaza o no contesta, se le dice ahí mismo: «Ana no ha aceptado».
- **Si Ana ya tiene pareja en esta partida,** no le sale nada, y Samuel ve «Ana ya tiene pareja en su partida».

Con pareja, el amigo lo dice y debajo sale lo último que ha llegado de su parte:

```
Ana — Pokémon Edición Plata SoulSilver (España) · tu pareja    [Deshacer pareja]
Ana ha vencido a Morti: tienes la Medalla Niebla y la MT30. Guarda la partida para conservarlo.
Mapa 3 · X 10 · Y 20
(su equipo)
```

Si tu pareja no está en la sala, una sola línea arriba del panel, para que se pueda deshacer igual (propuesta):

```
Tu pareja en esta partida: Ana · no está en la sala      [Deshacer pareja]
```

- **El botón solo sale** junto a los amigos que también pueden emparejarse: con HeartGold o SoulSilver, una partida empezada y una app que ya lo tenga.
- **La pareja es de una partida**, no del jugador. Se reconoce por el nombre y el ID del entrenador, así que vale en otra sala, otro día o tras cargar un estado. Con otra partida cargada no hay pareja, y se puede tener otra distinta.
- **Solo dos jugadores**, los dos con HeartGold o SoulSilver de cualquier idioma, y con una partida empezada. Cada partida tiene como mucho una pareja.
- **Un jefe que gane cualquiera de los dos cuenta para los dos**, aunque el otro no esté conectado (propuesta). Cuando la fase 2 traiga los combates juntos, se podrá exigir ganarlo juntos.
- **Si el compañero va por detrás, le llega cuando alcanza ese punto de la historia.** *Cambiado al desarrollar:* el diseño decía que la partida saltaba hacia delante, como en LinkCable, pero eso podía dejarla atascada (por ejemplo, sin Surf; ADR 0032). **Nunca va hacia atrás:** lo que ya tiene no se quita.
- **Qué cuenta como jefe** (propuesta, la lista de LinkCable). Por orden de construcción:
  1. Los 16 líderes: medalla, MT, los entrenadores de su gimnasio marcados como vencidos y lo que el juego hace al acabar. La medalla de Blanca y la de Débora llegan en el acto, sin esperar a lo que el juego exige después.
  2. El rival, el Team Rocket (Pozo Slowpoke, Guarida, Torre Radio), las chicas kimono (Campana Clara o Campana Oleaje, según el juego de cada uno) y Rojo. *Cambiado al desarrollar:* el Alto Mando y Lance no se comparten; cada uno gana su Liga (ADR 0032).
- **Los entrenadores corrientes también se comparten.** *Cambiado tras probarlo:* el diseño los dejaba fuera para no quitar experiencia al otro, pero el usuario vio que seguían retando a su pareja y prefiere que cuenten (ADR 0033).
- **Cuándo llega.** Solo con el protagonista en el mapa y libre, nunca en un combate, un menú o un diálogo. Llega en segundos, y el panel lo dice debajo de tu pareja. **Hay que guardar la partida** para conservarlo. Si se cierra sin guardar o se carga un estado anterior, se vuelve a dar.
- **Deshacer pareja** pide confirmación con el mismo diálogo (propuesta): «¿Deshacer la pareja con Ana? Lo que ya tienes se queda en tu partida. [No] [Deshacer]». Al otro se le avisa en cuanto coincidáis en una sala.

## Fuera de esta versión

Los combates juntos (fase 2), los salvajes en pareja, la dificultad compartida, el dinero del premio, compartir entrenadores de ruta, Diamante, Perla y Platino, y llevarse la pareja a otro PC: se guarda en este.

**Sería un fracaso aunque funcionara** que una partida quedase atascada o rota, que algo se diese dos veces (una MT repetida), que la historia fuese hacia atrás o que se escribiera en el juego en mitad de una escena.

## Enfoques considerados

Qué viaja por la sala:

- **El estado (elegido).** Cada uno manda la lista de jefes que ha vencido su partida, y la del otro da lo que le falte. Aguanta que el otro no esté, los estados de guardado y las partidas cargadas otra vez sin pasos de más.
- **Los avisos («acabo de vencer a Morti»).** Más directo, pero un aviso perdido no vuelve, y haría falta una lista de pendientes como el servidor de LinkCable.

Cómo saber que ha caído un jefe:

- **Leer las marcas de la partida (elegido).** El juego marca a cada entrenador vencido y guarda las medallas en la partida, y en memoria se sabe dónde están (ADR 0018). Solo lee.
- **Mirar el final de cada combate.** Habría que enganchar el combate, y no hace falta hasta la fase 2.

Dónde se guarda la pareja:

- **En este PC (elegido).** ss-link no tiene cuentas ni servidor propio aparte de las salas.
- **En el servidor de salas.** Habría que darle una base de datos y cuentas: descartado.

## Cómo se construye

| Capa | Qué gana |
|---|---|
| `families/pokemon` | La capacidad `STORY` y el formato de red de la historia |
| `engines/pokemon-hgss` | La implementación: leer y escribir la partida, la tabla de jefes y meter la MT en la mochila |
| `features/friend-panel` | La pareja: los botones, la petición, lo que se manda por la sala, lo que se guarda y a quién dar qué |
| `tools/story` | La prueba con el juego real, para repetirla |

**La pareja va en el panel de amigos y no en una funcionalidad nueva**, porque el usuario quiere el botón al lado de cada amigo y una funcionalidad no puede poner nada en el panel de otra (ADR 0003): para eso haría falta un contrato nuevo en el núcleo, solo para esto. El panel deja de ser solo de lectura: sigue sin escribir en la memoria, pero pide al motor, por `STORY`, que dé lo que falte. Hay que poner al día su `CLAUDE.md`. La lógica de la pareja va en su propio módulo dentro del panel (`src/logic/duo/`), para que la fase 2 la amplíe sin mezclarla con el resto.

Lleva dos ADR, en el mismo cambio: uno para la capacidad y para que el motor escriba en la partida a propósito, y otro para el formato de red.

### La capacidad `STORY`

- `run()`: de quién es la partida cargada (la historia, `hgss`; el nombre y el ID del entrenador), o no disponible con su motivo: sin partida empezada, o con una versión que no se reconoce.
- `beaten()`: los jefes vencidos en esta partida, cada uno con una clave estable (`gym-morty`, `rival-azalea`…) y su nombre para la interfaz. `boss(key)` da el nombre de uno.
- `catchUp(keys)`: la lista completa de jefes que esta partida debe tener, a menudo. Quien la implementa da lo que falte cuando es seguro y dice qué ha dado (con lo que el panel cuenta: «tienes la Medalla Niebla y la MT30»). Lo que ya tiene no se toca.

La funcionalidad decide **qué** dar (pareja, sala). El motor decide **cuándo y cómo**, porque de eso depende la partida.

### El motor HG/SS

**Leer.** Del bloque de la partida (ADR 0018):

- **El perfil del entrenador:** nombre, ID y las medallas de Johto y de Kanto.
- **Las banderas y variables de la historia,** después de la mochila. Un entrenador vencido es la bandera 1360 + su número.

Cada lectura pasa una comprobación de cordura, como la del equipo. Estas posiciones son del juego y no de cada versión, como el resto del bloque: hay que confirmarlas con la partida real y con pret/pokeheartgold antes de escribir nada.

**La tabla de jefes** es dato del juego, en el motor. Para cada jefe:

- sus números de entrenador (el rival tiene uno por cada inicial),
- la medalla y la MT con su bandera de «ya entregada», si las tiene,
- los entrenadores de su gimnasio,
- las banderas que pone o quita y las variables de la historia,
- los objetos de cada juego.

Se saca de los guiones de pret/pokeheartgold, y la de LinkCable sirve para contrastar, porque es trabajo suyo (propuesta).

**Dar.**

- Solo con la tarea del protagonista corriendo y sin ninguna tarea del mapa, la misma condición que los amigos del mapa (ADR 0028): el juego no está en una escena ni guardando.
- Medalla, banderas y variables se escriben en la partida. Las variables **solo suben**, y si la partida ya tiene al jefe vencido, no se toca nada de él.
- La MT se escribe en su bolsillo de la mochila tal como lo deja el juego: si ya la hay, suma, y si no, ocupa un hueco; el bolsillo queda ordenado por número. Su bandera de entregada solo se pone si cabe. *Cambiado al desarrollar:* el diseño decía llamar a la función del juego con `GameCaller`, pero la partida real confirmó dónde está el bolsillo, y así no se ejecuta código ni se comparte el enganche con el mapa (ADR 0030).
- **El vigilante del mapa es uno solo** (`watchField`), compartido con los amigos del mapa.
- Se trabaja sobre una copia de la partida, y se escriben de vuelta, enteras, solo las partes que hayan cambiado.

### La pareja y la red

Por un canal propio del panel, `friend-panel.duo`, viajan mensajes con `v: 1`. *Cambiado al desarrollar:* el diseño los mandaba por el canal del panel, pero una app anterior habría dejado de enseñar los datos del amigo al no entenderlos (ADR 0031). El botón solo sale junto a quien ha mandado su `state`:

- `state`: mi partida (`run`), la de mi pareja o `null`, y los jefes que he vencido. Se manda cuando cambia y a quien entra en la sala.
- `ask`, `cancel`, `answer` (`yes`, o `taken` si ya tiene pareja) y `end`: pedir, retirar la petición, contestar y deshacer. Una petición caduca al minuto o si quien la hizo se va (propuesta, como LinkCable). Solo vale una petición abierta por jugador; otra del mismo sustituye a la anterior.

Todo se valida entero o se descarta, como `WireActor`: claves cortas, como mucho 100, y nombres con los límites de la sala. Solo con jugadores cuyo anuncio incluye `friend-panel`, de la familia Pokémon, con el mismo `familyWire` y la misma historia.

**Se comparte solo si cada uno tiene al otro como pareja de su partida.** Si uno ha deshecho la pareja sin el otro delante, el otro lo ve al coincidir («Ana ha deshecho la pareja») y la borra.

**Se guarda** (puerto `STORAGE`), por cada partida mía: quién es mi pareja y lo último que sé de lo que ha vencido. Así, si cargo una partida anterior, recupero lo suyo aunque no esté.

## Cómo se prueba

- **Tests de cada pieza** con memoria de mentira: lecturas sin cordura, un jefe ya vencido que no se toca, variables que no bajan, la MT que no llega dos veces, sin escribir con una tarea del mapa en marcha, validación de red y la pareja que solo vale si es mutua.
- **`tools/story`**, con el juego real y una copia de una partida antes de un gimnasio: dar ese líder, comprobar medalla, MT y marcas, andar y hablar con alguien, guardar y reabrir la partida. Hay que repetirlo con cada jefe de la tabla antes de darlo por bueno.
- **Dos apps en el mismo PC** con un servidor local, una con cada SoulSilver: emparejarse, que uno venza a un líder y que al otro le llegue, y que le vuelva a llegar tras cargar un estado anterior.

HeartGold queda por confirmar con quien tenga la ROM, como en el mapa.

## Fase 2: combatir juntos

Fuera de este diseño. Antes de diseñarla, dos pruebas desechables:

1. LinkCable sustituye seis funciones de comunicación del juego. Escribirlas desde fuera no vale con el JIT (ADR 0021). Hay que probar si vale que las escriba el propio juego con nuestro código y luego vacíe su caché.
2. Un combate por conexión entre dos melonDS con los paquetes por la sala, a 4×, contando cuántos mensajes salen: el servidor admite 40 por segundo y jugador.

## Cómo lo hace LinkCable (referencia)

Su modo Co-op de HeartGold y SoulSilver (desde el 28 de noviembre de 2026) empareja a dos jugadores por partida. Todos los entrenadores se enfrentan a los dos en un combate doble, y lo que ganan juntos cuenta en las dos partidas. Lo esencial para esta fase:

- **La pareja y la lista de victorias** las guarda su servidor por partida en la nube, y por eso exige cuenta de Google. Cada 2 s, en el mapa y sin combate, compara la lista con la partida y da lo que falte (*«Trainers you and {name} beat together while you were away now count as beaten in your game too»*).
- **Dar una victoria** es escribir en la partida en memoria: el bit de la medalla, la marca de vencido del líder y de sus entrenadores (bandera 1360 + número), banderas que pone o quita y variables al máximo. La MT la mete llamando a la función del juego que añade objetos, y la marca de entregada solo se pone si la añade. Tiene una tabla de 16 líderes y otra de unos 25 eventos (rival, Rocket, chicas kimono, Alto Mando…).
- **Solo comparte lo ganado juntos.** El primer combate contra el rival y los que el juego deja perder se pelean solos.
- **Se empareja** con A delante del compañero o con un botón junto a su nombre. La petición dura un minuto y una partida solo tiene una pareja.
- Llama al juego desde su DeSmuME modificado, en cualquier momento en que el juego esté ocioso. Nosotros, con la tarea del protagonista (ADR 0028).

Fuentes: guía *HeartGold & SoulSilver Co-op* y guía de la 4.ª generación (actualizada el 11 de diciembre de 2026) de linkcable.app; novedades del 28 y 30 de noviembre y del 11 de diciembre de 2026; `play-DJs29mr9.js`, `i18n-CS-VNyrf.js`, la página de la sala `gen4` y `stubs.cpp`, bajados el 13 de diciembre de 2026 (con firecrawl: esta red corta linkcable.app). Deducido, sin confirmar: qué significa cada bandera de sus tablas, la posición de las banderas dentro de la partida y que el combate juntos sea el combate multi por conexión del juego.
