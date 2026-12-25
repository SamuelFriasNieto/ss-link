# ss-link

**Dos partidas. Un mismo mundo.** ss-link une por internet tu Pokémon de DS con los de tus amigos. Cada uno juega su partida, os veis por el mapa y lucháis juntos.

[![Dos ventanas de ss-link, la de Leo y la de Ana, con el mismo instante en las dos partidas](https://ss-link-app.vercel.app/media/share.jpg)](https://ss-link-app.vercel.app/)

**[Mírala en acción](https://ss-link-app.vercel.app/)** · **[Descárgala para Windows](https://github.com/SamuelFriasNieto/ss-link/releases/latest/download/ss-link-Setup.exe)** · **[Cómo se juega](docs/jugar.md)**

- **Os veis por el mapa.** Entráis en la misma sala con un código, hasta ocho, y tus amigos andan por tu juego.
- **Lucháis juntos.** Si a tu pareja la reta un entrenador, te unes y lleváis el combate entre los dos. También podéis retaros.
- **La historia es de los dos.** Las medallas que gana tu pareja llegan a tu partida.
- **La guía va incluida.** Qué salvajes y objetos hay donde estás, qué va a aprender cada Pokémon y contra quién luchas.
- **Y lo de un buen emulador:** velocidad de 0,5× a 5×, estados de guardado, mando, panorámica y siete temas.

Funciona con Pokémon HeartGold, SoulSilver, Platino, Diamante y Perla, y empieza a funcionar con Blanco y Negro. Necesitas tu propia ROM: aquí no hay ninguna, ni te diremos dónde conseguirla. Es un proyecto de fans, sin relación con Nintendo, Game Freak ni The Pokémon Company.

## Instalar

Para Windows 10 u 11 de 64 bits. No hace falta nada más que tu propia ROM.

1. Baja `ss-link-Setup.exe` de la [última versión](https://github.com/SamuelFriasNieto/ss-link/releases/latest) y ábrelo.
2. Windows avisa de que no conoce al editor, porque la app no lleva firma digital: pulsa **Más información → Ejecutar de todas formas**.
3. La app se instala y se abre sola. Queda en el escritorio y en el menú Inicio.

Si Windows la bloquea sin dar esa opción, tienes activado el *Control inteligente de aplicaciones* (Seguridad de Windows → Control de aplicaciones y navegador), que no deja pasar apps sin firma. Antes de desactivarlo, mira lo que dice Windows en esa pantalla: en algunas versiones no se puede volver a activar sin reinstalar el sistema.

**Versiones nuevas:** se descargan solas. Cuando hay una lista, la app lo dice y la usa la próxima vez que la abras, o al momento con **Reiniciar ahora**. Guarda antes dentro del juego: lo que no esté guardado ahí se pierde, como al apagar la consola.

**Desinstalar** (Configuración → Aplicaciones) quita la app, pero deja tus partidas en `%APPDATA%\ss-link\`. A veces quedan archivos de la app en `%LOCALAPPDATA%\sslink\`; puedes borrar esa carpeta, que no tiene partidas.

## Colaborar

Cualquier ayuda vale: probar tu versión del juego, traducir o programar. Cómo empezar está en [`CONTRIBUTING.md`](CONTRIBUTING.md), y hay [tareas pequeñas para estrenarse](https://github.com/SamuelFriasNieto/ss-link/issues?q=is%3Aopen+label%3A%22good+first+issue%22).

## Requisitos para desarrollar

- Windows 11 x64, Node 24, pnpm 10.
- Para abrir un juego, tu propia ROM (p. ej. Pokémon SoulSilver España, código `IPGS`). **Las ROMs no se incluyen ni se suben al repositorio.**

## Puesta en marcha

```bash
npm i -g pnpm      # una vez, si no tienes pnpm
pnpm install       # también instala los ganchos pre-commit y pre-push de git
pnpm fetch-core    # descarga el núcleo melonDS DS a cores/ (versión fija, ADR 0016). Compilar el propio: tools/core/melonds/LEEME.md
pnpm lint && pnpm typecheck && pnpm test && pnpm build
```

Para abrir la app: `pnpm --filter @ss-link/desktop start`. Para probarla sin hacer clic, o con dos jugadores en el mismo PC, mira [`docs/probar-la-app.md`](docs/probar-la-app.md).

## Estructura

Es una app de Electron con arquitectura hexagonal y plugins: se pueden añadir juegos, consolas y funciones sin tocar el núcleo. El emulador es melonDS DS, un núcleo libretro.

```
packages/
  core/                      núcleo: puertos, capacidades, eventos, sesión (no sabe nada de juegos)
  systems/nds/               Nintendo DS: mapa de memoria, cabecera de ROM y sus archivos
  families/pokemon/          lo común a los Pokémon: capacidades, códecs Gen 4, formato de red
  engines/pokemon-gen4/      HeartGold/SoulSilver, Platino y Diamante/Perla: código + versions/*.json (datos de cada versión)
  engines/pokemon-gen5/      Blanco/Negro, de momento solo el equipo, la posición y la Pokédex
  features/status-panel/     «Tu equipo», con los iconos de tu ROM (logic en el motor + ui React)
  features/friend-panel/     panel de amigos: equipo de los demás jugadores de la sala, y la pareja
  features/friends-on-map/   los demás jugadores de la sala, andando por tu juego
  features/exp-share/        experiencia para los Pokémon que no combaten
  features/instant-text/     los mensajes del juego, enteros y sin esperar letra a letra
  adapters/                  libretro-desktop, storage-fs, ui-bridge-electron, network-websocket (salas)
apps/desktop/                la app Electron (raíz de composición: src/plugins.ts)
apps/rooms-server/           servidor de salas: Cloudflare (Workers + Durable Objects) y Node local
apps/site/                   la web pública: una página estática, sin framework
tools/                       reglas de capas, puerta del harness, núcleo fijado, versión que toca publicar, ADRs, dos copias de la app para probar en compañía, investigación de memoria
docs/adr/                    decisiones de arquitectura
```

Las reglas de qué capa puede usar qué, y cómo se trabaja en el proyecto (con o sin agentes), están en [`CLAUDE.md`](CLAUDE.md). Las decisiones, en [`docs/adr/`](docs/adr). Cómo se publica una versión, en [`docs/publicar.md`](docs/publicar.md).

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

`tools/story/saves.ts` guarda tres veces con el juego real, un paso más allá cada vez, y comprueba que el motor lee el último guardado y que las dos mitades del cartucho valen (ADR 0043). Sirve para HG/SS, Platino, Diamante y Perla. `story` da jefes y, además, saca la lista de lo que cambia en la partida guardada frente a la misma sin dar nada: falla si hay algo que esos jefes no dan.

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

Los amigos y sus Pokémon son personajes de verdad dentro del juego, y no deben acabar en la partida (ADR 0028 y 0049). `tools/overworld` lo comprueba con un juego real: crea un amigo, lo mueve, le pone su Pokémon (con variocolor, y uno normal al lado para compararlo en la captura `11-variocolor`), carga estados, guarda a 5× sin soltar la A con siete amigos y sus Pokémon, y reabre la partida guardada para ver que no hay nadie. En las capturas, una cruz donde la app dibujaría los emotes (`ON_SCREEN`, ADR 0048). La carpeta de capturas es opcional; ponla fuera del repositorio. Vale también para Platino, Diamante y Perla, sin lo del Pokémon que sigue; con `--casilla mapa,x,y` empieza en otro sitio.

```bash
pnpm --filter @ss-link/tools overworld -- "ruta/a/la.rom.nds" copia.sav "$TEMP/ss-link/capturas" --dialogo --interaccion
```

## Comprobar los combates en pareja

`tools/duo-battle` abre dos juegos sin ventana, con el motor y el panel de amigos de la app, y lleva a uno hasta un entrenador de la Torre Bellsprout para pelearlo en pareja (ADR 0038). Comprueba ganar, perder, a solas, subir de nivel y evolucionar, que se vaya cualquiera de los dos y, con el servidor de salas local, cortes de conexión. Cada partida tiene que seguir siendo la suya. Nunca escribe en los `.sav`, pero dales **copias**.

```bash
pnpm --filter @ss-link/tools duo-battle -- "rom A.nds" copiaA.sav ["rom B.nds" copiaB.sav] [--casos ganar,sala] [--retraso 24] [--capturas carpeta]
pnpm --filter @ss-link/tools duo-battle -- "otra rom.nds" copia.sav --huellas   # ¿encuentra todas las funciones en esta versión?
```

Si el entorno aislado de Windows devuelve `spawn EPERM` con `tsx` o `fork`, ejecuta desde la raíz la misma prueba con el compilador de TypeScript en memoria y mensajes en archivos temporales. Sigue habiendo un proceso por consola. Usa una carpeta temporal propia para las copias y las capturas. Esta opción mantiene los permisos del entorno y las restricciones de red.

```powershell
node -r ./tools/duo-battle/isolated.js tools/duo-battle/cli.ts "rom A.nds" copiaA.sav "rom B.nds" copiaB.sav --casos ganar
```

**Cuánto se prueba.** Los casos que toque el cambio, todos en un idioma. En los demás idiomas del mismo juego, dos: uno directo y otro por la sala (por ejemplo, `liga` y `sala-liga`). Si cambian las direcciones o las huellas de una versión, todos también en ella. Cada caso tarda de 1 a 4 minutos, y `sala-liga-campeon`, unos 8: lanza varios a la vez, los largos primero. Un combate que deja de avanzar se corta solo, con una captura `-parado`.

## Comprobar los iconos de los Pokémon

Los iconos de los equipos salen de la ROM de cada jugador (ADR 0035). `tools/sprites` los saca todos en hojas PNG, para mirarlos, y compara dieciocho, píxel a píxel, con el menú de equipo del juego, con formas y huevos. Las hojas llevan dibujos del juego: no las subas al repositorio.

```bash
pnpm --filter @ss-link/tools sprites -- "ruta/a/la.rom.nds" copia.sav salida [--sin-pokedex]   # si la partida aún no tiene la Pokédex
```

## Comprobar los nombres del juego

Los nombres de movimientos, habilidades y objetos salen de los textos de la ROM de cada jugador (ADR 0042). `tools/names` los lee y cuenta cuántos difieren de las listas de la app, con los diez primeros, y cuántos mapas (540 en HG/SS, 593 en Platino, 559 en Diamante y Perla) tienen sitio (#135), con el de unos cuantos:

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

## Licencia

GPLv3 (el núcleo melonDS DS también lo es).
