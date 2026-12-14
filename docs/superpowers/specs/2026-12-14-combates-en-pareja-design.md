# Combates en pareja (diseño)

- Fecha: 2026-12-14
- Estado: aprobado (2026-12-14)
- Parte de: `main` con el PR #30 integrado
- Es la fase 2 de [Historia en pareja](2026-12-13-historia-en-pareja-design.md)

## Intención

El usuario quiere «hacer combates dobles con tu compañero durante toda la historia»: que la pareja no solo comparta lo que gana cada uno, sino que pelee junta.

Decidió él:

- El compañero **se une desde donde esté**, no solo si está cerca.
- El combate usa **el modo por conexión del propio juego** (enfoque 1).
- **Todas las versiones con un solo código.** Nada de código ni tablas de direcciones por versión.

Aprobó también, al ver la lista, el comportamiento de «Lo que verá el usuario». Lo marcado con **(nuevo)** es decisión nuestra posterior a esa lista y se puede corregir.

## Lo que verá el usuario

A Ana la reta un entrenador. Su juego se queda quieto en el mapa, y a Samuel, su pareja, le sale:

```
┌ ¡Combate en pareja! ──────────────────────────┐
│ Un entrenador ha retado a Ana.                │
│ ¿Te unes? Llevas a tus tres primeros Pokémon. │
│ [ ] Unirme siempre sin preguntar              │
│                     [Ahora no]   [Unirme]     │
└───────────────────────────────────────────────┘
```

Mientras, Ana ve **(nuevo)**:

```
┌ Esperando a Samuel ───────────────────────────┐
│ Le hemos preguntado si se une al combate.     │
│                              [Pelear a solas] │
└───────────────────────────────────────────────┘
```

- **Espera:** un minuto como mucho. Si Samuel dice que no, no contesta o está en otro combate, Ana pelea sola y sin más avisos.
- **Si Samuel está en un menú o un diálogo,** entra al cerrarlo, dentro de ese minuto.
- **Equipos:** cada uno lleva los tres primeros Pokémon que puedan luchar (ni huevos ni debilitados) y maneja solo los suyos. Si no tiene ninguno, no se le pregunta **(nuevo)**.
- **Rivales:** un entrenador solo reparte su equipo entre los dos lados. Con un único Pokémon, se le añade otro parecido. Dos entrenadores que retan juntos van uno a cada lado. Los niveles son los del juego.
- **Si ganáis,** la experiencia y el premio son para los dos, y el entrenador cuenta como vencido en ambas partidas. Esto último ya lo hace la historia compartida.
- **Si ganáis pero a uno no le queda ningún Pokémon en pie,** el primero se queda con 1 PS, para que no se quede tirado **(nuevo)**.
- **Si perdéis,** los dos volvéis al Centro Pokémon, como en el juego.
- **Al terminar,** cada uno sigue donde estaba.
- **Siempre a solas:** el primer combate contra el rival, los que el juego te deja perder, y los que ya llevan un acompañante de la historia, como Lance en la guarida Rocket **(nuevo)**.

### Si se corta la conexión

**Aquí cambia algo de lo aprobado.** La lista decía que quien siguiera conectado terminaría el combate. Solo puede hacerlo el juego del **retado**, porque es el que lo decide todo:

- **Si se va el compañero,** el retado sigue, y el juego elige por el que falta. Si no se consigue (ver «Riesgos»), el combate empieza de nuevo a solas, con su equipo como estaba.
- **Si se va el retado,** el compañero vuelve a su mapa con su equipo como estaba, sin ganar ni perder.
- Un corte de menos de 20 segundos no se nota más que como una espera: al volver, se manda lo que falte **(nuevo)**.

## Fuera de esta versión

Los salvajes en pareja, ajustar la dificultad o los niveles, ocupar el sitio de los acompañantes de la historia, más de dos jugadores, y Diamante, Perla y Platino.

**Sería un fracaso aunque funcionara** que una partida acabase con datos de la otra, que se perdiera un Pokémon, que el juego se quedara colgado esperando a alguien, o que hubiera que tocar código para cada idioma.

## Enfoques considerados

1. **El combate por conexión del propio juego (elegido).** HeartGold y SoulSilver ya traen «dos jugadores conectados contra dos entrenadores». Un solo juego decide y el otro lo sigue: los dos ven siempre lo mismo. Es lo que hace LinkCable. A cambio, en ese modo el juego no da experiencia ni premio, y hay que darlos después.
2. **Un combate con acompañante en cada juego,** mandando solo lo que elige cada uno. Quizá daría la experiencia él solo, pero son dos combates calculados por separado: una diferencia cualquiera daría resultados distintos en cada partida. No se probó.

Cómo cambiar las funciones de comunicación del juego, que es código:

- **Escribir y vaciar la copia del emulador con un estado de guardado al momento (elegido).** Probado: unos 55 ms, con el juego parado. No toca el núcleo.
- **Un parche en nuestro núcleo.** Sin pausa, pero otra versión del núcleo que compilar y mantener. Queda como mejora si la pausa molesta.

## Lo que demostró la prueba (2026-12-14)

