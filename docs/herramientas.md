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

Si quedan muchos candidatos, añade más pasos al plan o di el valor que esperas.

**2. Hacerla estable.** Una dirección encontrada así suele dejar de valer al recargar el juego. Repite el plan en 2-3 sesiones con tiempos distintos (cambia los `wait`) y busca el dato en cada una. Después pasa los volcados a `tools/chains.py`, que lista los punteros que llegan al dato en **todas** las sesiones:

```bash
python tools/chains.py salida runA-a:0x0227D51C runB-a:0x0227D46C
```

### Quién está en el campo en un combate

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

- **Condiciones**: `map` (el personaje está en el mapa y responde: sin diálogos, menús ni puertas), `map:33` (en ese mapa), `other-map` (en uno distinto del de ahora), `at:33,120,45` (mapa y casilla), `battle` y `battle-end`.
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

## Comprobar la partida guardada

`tools/story/saves.ts` guarda tres veces con el juego real, un paso más allá cada vez, y comprueba que el motor lee el último guardado y que las dos copias del cartucho valen (ADR 0043). Sirve para HG/SS, Platino, Diamante, Perla, Blanco y Negro. `story` da jefes y, además, saca la lista de lo que cambia en la partida guardada frente a la misma sin dar nada: falla si hay algo que esos jefes no dan. En Blanco y Negro, lo que enseña la bolsa se mira en las capturas `1-mochila`.

```bash
pnpm --filter @ss-link/tools saves -- "ruta/a/la.rom.nds" copia.sav [--capturas carpeta]
pnpm --filter @ss-link/tools story -- "ruta/a/la.rom.nds" copia.sav gym-chuck rocket-radio-tower [--capturas carpeta]
```

## Comprobar la memoria libre

El código de ss-link va en la memoria que el juego declara libre (ADR 0028). Antes de meter nada en otro juego de la 4.ª generación, `tools/free-memory` comprueba con el juego real que nadie más la usa: la llena de marcas y mira si siguen tras andar, abrir los menús, guardar, un combate y un cambio de mapa. También pide al juego una función que solo mira y comprueba lo que contesta. En Platino, Diamante y Perla el cambio de mapa es el de perder el combate, así que usa una partida con poco equipo.

```bash
pnpm --filter @ss-link/tools free-memory -- "ruta/a/la.rom.nds" copia.sav [--casos menus,guardar,combate] [--capturas carpeta]
```

## Comprobar los amigos en el mapa

Los amigos y sus Pokémon son personajes de verdad dentro del juego, y no deben acabar en la partida (ADR 0028 y 0049). `tools/overworld` lo comprueba con un juego real: crea un amigo, lo mueve, le pone su Pokémon (con variocolor, y uno normal al lado para compararlo en la captura `11-variocolor`), carga estados, guarda a 5× sin soltar la A con siete amigos y sus Pokémon, y reabre la partida guardada para ver que no hay nadie. En las capturas, una cruz donde la app dibujaría los emotes (`ON_SCREEN`, ADR 0048). La carpeta de capturas es opcional; ponla fuera del repositorio. Vale también para Platino, Diamante, Perla, Blanco y Negro, sin lo del Pokémon que sigue (en Blanco y Negro, al guardar los amigos no se van, y `--interaccion` no prueba a ponerse encima de un personaje); con `--casilla mapa,x,y` empieza en otro sitio.

```bash
pnpm --filter @ss-link/tools overworld -- "ruta/a/la.rom.nds" copia.sav "$TEMP/ss-link/capturas" --dialogo --interaccion
```

## Comprobar los combates en pareja

`tools/duo-battle` abre dos juegos sin ventana, con el motor y el panel de amigos de la app, y lleva a uno hasta un entrenador de la Torre Bellsprout para pelearlo en pareja (ADR 0038). Comprueba ganar, perder, a solas, subir de nivel y evolucionar, que se vaya cualquiera de los dos y, con el servidor de salas local, cortes de conexión. Cada partida tiene que seguir siendo la suya. Nunca escribe en los `.sav`, pero dales **copias**. En Blanco y Negro valen todos menos `sala-salvaje-radar`.

```bash
pnpm --filter @ss-link/tools duo-battle -- "rom A.nds" copiaA.sav ["rom B.nds" copiaB.sav] [--casos ganar,sala] [--retraso 24] [--capturas carpeta]
pnpm --filter @ss-link/tools duo-battle -- "otra rom.nds" copia.sav --huellas   # ¿encuentra todas las funciones en esta versión?
```

Si el entorno aislado de Windows devuelve `spawn EPERM` con `tsx` o `fork`, ejecuta desde la raíz la misma prueba con el compilador de TypeScript en memoria y mensajes en archivos temporales. Sigue habiendo un proceso por consola. Usa una carpeta temporal propia para las copias y las capturas. Esta opción mantiene los permisos del entorno y las restricciones de red.

```powershell
node -r ./tools/duo-battle/isolated.js tools/duo-battle/cli.ts "rom A.nds" copiaA.sav "rom B.nds" copiaB.sav --casos ganar
```

**Varios casos, en una sola orden.** `--casos ganar,perder,sala` los corre a la vez, los largos primero, y no hace falta lanzarlos por separado. Cuántos van a la vez depende del procesador (uno por cada tres hilos) y el límite es de todo el PC: si otra sesión está probando, dice «Esperando hueco» y espera. Cada caso se escribe entero al acabar, y el final es un resumen con la orden para repetir solo los que han fallado. Con `--capturas`, cada caso deja las suyas en su carpeta. Con `isolated.js` van seguidos.

**Cuánto se prueba.** Los casos que toque el cambio, todos en un idioma. En los demás idiomas del mismo juego, dos: uno directo y otro por la sala (por ejemplo, `liga` y `sala-liga`). Si cambian las direcciones o las huellas de una versión, todos también en ella. Mientras arreglas algo, solo el caso afectado; la tanda entera, una vez, al final. Cada caso tarda de 1 a 4 minutos, y `sala-liga-campeon`, unos 8. Un combate que deja de avanzar se corta solo, con una captura `-parado`.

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

## Comprobar los estados de guardado

Los estados de guardado no deben tocar la partida guardada (ADR 0025). Para comprobarlo con un juego real, `tools/states` usa el motor de la app con el núcleo y el disco de verdad, en una carpeta temporal con otra copia de tu `.sav`. Guarda un estado, deja pasar unos segundos y lo carga. Comprueba que la memoria vuelve exactamente al momento guardado, que la memoria de guardado vuelve a la del estado y que el `.sav` no cambia al cargar, al deshacer ni al cerrar. El plan de pulsaciones, opcional, lleva el juego a donde quieras probar:

```bash
pnpm --filter @ss-link/tools states -- "ruta/a/la.rom.nds" copia.sav [plan.json]
```
