# Perfilar la interfaz para el jugador (diseño)

- Fecha: 2026-12-13
- Estado: aprobado (2026-12-13)
- Parte de: `main` con el PR #24 integrado

## Intención

El usuario quiere que la app esté pensada para el **jugador normal**, no para quien la desarrolla. Hoy la columna de la derecha enseña herramientas de desarrollo (el explorador de memoria) y datos que no aportan nada al jugador (la versión del juego, la lista de funciones, el número de mapa y las coordenadas). La barra de arriba no cabe en una línea con la ventana de fábrica.

Lo que pidió:

- **Quitar del todo el explorador de memoria.** Para buscar direcciones se usan las herramientas de `tools/`.
- **Quitar el panel con la versión del juego y las funciones.**
- **Las ideas que se le propusieron**, todas: barra en una línea, «Tu equipo» sin coordenadas, la casilla de amigos en el mapa dentro de la sala, la columna ordenada para el jugador y un botón para esconderla.
- **En «Tu equipo», el sprite de cada Pokémon**, el mismo que enseña el juego en su pantalla de datos, y al pasar el ratón la tarjeta de estadísticas.

Lo marcado como «propuesta» lo decidimos nosotros y se puede corregir.

## Lo que verá el jugador

```
[SoulSilver] [Guardado hace 5 min] [Estado 1] │ [1× ▾] [Sonido] [Hora] [⛶] [⌨] [▭ Pantallas] [◨]
┌──────────────────────────────────────────┐ ┌ RIVAL (solo en combate) ───────────┐
│                                          │ ├ SALA ──────────────────────────────┤
│                                          │ │ En la sala ABC-DEF [Copiar] [Salir]│
│                juego                     │ │ ☑ Ver a mis amigos en el juego     │
│                                          │ ├ AMIGOS ────────────────────────────┤
│                                          │ ├ TU EQUIPO ─────────────────────────┤
│                                          │ │ [sprite] [sprite] [sprite]         │
│                                          │ │ Typhlo.  Togetic  Ampharos         │
│                                          │ │ Nv. 34   Nv. 31   Nv. 33           │
│                                          │ │ ▓▓▓▓░░   ▓▓▓▓▓▓   ▓▓░░░░           │
│                                          │ ├ CHAT ──────────────────────────────┤
└──────────────────────────────────────────┘ └────────────────────────────────────┘
```

Se hace en **dos cambios**, cada uno en su rama y con su PR:

1. **Limpieza, columna y barra** (`feat/perfilar-interfaz`): todo menos los sprites. Solo toca la interfaz, las herramientas de `tools/` y la documentación.
2. **Los sprites del equipo** (`feat/sprites-del-equipo`): tocan el núcleo, la familia, el motor y el formato de red, y llevan su ADR.

## Cambio 1: limpieza, columna y barra

### Fuera el explorador de memoria

- Se borra el paquete `packages/features/memory-explorer` y su registro en `apps/desktop` (`plugins.ts`, `renderer/features.ts`, `package.json` y el lockfile).
- **Las herramientas de `tools/` no cubren hoy todo lo que hacía.** `tools/chains.py` hace estable una dirección que **ya conoces**, pero encontrarla (los filtros «Ha subido», «Ha bajado», «No ha cambiado») solo se podía hacer en el explorador. Además, la skill `nuevo-juego` dice que se compruebe en el panel de la app que el mapa y las coordenadas son correctos, y ese dato también desaparece de la vista. Para que añadir una versión siga siendo posible (propuesta):
  - **Una búsqueda de valores sobre volcados**, al lado de `chains.py`. Recibe volcados de `tools/headless` en orden, el ancho (8, 16 o 32 bits) y entre cada dos volcados una relación (subido, bajado, igual, distinto, subido en N, igual a V). Lista las direcciones que la cumplen en todos los volcados. `plan-ejemplo.json` ya hace volcados así: quieto, dos pasos a la derecha y uno abajo.
  - **`tools/headless` imprime lo que lee el motor** (mapa, casilla y equipo, por `POSITION` y `PARTY`) en cada paso `shot`, para comprobar una versión sin abrir la app.