Dos procesos sin ventana, SoulSilver España, copias de la misma partida, los paquetes pasados a mano:

- El combate funciona completo: entradas, turnos, elegir objetivo, debilitados, relevos y frases finales. Los cuatro últimos ensayos acabaron en victoria en los dos juegos, con unos 100 ms de retraso a 1× y a 4×.
- Un combate normal de entrenador se puede **retener** cambiando la función de su tarea, esperar, convertirlo y soltarlo. El retado vuelve al mapa por el camino normal del juego.
- Las funciones que el juego ya había ejecutado siguen con el código antiguo hasta cargar un estado. Las demás, no.
- **El compañero no puede volver por los caminos del juego.** El del combate por conexión apunta el resultado en un historial que aquí no existe, y se cuelga. El del combate normal copia a la partida el equipo y la ficha del lado 0, que son los del **otro**: en un ensayo acabó con el nombre y el dinero de su pareja.
- Pico de mensajes: 18 por segundo de juego el retado y 9 el compañero. A 4× pasaría de los 40 por segundo que admite el servidor (ADR 0014).
- **28 funciones se encuentran por su huella** en SoulSilver España y en SoulSilver Europa (inglés), una sola vez cada una.

**Sin probar:** perder, un corte, un entrenador que te reta en el mapa con su guion, mezclar versiones, y dos PC por internet.

## Cómo se construye

| Capa | Qué gana |
|---|---|
| `core` | `Memory.writeCode`: escribir código que el juego quizá ya haya ejecutado |
| `adapters/libretro-desktop` | Su implementación: escribir, guardar un estado y cargarlo |
| `families/pokemon` | La capacidad `DUO_BATTLE` y el formato de red del combate |
| `engines/pokemon-hgss` | `src/duo-battle/`: las huellas, el código que va dentro del juego, convertir el combate y cerrarlo |
| `features/friend-panel` | `src/logic/duo/`: preguntar, llevar los paquetes por la sala, los cortes; y los dos diálogos |
| `tools/duo-battle` | La prueba con el juego real, en dos procesos |

Va en el panel de amigos y no en una funcionalidad nueva porque la pareja vive ahí, y una funcionalidad no puede usar otra (ADR 0003).

### Un solo código para todas las versiones

- **Las funciones se buscan por su huella,** como las del mapa (ADR 0028): sus primeras instrucciones, con los saltos en blanco. Las direcciones de datos se leen del propio código encontrado. `findGameCode` se generaliza para las dos cosas.
- **La tabla de premios** va como dato en el código: es del juego y no de una versión (ADR 0008). *Cambiado al desarrollar:* el diseño decía buscarla en la memoria.
- **Lo que sale de la ROM** (equipos de entrenadores, experiencia por especie) se lee por su ruta, igual en todas, como los sprites (ADR 0035).
- **Todo o nada:** si una huella no aparece exactamente una vez, en esa versión no se ofrecen los combates en pareja y no se toca el juego. El panel lo dice. La historia compartida sigue igual.
- **`versions/*.json` no cambia.** Un test impide que `src/duo-battle/` lea el idioma, el código o los datos de una versión.
- **Una herramienta lo comprueba con cualquier ROM** (`tools/duo-battle --huellas <rom>`): dice qué aparece y qué no, para que quien tenga HeartGold u otro idioma lo mire en un minuto. Arreglar una huella vale para todas a la vez.

Los jugadores pueden llevar versiones distintas: los datos que se cruzan son los del propio juego, iguales en todas. Hay que confirmarlo con las dos ROMs.

### Dentro del juego

Un bloque en la memoria que el juego declara libre, junto al de los amigos del mapa y sin pisarlo, con:

- **El conector.** Lo que el juego manda va a una cola de salida. Lo que llega, a una de entrada que una tarea del juego reparte en cada fotograma. Las funciones cambiadas miran una marca: sin combate en pareja, contestan lo mismo que el juego sin conexión.
- **La espera.** El combate de un entrenador se retiene **desde dentro del juego**, en el mismo fotograma en que se crea. Desde fuera se llegaría tarde con el juego acelerado.
- **El cierre del retado.** Una función nuestra envuelve la tarea del combate. Cuando termina, y antes de que el juego copie el equipo a la partida, vuelve a juntar los tres que lucharon con los que se quedaron fuera.
- **El cierre del compañero.** Una tarea propia hace salir del mapa, combatir y volver. **Nunca copia nada a la partida.** Lo que cambia en sus Pokémon lo escribe el motor después, en el mapa.

**Red de seguridad:** antes de empezar se guarda una copia del equipo y la ficha. Al volver al mapa, si el nombre, el ID, el número de Pokémon o quiénes son no coinciden, se restaura la copia entera.

### Después del combate

Con el mapa libre (`watchField`, ADR 0028), el motor aplica a cada partida, una sola vez:

