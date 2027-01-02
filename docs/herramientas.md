# Las herramientas

Cómo se investiga la memoria de un juego y cómo se comprueba cada cosa con el juego real. Las órdenes se ejecutan desde la raíz del repositorio.

## Añadir una versión de un juego

Las versiones son **datos** (ADR 0008): `packages/engines/pokemon-gen4/versions/<id>.json`, con la huella SHA-1 de la ROM, su código, idioma y direcciones. Lo que ya sabemos de SoulSilver España (`soul-silver-es.json`): `0x021118C0` apunta al bloque de datos de la partida; en `+0xA0` está el equipo y en `+0x1244` la posición (mapa, entrada, x, y; 4 bytes cada uno). Una ROM con el mismo código pero otra huella se usa como "no verificada"; una de otro idioma o región, sin datos, también debería funcionar: la app encuentra sola el equipo y la posición (ADR 0018), aunque aún no se ha probado con una ROM real de otro idioma. Añadir sus datos es opcional.

## Cómo encontrar direcciones

El juego coloca sus datos en un sitio distinto en cada carga, así que cada dato se guarda como una **cadena de punteros**: una dirección fija que contiene un puntero, más desplazamientos.

Todo se hace con `tools/` y una **copia** de tu `.sav`, nunca el original.

**1. Encontrar el valor.** `tools/headless` arranca el juego sin ventana, sigue un plan de pulsaciones y vuelca la RAM en los pasos `dump`. En cada paso `shot` guarda una captura y dice qué lee el motor: mapa, casilla, equipo, combate y objetos del mapa. Un paso `{"touch": [x, y]}` toca la pantalla de abajo (256×192), y `{"save": "nombre"}` deja en la salida la partida que haya guardado el juego. `{"instantText": true}` enciende desde ahí el texto instantáneo. `tools/scan` busca en esos volcados las direcciones cuyo valor cambia como le digas. Entre cada dos volcados va una relación: `sube`, `baja`, `igual`, `cambia`, `+N` o `-N`. Un volcado puede llevar su valor conocido (`runA-a=483`). `plan-ejemplo.json` vuelca quieto, tras dos pasos a la derecha y tras uno abajo; así se busca la X:

```bash
pnpm --filter @ss-link/tools headless -- "ruta/a/la.rom.nds" copia.sav salida tools/headless/plan-ejemplo.json
pnpm --filter @ss-link/tools scan -- salida 16 runA-a sube runA-b sube runA-c igual runA-d
```

Con una ROM de **3DS**, la partida es el archivo `main` de su carpeta, `touch` va de 0 a 319 y de 0 a 239, y cada `dump` son varios archivos, uno por zona de memoria en uso, con su dirección en el nombre. Usa `{"until":"position","press":"A"}` para cargar la partida. El motor de X e Y recuerda la última posición incluso en menús y combates. Todavía no sabe cuándo se puede andar (`map`). Para el combate admite `battle` y `battle-end`. Tras guardar en el juego, espera 50 fotogramas antes de un paso `save`: hasta entonces da la partida anterior. Para comprobar una dirección, `--leer=<dirección>:<bytes>` la enseña en cada captura (también en DS). Con `plan-xy.json`, Pokémon Y entra al mapa y anda un poco:

```bash
pnpm --filter @ss-link/tools headless -- "ruta/a/la.rom.3ds" copia-de-main salida tools/headless/plan-xy.json --leer=0x005E9E90:4
```

Con una ROM de **GBA** se puede empezar de cero, con un guion en vez de la copia. El motor aún no sabe si el personaje responde ni si hay un combate, así que el plan espera valores de la memoria (`mem:`, más abajo) o `position`. `plan-esmeralda.json` llega a Villa Raíz con las dos versiones, y `--leer` sigue el puntero de `gSaveBlock1Ptr`: X, Y (dos bytes cada una), grupo de mapas y mapa.

```bash
pnpm --filter @ss-link/tools headless -- "ruta/a/la.rom.gba" - salida tools/headless/plan-esmeralda.json "--leer=[0x03005D8C]:6"
```

Para comprobar las copias de la Ruta 2 (`EKJA.sav` y `EK2A.sav`), usa `tools/headless/plan-ruta2-xy.json` en la misma orden. Las capturas muestran al personaje en la hierba, la Pokédex de Kalos Centro con dos capturados y la mochila con nueve Poké Balls. El plan cierra el aviso de amigos del primer arranque. Para preparar partidas más avanzadas, sigue jugando sobre la copia y guarda desde el menú antes de usar `save`. Para leer el combate usa `battle` como se indica más abajo.

Si quedan muchos candidatos, añade más pasos al plan o di el valor que esperas.

**2. Hacerla estable.** Una dirección encontrada así suele dejar de valer al recargar el juego. Repite el plan en 2-3 sesiones con tiempos distintos (cambia los `wait`) y busca el dato en cada una. Después pasa los volcados a `tools/chains.py`, que lista los punteros que llegan al dato en **todas** las sesiones:

```bash
python tools/chains.py salida runA-a:0x0227D51C runB-a:0x0227D46C
```

### Quién está en el campo en un combate

En **X e Y** se juega hasta que se descarga el módulo de combate. La prueba imprime los cambios de PS y marca entre corchetes a los combatientes activos. Se usa una copia de la partida fuera del repositorio. La herramienta solo pulsa botones y toca la pantalla.

```bash
pnpm --filter @ss-link/tools battle -- juego.3ds copia.sav --caso salvaje --capturas salida
```