- Se actualizan el README («Cómo encontrar direcciones»), la skill `nuevo-juego` (pasos 1, 3 y 5) y los `CLAUDE.md` que nombran el explorador o el panel.

### Fuera el panel del juego; un aviso solo si algo falla

- Desaparece la sección con el título, el código del juego, el nivel de reconocimiento y la lista de funciones. El nombre del juego sigue en la barra.
- **Ese panel era el único que decía por qué algo no funciona.** «Amigos en el mapa» es la única funcionalidad que se desactiva entera (pide `OVERWORLD`), y sin el panel desaparecería sin explicación. Por eso, arriba de la columna sale un aviso **solo cuando hace falta** (propuesta):
  - juego no reconocido: «Este juego no se reconoce: algunas funciones no van a estar.» (no «solo puedes jugar y usar la sala»: la familia puede seguir encontrando el equipo);
  - otra versión del juego (`prefix`) o versión no verificada (`code`): «Esta versión del juego no está comprobada: puede que algo no funcione bien.»;
  - después, una línea por cada funcionalidad que no está disponible: «Amigos en el mapa: <motivo>».
- Con un juego reconocido y todo disponible, no sale nada.

### «Tu equipo»

- El panel de estado pasa a llamarse **«Tu equipo»** (el título y el `name` del plugin; el id `status-panel` no cambia).
- Se quita la línea «Mapa · X · Y». La lógica deja de leer `POSITION` (copiaba memoria cada 6 fotogramas para nada), y `StatusMsg` pierde `position`. Es un mensaje local que no viaja por la sala.
- El resto sigue igual hasta el cambio 2: la lista, la tarjeta al pasar el ratón y «equipo encontrado automáticamente».

### Orden de la columna

De arriba abajo (propuesta):

1. El aviso, si lo hay.
2. **Rival en combate**, solo mientras dura el combate (fuera de él ya no pinta nada).
3. **Sala**, con la casilla «Ver a mis amigos en el juego» dentro, debajo de la lista de jugadores, cuando hay un juego cargado y la funcionalidad está disponible.
4. **Amigos** (el panel de amigos, con la pareja).
5. **Tu equipo**.
6. **Chat**.

- El orden y el sitio de cada interfaz los decide la app (`renderer/features.ts`), no cada funcionalidad. Así «Amigos en el mapa» puede ir dentro de la sección de la sala sin que la sala sepa nada de ella. Las funcionalidades siguen sin conocerse entre sí.
- «Amigos en el mapa» deja de tener título propio: es una casilla.

### Esconder la columna

- Un botón al final de la barra esconde y enseña la columna, y el juego ocupa el hueco. Se recuerda entre sesiones, como el resto de ajustes (`settings.ts`, con su validación).
- **Con la columna escondida, los diálogos siguen saliendo.** La petición de pareja vive hoy dentro del panel de amigos; si la columna se oculta con `display: none`, el diálogo no se vería. Hay que esconderla de forma que los diálogos y los avisos sigan a la vista.
- El tamaño del juego en la ventana se recalcula al esconderla y al enseñarla.

### La barra en una línea: «Pantallas»

- Tamaño, reparto entre pantallas, disposición e intercambiar pasan a **un botón «Pantallas»** con su panel, como «Sonido» y «Hora» (`useMenu`, `.popover`). Con una consola de una sola pantalla, solo sale el tamaño.
- Siguen igual: lo que hace cada control, la tecla E para intercambiar y que el teclado vuelva al juego tras usar un control con el ratón (`useFocusBack`).
- A 1280 px de ancho, el tamaño con el que se abre la ventana, la barra cabe en una línea con el juego cargado.

## Cambio 2: los sprites del equipo