- **PS, estado, PP y objeto gastado** de los que lucharon, reconocidos por su número interno (el PID).
- **Premio:** el que daría el juego, entero para cada uno.
- **Experiencia:** la que daría el juego por cada rival debilitado, a los de cada uno que participaron y siguen en pie, con Repartir Experiencia y Huevo Suerte. Los puntos de esfuerzo, igual.
- **Subir de nivel:** las estadísticas las calcula el juego. Si toca un movimiento y hay hueco, se aprende. Si no hay hueco, se abre la pantalla del propio juego para elegir cuál olvida. Las evoluciones usan la escena del propio juego.

El panel lo cuenta en una línea: «Habéis vencido a Joven Chano. Chikorita ha subido al nivel 14.»

### La capacidad `DUO_BATTLE`

- `available()`: si esta versión del juego lo permite y hay Pokémon para luchar, o el motivo por el que no.
- `challenge()`: el combate retenido (los números y el nombre de los entrenadores), o null.
- `fightAlone()`: soltar el combate retenido.
- `start(side, challenge, link)`: empezar, como retado o como compañero. `link` lleva y trae paquetes sin saber de salas.
- `status()`: preparando, en combate, aplicando, o terminado y cómo.
- `partnerGone()`: el otro no va a volver.

La funcionalidad decide **con quién** y habla con la sala. El motor decide **cuándo y cómo**, y no sabe de redes.

### La red

Por un canal propio, `friend-panel.battle`, con `v: 1`. Solo con la pareja mutua, y solo si ha dicho `ready`: una app anterior no recibe nada.

- `ready`, `invite` (los entrenadores y un número de combate), `cancel`, `answer`, `go`, `over`.
- `data`: los paquetes del juego, en base64, agrupados. **12 mensajes por segundo como mucho por jugador.** Durante un combate el mapa no manda nada, así que queda margen. A 1× añade menos de 85 ms, que en un combate por turnos no se nota.
- Cada `data` lleva su número y el último recibido. Lo que no está confirmado se guarda y se reenvía tras un corte.
- **El retado ordena:** los paquetes del compañero le llegan a él, y los dos juegos los reciben en el mismo orden.
- Todo se valida entero o se descarta: comandos conocidos, tamaños del juego, 12 KiB por mensaje. **Un equipo que no se pueda descifrar entero cancela el combate** antes de llegar al juego.

### Estados de guardado

Cargar un estado en mitad de un combate en pareja cuenta como irse: el otro recibe `over`. *Cambiado al desarrollar:* **durante un combate en pareja no se puede guardar un estado**. Uno guardado dentro no se podría cargar: cerrar ese combate lleva al juego por su camino de error de conexión, y se cuelga.

## Cómo se prueba

- **Tests de cada pieza** con memoria de mentira y el intérprete de Thumb que ya usan los del mapa: huellas repetidas o ausentes, las colas llenas, el cierre de cada lado, restaurar la copia, seis Pokémon que siguen siendo seis, experiencia contra ejemplos del juego, mensajes mal formados, reenvíos y desorden.
- **`tools/duo-battle`,** con el juego real en dos procesos y copias de partidas: ganar, perder, uno, dos y varios rivales, un relevo, un corte de cada lado, a 1× y a 4×, España con España, inglés con inglés y mezcladas. Tras cada combate guarda, reabre la partida y compara ficha, equipo, mochila y banderas.
- **Dos apps en el mismo PC** (`tools/coop`) con un entrenador de ruta y un líder.
- **Antes de unirlo:** un combate con un amigo por internet.

HeartGold y los demás idiomas quedan por confirmar con quien tenga la ROM. Mientras, si algo no cuadra, simplemente no se ofrece.

## Riesgos, por orden de comprobación

Cada uno se prueba con el juego real antes de construir encima:

1. **Un entrenador del mapa con su guion,** y perder: la prueba lanzó ella el combate.
2. **Mezclar versiones.**
3. **Que el juego elija por el que falta.** Si no sale, el combate empieza de nuevo a solas.
4. **Las pantallas del juego para olvidar un movimiento y evolucionar.** Si no salen, se pregunta en una ventana de la app, y la evolución espera a la siguiente subida de nivel.

## ADR que lleva

- `Memory.writeCode`.
- La capacidad `DUO_BATTLE`, ejecutar código en el juego y las huellas como única fuente.
- El formato de red del combate.

Todo va en una rama y se publica de una vez: sin la experiencia, unirse saldría peor que pelear a solas.

## Cómo lo hace LinkCable (referencia)

- Mismo modo de combate, mismos tres Pokémon, y un minuto para contestar desde cualquier sitio.
- Cambia las mismas funciones de comunicación. Su emulador puede hacerlo en marcha; el nuestro necesita el estado de guardado.
- Retiene el combate cambiando la tarea del entrenador, y parte en dos el equipo de uno solo.
- Agrupa, numera y reenvía los mensajes, y contesta por quien se va.
- **Usa tablas de direcciones por versión.** Aquí no, por decisión del usuario.

Fuentes: guía *HeartGold & SoulSilver Co-op*, novedades del 28 y 30 de noviembre y del 11 de diciembre de 2026, y `play-M5_nDVPy.js`, bajado el 14 de diciembre de 2026. Las funciones del juego, de pret/pokeheartgold. No se copia código de LinkCable.