- `salvaje` (por defecto, también en `pnpm ready` para el lector de combate) parte de la hierba de la Ruta 2, alterna derecha e izquierda y huye.
- `horda` parte de la primera visita a la Ruta 5, en (703,475), con Miel en el segundo hueco de Objetos. La escena de Lucario termina en las flores. Usa Miel, comprueba los cinco activos y huye.
- `entrenador` parte justo al sur de un entrenador con dos Pokémon, mirando hacia él o con paso libre al norte. El primer ataque debe bastar para derrotarlos. Se comprueba el nombre, el relevo y que el derrotado conserve su hueco con cero PS. En las pruebas se usó el entrenador 55 en una copia de la Ruta 2 ([investigación de los equipos](https://github.com/SamuelFriasNieto/ss-link/blob/7602601d/docs/combate-xy.md)).

En **DS** se usan las opciones siguientes.

`BATTLE` dice qué Pokémon de cada bando está en el campo. En HG/SS es un byte por combatiente en el contexto del combate (`battleContext.selected` en el `game.json` de su programa, `+0x219C`, igual en Platino, Diamante y Perla: jugador, rival, jugador 2, rival 2). Otro juego de la 4.ª generación tiene el mismo campo en otro sitio, y se encuentra igual:

```bash
pnpm --filter @ss-link/tools battle -- "ruta/a/la.rom.nds" copia.sav --dificultad Harder --buscar
```

Contra Pegaso con `Harder`, tu primer Pokémon, reforzado solo en la memoria, tumba a cada rival de un golpe. La herramienta no se fía de ningún byte para saber quién está en el campo: es **el que pierde PS** (`tools/battle/field.ts`). Con esa secuencia vuelca el contexto en cada cambio y busca con `tools/scan` los bytes que la siguen. Al acabar dice la secuencia, lo que leyó `BATTLE` en cada cambio y los desplazamientos candidatos. Con HeartGold EU: `0, 5, 1, 3, 2, 4` y un solo candidato, `+0x219C`.

**Hace falta un rival que no saque en orden.** Con el sabio Nico (tres Pokémon, en orden) aciertan muchos bytes que no son: `+0x21AB` pasó esa prueba y luego se quedaba en el segundo (#128). Para otro juego hace falta, además, un motor que sepa encontrar el combate (`findBattlePointer`) y su guion para llegar a un entrenador.

## Esperar en vez de contar fotogramas

Lo que tarda el juego en llegar a un sitio cambia con la partida y el idioma, y una pulsación de más acaba en otro menú. En un plan de `headless`, `until` juega hasta que se cumple una condición, según lo que lee el motor:

```json
[
  {"until": "map", "press": "A"},
  {"until": "battle", "press": "LEFT,RIGHT", "max": 5000},
  {"until": "battle-end", "press": "A", "max": 15000},
  {"until": "map", "press": "B"},
  {"shot": "fin"}
]
```

- **Condiciones**: `position` (hay una posición, aunque el personaje no responda), `map` (el personaje está en el mapa y responde: sin diálogos, menús ni puertas), `map:33` (en ese mapa), `other-map` (en uno distinto del de ahora), `at:33,120,45` (mapa y casilla), `battle` y `battle-end`. Solo en `headless`, y sin necesitar motor: `mem:0x03005D8C:2=0A09` (esos dos bytes, en ese orden) y `mem:[0x03005D8C]+4:2=0009` (los que hay a 4 de donde apunta ese puntero).
- **`press`** es opcional y se repite mientras espera. La coma alterna (`LEFT,RIGHT`, para pasear por la hierba) y `+` pulsa a la vez (`B+LEFT`). En cuanto se cumple la condición deja de pulsar. `frames` (6, o 24 al andar) y `after` (20) son lo que dura cada pulsación y su pausa.
- **`max`** (3600, un minuto de juego) corta la espera: la herramienta falla y deja una captura `parado-<paso>` con lo que lee el motor.

El primer paso del ejemplo entra en cualquier partida ya empezada, así que no hace falta calcular el arranque. Las demás herramientas que admiten un plan no conocen `until` y lo rechazan.

## Probar la app

`tools/app` abre la app con su ventana y la deja abierta entre órdenes: si algo no sale, se corrige y se sigue desde ahí, sin volver a arrancar.

```bash
pnpm --filter @ss-link/tools app open --rom=<rom> --sav=<partida> --shots=<carpeta temporal>   # abre y entra en la partida
pnpm --filter @ss-link/tools app do until:battle/LEFT,RIGHT/5000 shot:combate
pnpm --filter @ss-link/tools app do click:Curar wait:200 text
pnpm --filter @ss-link/tools app close
```

- **Dos copias en una sala**: `open … --two` (o `--rom-b` y `--sav-b`, si la segunda juega a otra cosa). Después, `do a`, `do b` o `do ab`, que las mueve a la vez. Sin decirlo, la primera.
- **Jugar**: `until:<condición>[/<teclas>[/<máx>]]`, con las condiciones de arriba; `press:<teclas>[/<fotogramas>[/<pausa>]]`; `touch:<x>,<y>`, en la pantalla de abajo, y `wait:<fotogramas>`. Todo son **fotogramas del juego**: aunque el PC vaya cargado y el juego a tirones, cada tecla cae en su sitio.
- **La ventana**: `click:<texto del botón>` (si no está, dice cuáles hay), `text` (todo el texto), `shot:<nombre>` y `js:<expresión>`.
- **Cada orden acaba diciendo** mapa, equipo, combate, velocidad real y el texto de la ventana. Si una acción falla, para ahí, deja una captura `parado` y termina con error, pero la app sigue abierta.
- Entre órdenes el juego sigue andando: no lo dejes a mitad de algo que no espere.
- Juega con **copias**, que se borran al cerrar, con las capturas si no hay `--shots`. Sin órdenes durante 15 minutos se cierra sola. Hay una por copia del repositorio, así que dos worktrees no se molestan.
- Las ventanas tapadas se siguen pintando, así que las capturas son siempre de ahora.
- `--new` empieza sin partida y `--no-enter` se queda en el título.

Lo hace el motor de la app con la orden `drive`, que la versión publicada ignora.

## Partidas para las pruebas

Usa copias de partidas pasadas la introducción. Las herramientas preparan en memoria el equipo, la posición y el progreso que necesitan. En `duo-battle` las dos ROMs deben ser del mismo programa. En `story` y `overworld` se simula al compañero y se puede comprobar la compatibilidad con otra ROM usando `--rom-b <rom>`. Para comprobar las escenas de historia, ejecuta `pnpm --filter @ss-link/tools story-scenes -- <rom> <copia.sav>`.

En Platino, Diamante y Perla, `battle` cambia su propia copia de la partida para continuar delante de un entrenador de la Ruta 203, y no admite `--dificultad`, `--buscar` ni `--exp`.

Cada herramienta usa las ayudas del motor que reconoce la ROM (`tools/engines.ts`). Si ese motor aún no tiene las que necesita, dice «No disponible en este juego» y por qué, y no cuenta como fallo.

De Blanco y Negro se puede fabricar una partida desde un cartucho vacío (512 KiB a `0xFF`), en unos minutos y con el mismo plan para los dos. La deja en `partida.sav`, en la Ruta 1, con un Tepig y la hierba delante:

```bash
node -e "require('fs').writeFileSync('vacia.sav', Buffer.alloc(524288, 255))"   # fuera del repositorio
pnpm --filter @ss-link/tools headless -- <rom> <vacia.sav> <carpeta-salida> tools/headless/plan-blanco-negro.json
```

## Todo lo que pide un cambio, en una orden

`pnpm ready` corre a la vez formato, lint, tipos, tests y build y, si pasan, también a la vez, las pruebas con el juego que tocan por los archivos que cambia la rama, incluso sin commit. Reparte el procesador con los huecos de `duo-battle`, así que respeta lo que estén probando otras sesiones. Solo enseña lo que falla, un resumen y, al final, lo que tienes que mirar tú.

```bash
pnpm ready                                # todo
pnpm ready --plan                         # solo dice qué correría
pnpm ready --only IPGS:tope,CPUS:sala     # solo esas pruebas con el juego, sin las comprobaciones
```

- **Qué se prueba con cada archivo** está en `tools/ready/choose.ts`. El código que ninguna regla conoce pasa las pruebas generales. Si añades una parte nueva al motor, o un caso que la cubra, pon ahí su regla. Una prueba solo entra si pasa en `main`.
- **Las partidas son fijas**: `.pruebas/fijas/<código del juego>.sav`, en el clon principal, que no va al repositorio (`IPGS`, `CPUS`, `ADAS`, `IRBS` y, de 3DS, `EK2A` y `EKJA`, que son su archivo `main`). No uses la que estás jugando: cambia cada día, y con ella el resultado. Vale cualquiera pasada la introducción con la que pasen las pruebas.
- **Las ROMs** se buscan por el código de su cabecera en `.pruebas/roms`, en Descargas y en la carpeta que diga `SS_LINK_ROMS`.
- **La GBA** no usa partida fija: `gba` empieza una nueva y falla si no llega a Villa Raíz, `partida-gba` guarda en ella, cierra y la vuelve a abrir, `estados-gba` guarda y carga estados (también uno dañado) y `hora-gba` cambia la hora desde la app y mira la que lee el juego. Las tres últimas están en `tools/gba-save`. `equipo-gba` e `historia-gba` juegan hasta la Ruta 102 («Comprobar Pokémon Esmeralda»): la segunda comprueba la historia y la revancha, y la primera, lo demás. `pareja-gba`, `pareja-mas-gba`, `acompanante-gba`, `dificultad-gba`, `liga-gba` y `sala-liga-gba` son los combates en pareja («Comprobar los combates en pareja de Esmeralda»).
- Si a un juego le falta la ROM o la partida, lo dice como «SIN PROBAR» y sigue con lo demás.
- Si fallan los tipos, los tests o el build, no prueba los juegos: el código va a cambiar.

## La caché de las comprobaciones

`pnpm typecheck` y `pnpm test` se saltan los paquetes que ya pasaron con los mismos archivos (Turborepo, ADR 0004). Los resultados están en `.turbo/` del clon principal y los comparten sus worktrees; se puede borrar cuando quieras.

- **Correrlo todo de verdad**: `pnpm test --force`.
- **Un solo paquete, sin caché**: `pnpm --filter <paquete> test`, como siempre.
- **Un test nuevo lee algo de fuera de su paquete** (un documento, un núcleo, otro paquete que no está en sus dependencias): decláralo en `turbo.json`, en los `inputs` de esa tarea (`$TURBO_ROOT$/docs/**`) o, si es otro paquete, en su `dependsOn` (`@ss-link/desktop#transit`). Si falta, el test de `tools/harness/turbo.test.mjs` dice cuál. Los `inputs` no deben abarcar un `node_modules`: la caché no acertaría nunca.
- **Un test nuevo lee una variable de entorno**: decláralo en el `env` de esa tarea. Turborepo no pasa las que no conoce. Un test avisa si falta una `SSLINK_*`; de las demás no.
- **«Lo instalado no es lo que dice pnpm-lock.yaml»**: haz `pnpm install`. Sin eso se darían por buenas las dependencias viejas.
- **No edites archivos mientras corren las comprobaciones**: se puede dar por bueno algo que no se ha probado. Con `--force` se vuelve a probar, y la CI lo corre siempre entero.

## El mapa de la arquitectura

`pnpm architecture --open` lee el código, hace una página interactiva y la abre: los paquetes por capas y quién usa a quién, qué capacidades y puertos da y pide cada uno, y los formatos de red. Funciona sin internet y basta con `pnpm install`. Es interno: la página se queda en `tools/architecture/dist/`, que git no guarda, y no se publica.

- **La foto** (`tools/architecture/snapshot.txt`) sí va en git: una línea por cada relación. Si cambias la arquitectura, un test falla hasta que lances `pnpm architecture` y la metas en el commit. Así el PR enseña qué cambia.
- **Las notas** (`tools/architecture/notes.json`) son lo que el código no puede contar: lo medido y lo pendiente, con fecha y fuente. `pnpm ready` avisa si cambias un archivo que cita alguna.

Cómo se mantiene y qué hacer si falla está en [`tools/architecture/CLAUDE.md`](../tools/architecture/CLAUDE.md).

## Comprobar Pokémon Esmeralda

`tools/emerald` juega sola desde una partida nueva hasta la Ruta 102, sin ventana: elige a Torchic, gana al rival y consigue la Pokédex. Compara con la memoria del juego la posición que lee el motor, y comprueba que en el equipo esté Torchic, que la Pokédex lo dé por visto y capturado, y que los `usedAt` de los datos sean los de esa ROM. La posición la mira en todos los fotogramas: si alguna vez se leyera el bloque de la partida mientras el juego lo cambia de sitio, saldría un salto. Antes de jugar mira lo que el motor saca de la ROM: que estén todos los nombres, los sitios del camino, las listas por nivel y los iconos (en `iconos.png`, que lleva dibujos del juego: no la subas al repositorio). Al final pone otros equipos en la memoria y busca sus iconos, píxel a píxel, en el menú de equipo. Tarda alrededor de un minuto.

Tras jugar comprueba los combates (`battle.ts`), tres casos a la vez: un entrenador con cuatro Pokémon, uno que lucha en doble y dos que te ven a la vez, y después de cada uno, dos salvajes. En cada fotograma compara a los que `BATTLE` dice que están en el campo, y sus PS, con los datos con los que el juego calcula el combate, y al entrenador, con el texto que lo nombra. Contra el de cuatro, además, cambia de Pokémon con el menú de equipo, que mientras está abierto reordena el tuyo en la memoria. Para los dos primeros cambia a un entrenador por otro en una copia de la ROM, y para el tercero, a dos de sitio en la memoria.

Después, el texto instantáneo (`text.ts`), con un cartel y con un combate a la vez: desde el mismo instante, con la opción y sin ella, los textos tienen que acabar en la misma letra y esperar lo mismo, y con ella, sin fotogramas a medio escribir. Carga cada estado con la opción al revés de como se guardó.

Después, los salvajes (`wild.ts`), contra los que salen de verdad. Cada caso lleva una copia de la partida a otro sitio, como cuando el juego continúa en otro mapa, provoca unos cuantos encuentros y mira que la especie y el nivel de todos estén en lo que dice `WILD_ENCOUNTERS`: una ruta, una cueva, el agua, un brote, el errante, la Cueva Cambiante con otra tabla, la Pirámide y el Pike. En la Ruta 119 pesca en las seis casillas de Feebas de esa partida, donde tiene que picar, y en otra, donde no. Es más o menos otro minuto.

A la vez, los objetos (`items.ts`): en la Ruta 104 coge uno del suelo, uno oculto, un regalo y una baya, mira que `MAP_ITEMS` dé por cogidos esos y ninguno más, y que siga igual al guardar y reabrir la partida.

Y a la vez, las ayudas (`care.ts`): un equipo herido, envenenado, dormido y sin PP queda curado, y sigue así al guardar y reabrir; y el repelente, andando con él y sin él por la hierba, una cueva y el agua, con el primero del equipo a varios niveles y con un estado guardado con él puesto. Deja `curar-1-antes.png` y `curar-2-despues.png`.

También a la vez, la historia (`story.ts`) y, al final, la revancha (`rematch.ts`), que se pueden pedir con `story`, `story-scenes` y `rematch`, más abajo.

Con la carpeta ya hecha se puede correr solo una de las tres primeras cosas, y los salvajes y las ayudas también por casos:

```bash
cd tools && pnpm exec tsx emerald/wild.ts "ruta/a/la.rom.gba" salida [feebas-1 errante …]
cd tools && pnpm exec tsx emerald/items.ts "ruta/a/la.rom.gba" salida
cd tools && pnpm exec tsx emerald/care.ts "ruta/a/la.rom.gba" salida [curar | repelente | cueva | agua]
```

Para el juego entero:

```bash
pnpm --filter @ss-link/tools emerald -- "ruta/a/la.rom.gba" salida [equipo|historia|camino]   # sin decir la parte, todo; `camino` solo deja las partidas
```

Deja en la carpeta tres partidas de prueba para esa versión: `inicial.sav`, recién elegido el inicial; `hierba.sav`, en la hierba de la Ruta 102; y `entrenador.sav`, a la vista de un entrenador que aún no te ha visto. `items.ts` deja otra, `objetos.sav`, en la Ruta 104, con uno de cada clase cogido. Las capturas `ficha-*.png` son para comparar a ojo la naturaleza, la habilidad, los stats y los movimientos con lo que imprime. Para llegar a otro sitio, `player.ts` sabe andar hasta una casilla, cruzar puertas y rutas, hablar, combatir y guardar.

## Comprobar los combates en pareja de Esmeralda

`tools/duo-battle/gba.ts` abre dos juegos, cada uno en su proceso, con el motor de la app, y lleva los paquetes de uno a otro (ADR 0038). El primero es quien reta. Parte de la `entrenador.sav` que deja `emerald` en su carpeta; si no está, la hace antes, jugando desde cero. Pone los equipos en la memoria, provoca el combate en la Ruta 102 (con otro entrenador en una copia de la ROM, o llevando la partida a su sitio de la historia), y comprueba los rivales, el resultado, lo que cobra y gana cada uno, que `PARTY` dé siempre el equipo de cada uno, y que en la partida guardada solo cambie lo del combate. Cada caso tarda medio minuto, y se pueden correr varios a la vez en procesos distintos.

```bash
pnpm --filter @ss-link/tools duo-gba -- "rom de A.gba" "rom de B.gba" carpeta-de-A [carpeta-de-B] [--casos=ganar,perder,relevo,sin-nadie,uno,uno-prestado,doble,solo,se-va-a,se-va-b,aprende-lleno,aprende-hueco,tope,evoluciona,acompanante,acompanante-perder,acompanante-solo,acompanante-se-va-b,jefe-hard,lider-harder,niveles,solo-hard,solo-niveles,liga,liga-veterano,liga-perder,liga-solo,liga-corte,sala-liga,sala-liga-veterano,sala-liga-desde-aqui,sala-liga-fuera,sala-liga-fuera-perder,sala-liga-campeona,salvaje,salvaje-huir,salvaje-huir-b,salvaje-perder,salvaje-capturar,salvaje-capturar-b,salvaje-capturar-segundo,salvaje-capturar-lleno,salvaje-anular,salvaje-corte,salvaje-corte-a,sala-salvaje,sala-salvaje-lejos,sala-salvaje-repelente,individual,individual-exp,doble,doble-exp,huir,huir-a,corte1,corte1-exp,empate,sala-reto,sala-reto-exp,sala-reto-hablando] [--cada=600]
```

Con dos ROMs distintas, cada una lleva su carpeta. `--cada` hace una captura de los dos cada tantos fotogramas, y `LOG=1` cuenta lo que va pasando. Los `acompanante` son el combate junto a Máximo; los `liga` (ADR 0057) llevan a los dos ante Sixto, y los `sala-liga` son lo mismo con el panel de amigos de la app y una sala local. `sala-liga-campeona` vence a Plubio y sigue hasta los créditos, la vuelta al mapa y la partida guardada, abierta otra vez: varios minutos.

Los `salvaje` (ADR 0050) andan por la hierba de la Ruta 102 hasta el primer encuentro, y miran también las Balls, la Pokédex y las cajas de cada uno. De `individual` a `empate` y los `sala-reto` son los combates entre jugadores (ADR 0058): la apuesta tiene que cambiar de manos una sola vez, y el equipo, volver como estaba, salvo la experiencia en los `-exp`. En estos no hay que pulsar a ciegas: la herramienta mira qué le pregunta el juego a cada uno y por dónde va el cursor.

## Comprobar Pokémon X e Y

`tools/n3ds` arranca el juego de 3DS sin ventana hasta el mapa y mira el equipo, la posición, los nombres y el sitio en el idioma de la partida; los salvajes del mapa y los de todos, y que los de los cubos de basura sean los de la memoria del juego; los objetos del mapa; que haya icono para todas las especies y formas; que los de tu equipo sean, píxel a píxel, los que pinta el juego en la pantalla de guardar; que se pueda volver a un estado; que se escriban datos y código, que el juego ejecute ese código y que al volver atrás no quede nada; que un salto en la pieza del mapa se reponga cuando el juego la quita y la vuelve a poner; que el juego ejecute las funciones que se le piden y consiga memoria para lo nuestro, también tras cargar un estado con ello dentro y otro sin ello; y que tras guardar y arrancar otra vez se siga en el mismo sitio. También repara una copia apuntada en una calle de Luminalia (ADR 0077) y comprueba que sigue dentro del edificio y que se sale a la calle. Tarda alrededor de medio minuto. La partida tiene que estar en el mapa, sin nadie delante.

```bash
pnpm --filter @ss-link/tools n3ds -- "ruta/a/la.rom.3ds" copia-de-main salida
```

`names` y `sprites` son solo para DS: leen la ROM entera.

`tools/n3ds/aids.ts` comprueba las ayudas, también en X y en Y: hiere al equipo, lo cura el juego y sigue sano tras guardar y abrir la partida otra vez; con cada modo del repelente anda por la hierba y mira si sale alguien, también con el primero al nivel 1 y tras cargar un estado con él puesto; y mira cuánto tarda en estar escrito entero el aviso de guardar, sin el texto instantáneo y con él. La partida tiene que estar entre hierba. Las hordas, las flores y los que están al acecho no los pasa: hay que situar una copia en otra ruta.

```bash
pnpm --filter @ss-link/tools aids-xy -- "ruta/a/la.rom.3ds" copia-de-main salida
```

`tools/n3ds/exp.ts` comprueba el reparto de la experiencia y el tope de nivel (ADR 0044 y 0056), en X y en Y, y compara lo que gana cada uno con la cuenta hecha aparte, según la ROM. `reparto`: con y sin el Repartir Exp. del juego, con un huevo y un debilitado, contra una horda, al capturar y con un estado guardado de la otra manera. `tope`: una horda del nivel 30 deja a todos justo en el nivel del tope, el siguiente combate no da nada, y sigue igual tras guardar y abrir otra vez. El equipo y las hordas los prepara en la memoria. La partida tiene que estar entre hierba, sin medallas y con Poké Balls. Cada parte tarda un minuto como mucho.

```bash
pnpm --filter @ss-link/tools exp-xy -- "ruta/a/la.rom.3ds" copia-de-main salida [--casos=reparto|tope]
```

## Lo mismo en Rubí Omega y Zafiro Alfa

`duo-xy`, `story`, `story-scenes` y `rematch` valen también con sus ROMs, y `duo-xy`, con una de cada: reconocen el juego y usan sus entrenadores, sus jefes y los sitios de su menú. `pnpm ready` no lo prueba. Cambia dónde tiene que estar la partida:

- `duo-xy`: en la hierba de la Ruta 101, con el mapa libre. Están los casos contra entrenadores, los de salvajes, los de dificultad y los retos (`sala-reto…`); `escena` es de un mapa de X e Y. Los de la Liga, ante Sixto y ante Máximo, empiezan donde `story-scenes`. Sin `--casos` pasa solo los suyos.
- `story-scenes` y `rematch`: justo delante de una puerta, como la del Centro Pokémon de Pueblo Escaso, mirando hacia ella. A los jefes que no se dan en Pueblo Escaso, `story-scenes` los da dentro de una de sus casas.

## Comprobar los combates en pareja de X e Y

`tools/duo-battle/xy.ts` abre dos juegos, cada uno en su proceso, con el motor de la app, y lleva los paquetes de uno a otro (ADR 0038). El primero es quien reta. Prepara los equipos en la memoria, crea el combate con la función del juego y comprueba el resultado, lo que cobra y gana cada uno, dónde acaba y que se puede guardar, con la lista de lo que cambia en la partida. Las partidas tienen que estar en la hierba de la Ruta 2, con el mapa libre. Con una sola ROM, los dos lados llevan el mismo juego. Cada caso tarda medio minuto, y se pueden correr varios a la vez en procesos distintos.

```bash
pnpm --filter @ss-link/tools duo-xy -- "rom X.3ds" copia-de-main ["rom Y.3ds" otra-copia] salida [--casos=ganar,aprende-lleno,aprende-hueco,evoluciona,tope-pareja,perder,relevo,uno,unidos,uno-unidos,uno-prestado,solo,aereo,se-va-a,se-va-b,acompanante,mega,escena,jefe-hard,lider-harder,niveles,solo-hard,solo-niveles,liga,liga-veterano,liga-perder,liga-solo,liga-corte,sala-liga,sala-liga-veterano,sala-liga-espera,sala-liga-desde-aqui,sala-liga-fuera,sala-liga-fuera-perder,sala-liga-campeona,salvaje,salvaje-huir,salvaje-huir-b,salvaje-perder,salvaje-capturar,salvaje-capturar-b,salvaje-capturar-ultra,salvaje-capturar-lleno,salvaje-anular,salvaje-corte,sala-salvaje,sala-salvaje-lejos,sala-salvaje-repelente,individual,individual-exp,doble,doble-exp,huir,huir-a,corte1,corte1-exp,sala-reto,sala-reto-exp,sala-reto-hablando]
```

En los `aprende` y en `evoluciona`, el primero de cada jugador sube de nivel al ganar: los dos tienen que ganar lo mismo, y quien no tiene hueco responde a la app qué movimiento olvida.

Los casos `liga` (ADR 0057) llevan a los dos ante Malva, o ante Sixto, cada uno en su sala, y tardan uno o dos minutos. Los `sala-liga` (`xy-room.ts`) son lo mismo con el panel de amigos de la app y una sala local. `sala-liga-campeona` vence a Dianta, o a Máximo, y sigue hasta los créditos, la vuelta al mapa y la partida guardada, abierta otra vez: varios minutos.

Los `salvaje` (ADR 0050) andan por la hierba hasta el primer encuentro. En los `-capturar`, quien no captura no gasta Balls ni gana Pokédex, y las dos partidas se guardan y se abren otra vez; en `-capturar-lleno`, lo de B va a la caja. Las partidas necesitan alguna Poké Ball, la primera de la mochila.

Los de un jugador contra otro (ADR 0058, `xy-versus.ts`) apuestan 1000 y comprueban que el dinero cambia de manos una vez, que cada uno sigue donde estaba y que el equipo queda como antes, salvo la experiencia. En `huir` y `huir-a` se rinde uno en el propio combate; en los `corte1` se va B, y con `-exp` es quien iba ganando. Los `sala-reto` lo hacen con el panel de amigos y una sala local; en `-hablando`, A abre el menú pulsando la A ante B.

## Comprobar la partida guardada

`tools/story/saves.ts` guarda tres veces con el juego real, un paso más allá cada vez, y comprueba que el motor lee el último guardado y que las dos copias del cartucho valen (ADR 0043). Sirve para HG/SS, Platino, Diamante, Perla, Blanco y Negro. `story` da jefes y, además, saca la lista de lo que cambia en la partida guardada frente a la misma sin dar nada: falla si hay algo que esos jefes no dan. En Blanco y Negro, lo que enseña la bolsa se mira en las capturas `1-mochila`.

```bash
pnpm --filter @ss-link/tools saves -- "ruta/a/la.rom.nds" copia.sav [--capturas carpeta]
pnpm --filter @ss-link/tools story -- "ruta/a/la.rom.nds" copia.sav gym-chuck rocket-radio-tower [--capturas carpeta]
```

En X e Y lo hace todo `story`, y `saves` no vale. Lleva la partida al momento de cada jefe, los da todos (o los que se le digan), guarda, compara con la misma partida guardada sin dar nada, la abre de nuevo en otro proceso y comprueba que el motor los lee. Con `--capturas`, enseña los bolsillos de la bolsa. Solo cambia la partida que tiene en memoria, no el archivo. Tarda alrededor de un minuto. `story-scenes` lleva la copia al sitio de cada jefe (`tools/story/xy-scenes.ts`) dos veces, sin darlo y dado. A los líderes de X e Y, además, los da dentro de su gimnasio y les habla: ya no tienen que luchar. Con todos tarda varios minutos: pásale unos pocos y lanza varias a la vez. La partida tiene que ser de antes de vencer a Violeta, como las fijas.

```bash
pnpm --filter @ss-link/tools story -- "ruta/a/la.rom.3ds" copia-de-main [jefe…] [--capturas carpeta]
pnpm --filter @ss-link/tools story-scenes -- "ruta/a/la.rom.3ds" copia-de-main gym-clemont gym-olympia [--capturas carpeta]
```

En Esmeralda, lo mismo, con cualquier copia de una partida con Pokédex. `story` da los jefes, enseña lo que cambia en la partida guardada si son tres o menos, guarda dos veces y la reabre: unos veinte segundos. `story-scenes` va en varios procesos a la vez y tarda alrededor de un minuto con todos.

```bash
pnpm --filter @ss-link/tools story -- "ruta/a/la.rom.gba" copia.sav [jefe…] [--capturas carpeta]
pnpm --filter @ss-link/tools story-scenes -- "ruta/a/la.rom.gba" copia.sav [jefe…] [--capturas carpeta]
```

## Comprobar la memoria libre

El código de ss-link va en la memoria que el juego declara libre (ADR 0028). Antes de meter nada en otro juego de la 4.ª generación, `tools/free-memory` comprueba con el juego real que nadie más la usa: la llena de marcas y mira si siguen tras andar, abrir los menús, guardar, un combate y un cambio de mapa. También pide al juego una función que solo mira y comprueba lo que contesta. En Platino, Diamante y Perla el cambio de mapa es el de perder el combate, así que usa una partida con poco equipo.

```bash
pnpm --filter @ss-link/tools free-memory -- "ruta/a/la.rom.nds" copia.sav [--casos menus,guardar,combate] [--capturas carpeta]
```

Con una ROM de 3DS y su archivo `main` hace lo mismo con la memoria de la 3DS (ADR 0074): llena de marcas lo que sobra del programa y 4 MB pedidos a la consola, y mira si siguen tras abrir los menús, guardar, un combate salvaje, un estado y un cambio de mapa. También busca esas marcas en la partida guardada. La partida tiene que estar en la hierba, con un camino hacia arriba que lleve a otro mapa, como las fijas. Tarda medio minuto con el equipo libre.

## Comprobar los amigos en el mapa

Los amigos y sus Pokémon son personajes de verdad dentro del juego, y no deben acabar en la partida (ADR 0028 y 0049). `tools/overworld` lo comprueba con un juego real: crea un amigo, lo mueve, le pone su Pokémon (con variocolor, y uno normal al lado para compararlo en la captura `11-variocolor`), carga estados, guarda a 5× sin soltar la A con siete amigos y sus Pokémon, y reabre la partida guardada para ver que no hay nadie. En las capturas, una cruz donde la app dibujaría los emotes (`ON_SCREEN`, ADR 0048). La carpeta de capturas es opcional; ponla fuera del repositorio. Vale también para Platino, Diamante, Perla, Blanco y Negro, sin lo del Pokémon que sigue (en Blanco y Negro, al guardar los amigos no se van, y `--interaccion` no prueba a ponerse encima de un personaje); con `--casilla mapa,x,y` empieza en otro sitio.

```bash
pnpm --filter @ss-link/tools overworld -- "ruta/a/la.rom.nds" copia.sav "$TEMP/ss-link/capturas" --dialogo --interaccion
```

Con una ROM de X o Y y su archivo `main` pasa los suyos (`tools/overworld/xy.ts`): aparecer, andar, correr, Surf y diagonales, hablarle con la A, siete a la vez, menús, estados, la zona de al lado y vuelta, la tienda de Pueblo Acuarela con su tendero, un combate salvaje, y guardar y reabrir. Está hecho para las partidas fijas (`EKJA`, `EK2A`), que empiezan en la Ruta 2: con otra para nada más empezar. Tarda unos 40 segundos.

La ropa de los amigos en X e Y va aparte (`tools/overworld/outfits.ts`), con las mismas partidas fijas: siete a la vez y que la memoria vuelva, cambiarse, Surf, otra zona, una puerta, Luminalia, comprarse una gorra en la boutique de Novarte con ellos delante, combates, pantallas que tapan el mapa, estados guardados a media carga, y guardar y reabrir. En cada paso dice cuántos van vestidos y la memoria que queda. Cada caso tarda menos de un minuto; con `--casos` se pueden correr varios a la vez en procesos distintos.

```bash
pnpm --filter @ss-link/tools exec tsx overworld/outfits.ts "ruta/a/la.rom.3ds" copia-de-main salida [--casos=aparecen,cambian,nadan,hablan,zonas,luminalia,puerta,boutique,combate,pantalla,estados,estados-llenos,guardar]
```

Con una de Esmeralda y la `inicial.sav` que deja `emerald` pasa los suyos (`tools/overworld/gba.ts`), cinco casos a la vez: `ver` (andar, correr, bici, Surf, siete a la vez, estados y volver de una pantalla), `guardar` (y reabrir), `hablar` (la A ante un amigo, que el jugador quede quieto y se suelte, y ante un vecino con un amigo encima), `mapas` (el de al lado y una casa) y `agua` (Surf, buceo y un charco que refleja). Tarda unos 10 segundos. `emerald` lo pasa también al final.

## Comprobar los combates en pareja

`tools/duo-battle` abre dos juegos sin ventana, con el motor y el panel de amigos de la app, y lleva a uno hasta un entrenador de la Torre Bellsprout para pelearlo en pareja (ADR 0038). Comprueba ganar, perder, a solas, subir de nivel y evolucionar, que se vaya cualquiera de los dos y, con el servidor de salas local, cortes de conexión. Cada partida tiene que seguir siendo la suya. Nunca escribe en los `.sav`, pero dales **copias**. En Blanco y Negro valen todos menos `sala-salvaje-radar`.

```bash
pnpm --filter @ss-link/tools duo-battle -- "rom A.nds" copiaA.sav ["rom B.nds" copiaB.sav] [--casos ganar,sala] [--retraso 24] [--capturas carpeta]
pnpm --filter @ss-link/tools duo-battle -- "otra rom.nds" copia.sav --huellas   # ¿encuentra todas las funciones en esta versión?
```

Si el entorno aislado de Windows devuelve `spawn EPERM` con `tsx` o `fork`, ejecuta desde la raíz la misma prueba sin `tsx` (Node quita los tipos en el mismo proceso) y mensajes en archivos temporales. Sigue habiendo un proceso por consola. Usa una carpeta temporal propia para las copias y las capturas. Esta opción mantiene los permisos del entorno y las restricciones de red.

```powershell
node -r ./tools/duo-battle/isolated.js tools/duo-battle/cli.ts "rom A.nds" copiaA.sav "rom B.nds" copiaB.sav --casos ganar
```

**Varios casos, en una sola orden.** `--casos ganar,perder,sala` los corre a la vez, los largos primero, y no hace falta lanzarlos por separado. Cuántos van a la vez depende del procesador (uno por cada tres hilos) y el límite es de todo el PC: si otra sesión está probando, dice «Esperando hueco» y espera. Cada caso se escribe entero al acabar, y el final es un resumen con la orden para repetir solo los que han fallado. Con `--capturas`, cada caso deja las suyas en su carpeta. Con `isolated.js` van seguidos.

**Cuánto se prueba.** Los casos que toque el cambio, todos en un idioma. En los demás idiomas del mismo juego, dos: uno directo y otro por la sala (por ejemplo, `liga` y `sala-liga`). Si cambian las direcciones o las huellas de una versión, todos también en ella. Mientras arreglas algo, solo el caso afectado; la tanda entera, una vez, al final. Cada caso tarda de 1 a 4 minutos, y `sala-liga-campeon`, unos 8. Un combate que deja de avanzar se corta solo, casi siempre en menos de un minuto: dice qué ve cada uno y no prueba lo que quedaba del caso, que dependía de acabarlo. Mira eso antes de repetirlo; si no basta, repite solo ese caso con `--capturas`, que deja una `-parado`.

**Los retos entre jugadores** (ADR 0058 y 0059) van aparte, con dos ROMs y dos copias. Comprueba el resultado, que la apuesta cambie de manos una sola vez, que el equipo vuelva como estaba (o con su experiencia, con `--exp`) y que todo siga al guardar y volver a abrir. Los modos están en la cabecera del archivo. En Blanco y Negro, ponlos uno contra otro, y en los dos órdenes: quien va primero es quien decide.

```bash
pnpm --filter @ss-link/tools exec tsx duo-battle/reto.ts <carpeta temporal> individual "rom A.nds" "rom B.nds" copiaA.sav copiaB.sav --exp
```

## Comprobar la revancha

`tools/rematch` habla con un entrenador ya vencido, espera la pregunta y la contesta, con el motor de la app (ADR 0071): ganar dos veces, perder, decir que no, cerrar la app a media pregunta, cargar un estado, dos hermanos y el combate que se ofrece a la pareja. Mira también que la partida no cambie más que con un combate corriente. Con `--lideres`, combate con cada líder en su gimnasio; todos seguidos tardan varios minutos, así que mejor de tres en tres, a la vez.

```bash
pnpm --filter @ss-link/tools rematch -- "ruta/a/la.rom.nds" copia.sav [--casos ganar,no] [--capturas carpeta]
pnpm --filter @ss-link/tools rematch -- "ruta/a/la.rom.nds" copia.sav --lideres todos   # o sus números de entrenador: 20,21,30 (en Blanco y Negro, 21,22,23; en X e Y, 6,76,22)
```

En Esmeralda los casos son `ganar`, `perder`, `no`, `sin-app`, `estado`, `hermanas`, `hermanas-perder`, `hermanas-no`, `lider-perder`, `lider-no` (contra la primera líder) y `pokenav` (que la revancha del propio juego va antes). Guarda en el juego tras cada combate, compara esa partida con la misma guardada sin combatir y la vuelve a abrir. Todos los casos y los ocho líderes van en varios procesos a la vez, y tardan menos de un minuto.

En X e Y (`tools/rematch/xy.ts`) la copia es del archivo `main` y tiene que estar en la Ruta 2, como las fijas. Trae al entrenador delante del jugador, y hay dos casos más: `primera`, que hasta vencerlo no pregunta, y `guardar`, que guarda antes y después, compara las dos partidas y abre la segunda en otro proceso.

En Rubí Omega y Zafiro Alfa hay otro más, `pokenav`: con una revancha del PokéNav pendiente, va la del juego, sin preguntar. Los líderes son 561, 563, 567, 569, 570, 571, 552 y 572. Si dice «No ha llegado al mapa», es el arranque en negro (#613): repítelo.

## Comprobar los intercambios

`tools/trade` para el mapa, cambia un Pokémon por uno que llega «de otro jugador», ve la escena y abre otra vez la partida guardada, con el motor de la app (ADR 0082). Casos: `evoluciona`, `piedra`, `objeto`, `huevo`, `seguidos`, `cierre` (la app se cierra a media escena), `cancelar` y, en Blanco y Negro, `mutuo` (Shelmet por Karrablast). Van de tres en tres y tardan alrededor de un minuto. Si la partida solo tiene un Pokémon, le pone otro en memoria: el último que puede luchar no se cambia.

```bash
pnpm --filter @ss-link/tools trade -- "ruta/a/la.rom.nds" copia.sav [--casos evoluciona,cierre] [--capturas carpeta]
```

En X e Y es `tools/trade/xy.ts`, con los mismos casos, `mutuo` incluido. La copia es del archivo `main`, y tiene que estar en el mapa, a pie y fuera de las calles de Luminalia:

```bash
pnpm --filter @ss-link/tools trade-xy -- "ruta/a/la.rom.3ds" copia-de-main salida [--casos=evoluciona,cierre]
```

El acuerdo entre los dos jugadores no pasa por aquí: lo prueban los tests del panel de amigos y `app open --two`.

## Comprobar los iconos de los Pokémon

Los iconos de los equipos salen de la ROM de cada jugador (ADR 0035). `tools/sprites` los saca todos en hojas PNG, para mirarlos, y compara unos cuantos (dieciocho en la 4.ª generación, veinticuatro en Blanco y Negro), píxel a píxel, con el menú de equipo del juego, con formas y huevos. Cuáles y cómo se abre el menú lo dice cada motor (`iconTest`, en su `testing`). Las hojas llevan dibujos del juego: no las subas al repositorio.

```bash
pnpm --filter @ss-link/tools sprites -- "ruta/a/la.rom.nds" copia.sav salida [--sin-pokedex]   # si la partida aún no tiene la Pokédex
```

## Comprobar los nombres del juego

Los nombres de movimientos, habilidades y objetos salen de los textos de la ROM de cada jugador (ADR 0042). `tools/names` los lee y cuenta cuántos difieren de las listas de la app, con los diez primeros, y cuántos mapas (540 en HG/SS, 593 en Platino, 559 en Diamante y Perla, 427 en Blanco y Negro) tienen sitio (#135), con el de unos cuantos:

```bash
pnpm --filter @ss-link/tools names -- "ruta/a/la.rom.nds"
```

## Comprobar el sonido acelerado

El sonido se queda a 1× aunque el juego vaya acelerado (ADR 0021). Para comprobarlo con un juego real, `tools/sound` graba la misma música con el juego sin tocar y acelerado, y mide cuánto se parecen. Las grabaciones quedan en la carpeta de salida, para escucharlas. El plan de pulsaciones lleva el juego hasta donde suene música:

```bash
pnpm --filter @ss-link/tools sound -- "ruta/a/la.rom.nds" copia.sav salida plan.json 0.5,2,4
```

Vale para la DS, la GBA y la 3DS. Con `-` en lugar de la partida, el juego empieza sin ella; también admite un estado del emulador (`.state`), para grabar un combate. Con `--minimo=0.75` falla si alguna velocidad se parece menos que eso: así lo usa `pnpm ready` con la música del título de Esmeralda (`tools/sound/plan-titulo-esmeralda.json`) y de X e Y (`plan-titulo-xy.json`). En la GBA no se llega a 1,00 ni a 1× (ADR 0021).

## Comprobar los estados de guardado

Los estados de guardado no deben tocar la partida guardada (ADR 0025). Para comprobarlo con un juego real, `tools/states` usa el motor de la app con el núcleo y el disco de verdad, en una carpeta temporal con otra copia de tu `.sav`. Guarda un estado, deja pasar unos segundos y lo carga. Comprueba que la memoria vuelve exactamente al momento guardado, que la memoria de guardado vuelve a la del estado y que el `.sav` no cambia al cargar, al deshacer ni al cerrar. El plan de pulsaciones, opcional, lleva el juego a donde quieras probar:

```bash
pnpm --filter @ss-link/tools states -- "ruta/a/la.rom.nds" copia.sav [plan.json]
```