> **Cambiado después de verlo en la app (2026-12-13):** el usuario prefirió los **iconos del menú de equipo** (32×32) a los sprites de la pantalla de datos, en una fila por Pokémon con el objeto que lleva. Sobran, por tanto, el variocolor y el sexo, también en la red: solo queda `egg`. Lo vigente está en el ADR 0035; lo que sigue se conserva como se decidió entonces.

### Lo que se ha comprobado

Con una copia de la partida del usuario en `tools/headless`, se abrió la pantalla de datos de su Chikorita. El sprite que pinta el juego coincide **píxel a píxel** (904 de 904 píxeles visibles) con el primer fotograma del **sprite frontal de combate** de la ROM:

- archivo `a/0/0/4` de la ROM (HeartGold y SoulSilver), un NARC de 2964 archivos: 6 por especie, de la 0 a la 493;
- cada sprite es un NCGR de 160×80 a 4 bits por píxel (dos fotogramas de 80×80, uno al lado del otro), cifrado: cada `u16` se combina por XOR con un generador que empieza en el primer `u16` cifrado (`semilla = semilla × 0x41C64E6D + 0x6073`, se usan los 16 bits de abajo, del principio al final);
- los datos empiezan en el byte `0x30` del NCGR y la paleta normal está en el archivo `especie × 6 + 4` (NCLR, 16 colores BGR555 desde el byte `0x28`);
- el Chikorita macho es el archivo `especie × 6 + 3`. Que el `+2` sea la hembra y el `+5` la paleta variocolor está por comprobar con una especie que cambie (Pikachu, Wobbuffet) y con un variocolor.

### Qué se ve

- **El sprite de la pantalla de datos**: el primer fotograma, quieto, a 40×40 (mide 80×80; el usuario lo pidió pequeño, con una captura de LinkCable), con su paleta normal o variocolor y su versión de hembra si la especie la tiene. Sin animación (propuesta).
- **Formas** (Unown, Deoxys, Burmy, Shellos, Giratina, Rotom…) y **huevos**: con su propio sprite, que está en otro archivo de la ROM (en el código descompilado `pret/pokeheartgold` se llama `otherpoke`). Si una forma no se encuentra, sale la normal.
- Cada Pokémon es una fila (al principio era una cuadrícula de 3 columnas; el usuario la cambió al verla): el sprite, el mote, «Nv. N», el objeto que lleva, los PS en número y una barra de PS verde, amarilla o roja como en el juego (más de la mitad, más de un quinto, el resto). Un huevo pone «Huevo», sin nivel, sin objeto, sin PS y sin tarjeta, como hoy.
- Al pasar el ratón (o llegar con el teclado), la **tarjeta de estadísticas de siempre**, con una línea arriba: mote, especie, nivel y PS.
- **Los equipos de tus amigos se ven igual**, porque usan la misma lista (`PartyList`). Sus sprites salen de **tu** ROM, a partir de la especie, la forma, el sexo y si es variocolor.
- Si no hay sprite (un juego sin motor, o algo que no se pudo leer), la celda sale sin imagen y lo demás igual. Nunca un error.

### Cómo llega

- **El núcleo da a los plugins acceso de lectura a la ROM.** Hoy solo ven su cabecera (`RomInfo`). Cambia un contrato del núcleo (ADR). Tiene que valer también en la web (ADR 0007), y no debe guardar una segunda copia de la ROM entera (128 MB) si se puede evitar.
- **`systems/nds`** lee los formatos de la DS, que no son de ningún juego: el sistema de archivos de la ROM, NARC, NCGR y NCLR.
- **La familia Pokémon (`gen4/`)** sabe lo que es de la cuarta generación: el cifrado y los 6 archivos por especie. Gana la capacidad **`SPRITES`** (o el nombre que elija el ADR), sin respaldo de familia: la ofrece cada motor que sepa dónde están.
- **El motor de HeartGold y SoulSilver** la implementa con las rutas de su ROM y guarda en memoria lo que ya ha leído.
- **Las funcionalidades** («Tu equipo» y el panel de amigos) mandan a su interfaz cada sprite **una sola vez**: el equipo se manda cada 6 fotogramas, y los píxeles no deben ir con él. La interfaz los guarda y los pinta en un `<canvas>`, porque la CSP de la ventana no deja imágenes `data:` ni `style={…}`.
- `PartyMon` gana `shiny` y `female`, que se calculan del PK4: los ids del entrenador y el PID para el variocolor, y el byte de forma para el sexo.

### Formato de red

- Para dibujar el equipo de un amigo hace falta saber si cada Pokémon es variocolor y si es hembra. Hoy no viaja, y los ids del entrenador no se mandan a propósito (ADR 0015).
- **`WirePartyMon` gana tres campos opcionales**, `shiny`, `female` y `egg` (sin él, el huevo de un amigo saldría como el Pokémon que lleva dentro), que no dicen nada de los ids. Una app anterior no los manda (sale el sprite normal) y no los lee. Es un cambio del formato de red (ADR).

### ADR

Un ADR nuevo, «Los sprites de los Pokémon salen de la ROM de cada jugador», con el acceso del núcleo a la ROM, la capacidad nueva y los campos de red. Va en el mismo cambio.

## Objetivos

- La columna enseña solo lo que usa el jugador, en el orden en que lo usa.
- El equipo se reconoce de un vistazo, con los dibujos del propio juego.
- La barra cabe en una línea a 1280 px.
- Añadir una versión de un juego sigue siendo posible sin el explorador.

Después, el usuario pidió quitar también el mapa y las coordenadas del panel de amigos (2026-12-13).

## Fuera de esto

- Sprites animados, iconos del menú de equipo o sprites en el panel del rival (pueden venir después).
- Cambiar los colores o el estilo general de la app.
- Avisar de mensajes nuevos del chat con la columna escondida.

## Lo que no puede pasar

- Repartir dibujos de Nintendo con la app o en el repositorio.
- Necesitar internet para ver los sprites.
- Que algo deje de funcionar sin que el jugador sepa por qué.
- Que una pregunta de pareja no se vea por tener la columna escondida.

## Alternativas consideradas

**De dónde salen los sprites:**

- **Los iconos del menú de equipo** (32×32, de la ROM): caben mejor y son más fáciles, pero el usuario quiere los de la pantalla de datos.
- **Descargarlos de internet** (PokeAPI): menos código, pero sin conexión no hay sprites, la ventana tendría que hablar con un dominio de fuera y dependeríamos de un repositorio ajeno.
- **Meterlos en la app**: repartiría dibujos de Nintendo en el instalador y en el repositorio público. Descartado.
- **Elegida: el sprite de la pantalla de datos, sacado de la ROM de cada jugador.**

**El explorador:**

- **Dejarlo solo en la versión de desarrollo** (`pnpm start`): menos trabajo, pero el usuario prefiere no mantenerlo.
- **Elegida: borrarlo**, y cubrir en `tools/` lo que solo hacía él.

## Lo que queda para quien lo construya

- La forma exacta del acceso a la ROM en el núcleo y de la capacidad de sprites, en el ADR.
- Dónde están las formas y los huevos en la ROM de HeartGold y SoulSilver, y cómo se numeran.
- Cómo se mandan y se guardan los sprites entre la lógica y la interfaz.
- Cómo se esconde la columna sin esconder los diálogos.
- Los textos exactos, siguiendo los de este documento.

## Comprobación

- Cada parte con TDD. Los decodificadores se prueban con datos hechos a mano: **en el repositorio no entra nada sacado de la ROM.**
- Con el juego real (propuesta: una herramienta en `tools/`, como las demás): sacar los sprites de la ROM del usuario y compararlos píxel a píxel con la pantalla de datos de `tools/headless`. Una especie normal, una con hembra distinta, un variocolor, un Unown y un huevo, según lo que tenga la partida.
- La app con la ventana de fábrica: la barra en una línea, la columna en su orden, esconderla y volver a enseñarla, y una petición de pareja con la columna escondida.
