# ss-link

App de escritorio propia para jugar a juegos de consola con amigos por internet, al estilo de LinkCable. Hoy: Pokémon SoulSilver en DS con el núcleo libretro melonDS DS. Arquitectura hexagonal con plugins, pensada para añadir juegos, consolas y funcionalidades sin tocar el núcleo.

- **Hecho:** el juego corre en la app, con el motor en un proceso aparte y la interfaz aislada; unos iconos y su panel de opciones cambian la velocidad, el sonido, la hora del juego y la colocación de las pantallas, y ocultan la columna de la derecha; lo primero de la columna dice qué salvajes y qué objetos hay donde estás, o contra quién luchas; un panel muestra en directo tu equipo, con los iconos del propio juego; un aviso dice si algo del juego no va a funcionar y por qué; con las salas ves dónde están tus amigos y su equipo, y los ves andar por tu mapa; un instalador para Windows que se actualiza solo.

## Instalar

Para Windows 10 u 11 de 64 bits. No hace falta nada más que tu propia ROM.

1. Baja `ss-link-Setup.exe` de la [última versión](https://github.com/SamuelFriasNieto/ss-link/releases/latest) y ábrelo.
2. Windows avisa de que no conoce al editor, porque la app no lleva firma digital: pulsa **Más información → Ejecutar de todas formas**.
3. La app se instala y se abre sola. Queda en el escritorio y en el menú Inicio.

Si Windows la bloquea sin dar esa opción, tienes activado el *Control inteligente de aplicaciones* (Seguridad de Windows → Control de aplicaciones y navegador), que no deja pasar apps sin firma. Antes de desactivarlo, mira lo que dice Windows en esa pantalla: en algunas versiones no se puede volver a activar sin reinstalar el sistema.

**Versiones nuevas:** se descargan solas. Cuando hay una lista, la app lo dice y la usa la próxima vez que la abras, o al momento con **Reiniciar ahora**. Guarda antes dentro del juego: lo que no esté guardado ahí se pierde, como al apagar la consola.

**Desinstalar** (Configuración → Aplicaciones) quita la app, pero deja tus partidas en `%APPDATA%\ss-link\`. A veces quedan archivos de la app en `%LOCALAPPDATA%\sslink\`; puedes borrar esa carpeta, que no tiene partidas.

## Requisitos para desarrollar

- Windows 11 x64, Node 24, pnpm 10.
- Tu propia ROM (p. ej. Pokémon SoulSilver España, código `IPGS`). **Las ROMs no se incluyen ni se suben al repositorio.**

## Puesta en marcha

```bash
npm i -g pnpm      # una vez, si no tienes pnpm
pnpm install       # también instala los ganchos pre-commit y pre-push de git
pnpm fetch-core    # descarga el núcleo melonDS DS a cores/ (versión fija, ADR 0016). Compilar el propio: tools/core/melonds/LEEME.md
pnpm lint && pnpm typecheck && pnpm test && pnpm build
```

## Estructura

```
packages/
  core/                      núcleo: puertos, capacidades, eventos, sesión (no sabe nada de juegos)
  systems/nds/               Nintendo DS: mapa de memoria, cabecera de ROM y sus archivos
  families/pokemon/          lo común a los Pokémon: capacidades, códecs Gen 4, formato de red
  engines/pokemon-gen4/      HeartGold/SoulSilver, Platino y Diamante/Perla: código + versions/*.json (datos de cada versión)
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

Las reglas de qué capa puede usar qué, y cómo se trabaja en el proyecto (con o sin agentes), están en [`CLAUDE.md`](CLAUDE.md). Las decisiones, en [`docs/adr/`](docs/adr).

## Colaborar

1. Una rama por cambio.
2. Desarrolla con TDD siguiendo `CLAUDE.md`.
3. Al hacer commit, el `pre-commit` de git comprueba lint (con las reglas de capas), tipos, tests y build de lo afectado. Al publicar la rama (`git push`), si lo hace Claude Code y el cambio no es minúsculo, el `pre-push` exige una revisión del agente `revisor-ligero` o, si toca contratos o el harness, del `revisor` (ADR 0034).
4. Abre el PR con la plantilla. La integración continua (GitHub Actions, Windows) repite las comprobaciones y es la que decide.

## Jugar

```bash
pnpm --filter @ss-link/desktop start
```

(O abre la app instalada; las dos comparten partidas, así que no pueden estar abiertas a la vez.)

Pulsa **Abrir archivo .nds** y elige tu ROM. La próxima vez, la portada enseña dónde guardaste y tu equipo: **Seguir jugando** continúa desde ahí, **Cambiar de ROM** elige otro archivo del mismo juego, y las carátulas de abajo son los demás juegos. Arriba a la derecha se crea una sala o se entra con un código. La app solo carga ROMs elegidas así (o con `--rom`): la ventana no puede pedir abrir otra ruta.

Los controles de fábrica. Se cambian en **Ajustes → Controles** (teclado y mando):

| Botón DS | Teclado | Mando (Xbox / PlayStation) |
|---|---|---|
| Cruceta | Flechas | Cruceta o stick izquierdo |
| A | X | Derecha (B / ○) |
| B | Z | Abajo (A / ✕) |
| X | S | Arriba (Y / △) |
| Y | A | Izquierda (X / □) |
| L / R | Q / W | LB / RB |
| Start | Enter | Start |
| Select | Shift derecho | Back |
| Pantalla táctil | Ratón sobre la pantalla de abajo | — |
| Emotes (!, ?, ♥, sonrisa, ✖, ✔, …, Zzz) | 1 a 8 | Stick derecho: arriba es !, y siguen en el sentido de las agujas del reloj |

Vale cualquier mando que reconozca Windows. Si no aparece, pulsa un botón con la ventana de la app delante.

### Los iconos y las opciones

Encima de la columna hay cinco iconos: volver a los juegos, estados, sonido, pantalla completa y **Opciones**, que lleva lo demás. Si la velocidad no es 1× o has dejado fija la hora, se lee junto al icono de Opciones.

| Control | Qué hace | Atajo |
|---|---|---|
| Estados | Guarda el juego tal como está en uno de 4 huecos, y vuelve a él cuando quieras. **Deshacer carga** vuelve a donde estabas antes de la última carga | `F1`–`F4` cargan el hueco 1–4; con `Shift` izquierdo, guardan en él |
| Velocidad | De 0,5× a 5×. Se mantiene mientras tu PC llegue; si no, baja poco a poco a la mayor que aguanta, lo dice junto al icono de Opciones y vuelve a subir en cuanto puede | `,` baja y `.` sube; en el mando, LT y RT |
| Sonido | Silencia con el altavoz. En Opciones, el volumen y **Música y efectos a 1×**: suenan a su velocidad normal aunque el juego vaya acelerado | |
| Hora | Deja el juego de **mañana** (8:00), de **día** (13:00), de **tarde** (18:00) o de **noche** (22:00), o sigue la hora de tu PC. Cambia la hora, no la fecha, y los minutos siguen corriendo | |
| Ajustes | **Partida**: la dificultad, igualar niveles, la experiencia del resto del equipo (abajo) y qué se ve del rival. **Aspecto**: siete temas, claros y oscuros, y qué sale en la columna. **Vídeo**: la panorámica (16:10 o 16:9), que en el mapa enseña más mundo a los lados de la pantalla de arriba; los combates y los menús siguen en 4:3. **Controles**: qué tecla y qué botón del mando hacen cada botón de la DS y cada atajo; pulsa una casilla y luego la tecla o el botón, y `Esc` cancela. **Diagnóstico**: cómo está la app, con un botón para copiarlo si tienes que contar un fallo | `Esc` cierra |
| Pantalla completa | Solo las pantallas del juego | `Esc` para salir |
| Pantallas | Cuánto ocupa el juego y cuánto de eso la pantalla de arriba; apiladas o lado a lado, con la de arriba o la táctil mayor; e intercambiarlas | `E` (en el mando, R3) intercambia las dos |
| Columna | **Ocultar la columna** quita lo de la derecha (dónde estás y la sala) y el juego ocupa su hueco. Quedan los iconos, en vertical, y el primero la vuelve a mostrar. Las preguntas de pareja salen igual | |

Todo se recuerda para la próxima vez. Con el sonido a 1×, cuando el juego espera a que acabe una melodía, esa espera no se acelera.

En Opciones, junto al nombre del juego, sale cuándo guardaste por última vez.

La partida guardada dentro del juego se escribe en `%APPDATA%\ss-link\saves\` cada pocos segundos, al cargar otra ROM y al cerrar la ventana, solo si ha cambiado. Antes de la primera escritura de cada sesión, la app copia la partida que había en `<juego>.sav.bak` (una sola copia: la siguiente sesión que guarde la sustituye). Si algo sale mal, para recuperarla:

1. Cierra la app.
2. En `%APPDATA%\ss-link\saves\`, aparta `<juego>.sav` (muévelo a otra carpeta o cámbiale el nombre). Ojo: el Explorador oculta las extensiones por defecto, así que `<juego>.sav.bak` aparece como `<juego>.sav`; mira la columna *Tipo* o activa *Vista → Extensiones de nombre de archivo*.
3. Renombra `<juego>.sav.bak` a `<juego>.sav`.

**Los estados no sustituyen a guardar dentro del juego.** Son una foto del momento, uno por hueco y por ROM, y están en `%APPDATA%\ss-link\states\` (unos 18 MB cada uno). Guardar en un hueco ocupado lo sustituye sin preguntar, y *Deshacer carga* solo recuerda la última carga, hasta que cierras la app o cambias de ROM.

Cargar un estado no toca tu partida guardada: si lo cargas y cierras, sigue ahí lo último que guardaste dentro del juego. Si después de cargar guardas dentro del juego, esa pasa a ser tu partida, como en una consola, y la que había queda en `<juego>.sav.estado.bak` (solo la última). Se recupera igual que el `.sav.bak`.

Opciones de desarrollo (útiles para probar sin hacer clic):

```bash
cd apps/desktop
pnpm build
pnpm exec electron . --rom="F:/ruta/al/juego.nds" --speed=5 --press=2500:Enter,3500:KeyX --screenshot="$TEMP/ss-link/captura.png" --after=6000
```

`--rom` carga la ROM al abrir; `--speed` pone el juego a una velocidad de Opciones (hasta 5) sin cambiar la guardada; `--press` pulsa teclas (`KeyboardEvent.code`) a esos milisegundos, que son reales: a 5×, en cada segundo pasan cinco del juego; `--screenshot` guarda una captura y el texto de la interfaz (`.txt`) tras `--after` milisegundos y cierra la app (guardando la partida). Si Windows no deja capturar la ventana, la captura es solo del canvas del juego.

### Experiencia para el resto del equipo

Con HeartGold, SoulSilver, Platino, Diamante o Perla, en **Ajustes → Partida** eliges qué parte de la experiencia ganan los Pokémon que no combaten: del 50 al 100 % de lo que gana cada uno de los que sí, que no pierden nada. Viene apagado, vale para todas tus partidas y se puede cambiar en mitad de un combate.

- El juego hace el resto: el mensaje de cada uno, los niveles, los movimientos y las evoluciones.
- Los puntos de esfuerzo van enteros. Los huevos, los debilitados y los de nivel 100 no ganan nada.
- Con esto encendido, el objeto Repartir Experiencia no hace nada más.
- En los combates en pareja cada uno elige el suyo, y cobran también los que no entran en el combate.

### Jugar con un amigo (salas)

En la portada, pulsa **Crear sala**, escribe tu nombre y créala: aparece un código de 6 caracteres (p. ej. `K7QX2M`) que le pasas a tu amigo. Él pulsa **Tengo un código**, lo escribe y pulsa **Unirse**. Con el juego abierto, lo mismo está en la columna, en **Sala**. La sala no depende del juego: puedes entrar antes de cargar la ROM y sigues dentro si cambias de juego. La app recuerda tu nombre y el último código, así que volver a vuestra sala es pulsar **Unirse**. Caben 8 jugadores; entra quien tenga el código. Para copiarlo, púlsalo.

Cada persona sale una vez, tú la primera, con dónde está y su equipo en miniatura. Pulsa a un amigo y se abre debajo su equipo entero, con **Retar**, **Seguir** (una etiqueta y una flecha sobre el juego dicen dónde está) y **Emparejar**. Púlsate a ti para ver tu equipo; al lado está **Curar**. El chat va debajo.

**Dónde estás.** Lo primero de la columna dice en qué sitio estás, qué salvajes salen, a qué nivel y con qué probabilidad, cuáles has capturado (Poké Ball llena) o solo visto (Poké Ball vacía), y qué objeto tienes más cerca. Pulsa un Pokémon y se abre debajo lo demás: qué puede llevar, qué puntos de esfuerzo da y qué movimientos aprende. En un combate, en su lugar sale el rival.

**Buscar un Pokémon salvaje.** El campo de arriba de la columna busca en todos los mapas del juego a la vez: escribe un Pokémon o un objeto y sale dónde encontrarlo, cómo, en qué franja, a qué nivel y con qué probabilidad. No están los árboles, la Zona Safari de HeartGold y SoulSilver ni sus enjambres.

**Objetos del mapa.** A la vista están los dos más cercanos, con a cuántos pasos quedan y hacia dónde. «Todos los objetos» enseña lo que se puede conseguir donde estás: en el suelo, oculto y lo que te regalan, con hacia dónde y a cuántos pasos en línea recta, y lo que ya tienes tachado. Los ocultos salen como «???» para no destripar; con «Nombrar ocultos» dice qué son. No salen las tiendas ni algún regalo que el juego apunta de otra manera.

**Qué va a aprender.** Púlsate en la sala para ver tu equipo: al hacer clic en un Pokémon, su tarjeta se queda fija y enseña los movimientos que le quedan por aprender por nivel, con su tipo, categoría, potencia, precisión, PP y descripción, sacados de tu ROM. Un botón enseña también los anteriores, y en «Datos» está lo de siempre. Se cierra con la ✕, con Escape o con un clic fuera. También en el equipo de un entrenador rival (salvo los que aún salen como «?») y en el de tus amigos, donde un aviso dice si juegan a otro juego; en la ficha de un salvaje en combate, en «Movimientos que aprende»; y en los salvajes del sitio donde estás, al pulsar una especie, con la lista entera y los que aprende a partir de su nivel marcados. Si en los ajustes ocultas el nivel o los movimientos del rival, la lista no sale.

**Repelente constante.** En «Repelente», en la columna, elige qué salvajes te salen al andar: con «Débiles», ninguno de nivel inferior al primero de tu equipo, como el Repelente del juego; con «Todos», ninguno. Mientras está puesto, sale marcado. Cada vez que abres un juego empieza apagado, y solo te afecta a ti: con él puesto no entras en los salvajes de tu pareja.

**Pokémon Platino.** De momento se juega con «Tu equipo», «Rival en combate», «Salvajes» (con el enjambre de hoy, el Pokéradar y los Pokémon del día), «Objetos», la experiencia para el resto del equipo y el tope de nivel, la sala, el chat, y el equipo y el sitio de tus amigos, también si ellos juegan a HeartGold o SoulSilver. A quien juega a Platino como tú lo ves además en el mapa y le puedes hablar con la A y retarlo a un combate, aunque su juego esté en otro idioma (en el Subsuelo no). Con otro jugador de Platino puedes hacer la historia en pareja: los líderes, el rival, los jefes del Team Galaxia y los entrenadores corrientes. También los combates en pareja contra entrenadores, y la Liga: si los dos habláis con el mismo miembro, lucháis juntos y cuenta en las dos partidas. Se puede elegir la dificultad y el nivel de los contrarios, en pareja y a solas. Y los salvajes en pareja: si tu pareja está cerca cuando te sale uno en la hierba o en el agua, entra sola y lucháis contra dos, que podéis capturar. Con el Pokéradar en marcha, un Repelente puesto o en el Gran Pantano, cada uno sigue a solas.

**Pokémon Diamante y Perla.** Son el mismo juego con otros Pokémon salvajes, y se juega con uno y otro en la misma sala. De momento se juega con «Tu equipo», «Rival en combate», «Salvajes» (con el enjambre de hoy, el Pokéradar y los Pokémon del día), «Objetos», el sonido a su ritmo, la experiencia para el resto del equipo y el tope de nivel, la sala, el chat, y el equipo y el sitio de tus amigos, jueguen a lo que jueguen. A quien juega a Diamante, a Perla o a Platino lo ves además en el mapa y le puedes hablar con la A. Con quien juega a Diamante o a Perla puedes hacer la historia en pareja, con los combates contra entrenadores y la Liga; con quien juega a Platino, no. Se puede elegir la dificultad y el nivel de los contrarios, en pareja y a solas. Los líderes, el Alto Mando y Cintia no llevan Pokémon de más con ninguna dificultad, porque en estos juegos solo tienen un equipo; sus niveles sí se ajustan. También hay salvajes en pareja, como en Platino, y puedes retar a un combate a quien juega a Diamante o a Perla (en el Subsuelo no); a quien juega a Platino, no.

**Amigos en el mapa.** Con HeartGold, SoulSilver, Platino, Diamante o Perla, en cualquier idioma que la app reconozca, los demás jugadores de la sala que estén en tu región andan por tu juego como un personaje más. En HeartGold y SoulSilver, con su Pokémon detrás, variocolor incluido. Los ves si están en tu mapa o, en exteriores, a 20 casillas como mucho. Los puedes atravesar. Todos los de la sala se ven siempre: a la sala solo se entra con el código.

- Mientras estás en un menú, un diálogo o un combate, desaparecen y luego vuelven. Así nunca se quedan en tu partida guardada.
- Al que hace Surf se le ve en el agua, sobre su Pokémon de Surf. Al que usa Vuelo no se le ve mientras vuela: aparece donde llega. En bici, haciendo Surf o donde el juego no deja sacar al Pokémon, se le ve sin él.
- **Emotes:** las teclas 1 a 8 o el stick derecho del mando. Sale un bocadillo sobre tu personaje durante 2 segundos, y los demás lo ven si te tienen a la vista.
- **Seguir:** en la sala, al pulsar a un amigo. Sale arriba del juego una etiqueta con dónde está («Ana · 11 casillas», «en otro mapa», «juega a…») y una flecha de su color: sobre su cabeza si le ves, o en el borde de la pantalla, hacia donde está. Puedes seguir a varios a la vez.

**La historia en pareja.** En la sala, pulsa a un amigo y luego **Emparejar**, si él también juega a HeartGold o SoulSilver, a Platino si tú juegas a Platino, o a Diamante o Perla si tú juegas a uno de los dos. Si acepta, sois pareja en esas dos partidas. Cuando uno vence a un líder de gimnasio, la partida del otro recibe la medalla, la MT y lo que pasa después en la historia, aunque no esté conectado en ese momento (si quien lo venció ha guardado). También cuentan el rival, el Team Rocket, las chicas kimono y Rojo (en Platino, Diamante y Perla, el rival y el Team Galaxia; y en Platino, Lectro y Fausto en la Zona de Combate): lo que haya ganado uno, el otro ya no tiene que pelearlo si aún no está delante.

- Te llega cuando tu personaje está libre en el mapa, y el panel te lo dice. **Guarda dentro del juego para conservarlo.** Si sales sin guardar, solo te vuelve a llegar lo que tu pareja sí haya guardado: si no guarda ninguno, los dos volvéis a ese momento.
- Nunca te quita nada de lo que ya tienes, pero una vez guardado no se puede deshacer.
- La pareja se recuerda en este PC, para esa partida. **Deshacer pareja** deja de compartir; lo que ya tienes se queda.
- Si vas por detrás, algunos te esperan hasta que llegas a ese punto de la historia, para que no te saltes nada que haga falta, como Surf.
- El Alto Mando y el Campeón no se comparten: cada uno gana su Liga. En Platino, tampoco lo que pasa en la cima del Monte Corona y en el Mundo Distorsión. En Diamante y Perla, en la cima sí se comparte la victoria contra Helio, pero a Dialga o a Palkia se enfrenta cada uno en su partida.
- Los entrenadores que vence uno por las rutas y los gimnasios dejan de retar al otro.

En Platino, al recibir a Brega, a Mananti o a Acerón, la historia sigue en la puerta de su gimnasio: el panel te dice en cuál tienes que entrar y volver a salir. Con Helio en Pueblo Caelestis pasa lo mismo en las ruinas; Surf (MO03) lo recibes en el momento. En Diamante y Perla pasa con Brega, Fantina y Acerón.

**Combates en pareja.** Con tu pareja en la sala, cuando a uno de los dos lo reta un entrenador, al otro le sale **¿Te unes?**, esté donde esté. Si acepta, pelead juntos un combate doble: cada uno con sus tres primeros Pokémon que puedan luchar, y manejando solo los suyos. El que fue retado espera en su mapa como mucho un minuto, y puede pulsar **Pelear a solas**.

- Si ganáis, los dos os lleváis la experiencia, el premio y el entrenador vencido. Si perdéis, los dos volvéis al Centro Pokémon. Al acabar, cada uno sigue donde estaba.
- Si un Pokémon quiere aprender un movimiento y ya sabe cuatro, la app te pregunta cuál olvida. Las evoluciones salen como siempre.
- Un entrenador con un solo Pokémon saca otro parecido, para que haya uno por cada lado.
- **Unirme siempre sin preguntar** se recuerda con la pareja. Se quita con **Preguntarme antes**, debajo de ella.
- Si se corta la conexión menos de 20 segundos, solo hay que esperar. Si se va el compañero, el juego elige por sus Pokémon hasta el final. Si se va el que fue retado, el compañero vuelve a su mapa como estaba.
- No se unen el primer combate contra el rival, los que el juego deja perder ni los que ya llevan a alguien de la historia a tu lado, como Lance.
- En Platino, Diamante y Perla, mientras alguien de la historia camina contigo (como en el Bosque Vetusto) tus combates son los del juego, y tampoco te puedes unir a los de tu pareja: el panel te lo dice.

El servidor de salas corre en Cloudflare y lo publica quien mantiene el proyecto (ver `apps/rooms-server/CLAUDE.md`); su dirección va en `apps/desktop/rooms.json`. Sin ella, la app funciona igual pero sin salas.

Para probar con dos instancias en el mismo PC, con un servidor local y **sin tocar tu partida real**:

```bash
pnpm --filter @ss-link/tools coop
```

Compila la app, arranca un servidor de salas y abre dos ventanas, una en cada mitad de la pantalla, con el último juego que abriste y ya en la misma sala. La de la derecha va sin sonido. Al cerrar las dos, o con Ctrl+C, se guardan las partidas y se para todo.

- Cada una tiene su partida, en `.pruebas/a` y `.pruebas/b`. La primera vez es una copia de la tuya, y después sigue donde la dejaste. `--reset` vuelve a copiarla y olvida la pareja.
- `--rom=<rom>` abre otro juego, y `--rom-b=<rom>` uno distinto en la segunda copia, para probar una sala mixta. `--sav-a=<sav>` y `--sav-b=<sav>` dicen de qué partida parte cada una. Para probar la pareja, mejor dos distintas: si no, los dos jugadores son el mismo entrenador.
- `--speed=5` acelera las dos copias, sin cambiar la velocidad guardada de cada una. Si el PC no llega, bajan solas.
- El teclado solo llega a la ventana activa.

Lo mismo, a mano:

```bash
pnpm --filter @ss-link/rooms-server dev                     # servidor local en ws://127.0.0.1:8787
cd apps/desktop && pnpm build
pnpm exec electron . --rooms-url=ws://127.0.0.1:8787 --data-dir=../../.pruebas/a
pnpm exec electron . --rooms-url=ws://127.0.0.1:8787 --data-dir=../../.pruebas/b
```

`--data-dir` guarda partidas y ajustes en otra carpeta: copia ahí (`<carpeta>/saves/`) una **copia** de tu `.sav`, nunca el original. `--rooms-url` solo acepta un servidor local (`ws://localhost` o `ws://127.0.0.1`), y la app instalada lo ignora. Con la misma carpeta de datos no se pueden abrir dos: la segunda trae al frente la primera.

### BIOS

melonDS DS arranca sin BIOS reales (usa sustitutos libres). Si algún juego falla, copia tus propios `bios7.bin`, `bios9.bin` y `firmware.bin` a `%APPDATA%\ss-link\system\`.

## Publicar una versión

**Se publica al unir el PR de versión** (ADR 0017). Cada vez que se une algo a `main`, [release-please](https://github.com/googleapis/release-please) pone al día un PR abierto con el número que toca y el `CHANGELOG.md`. Cuando lo unes, crea la etiqueta y la versión en borrador. Después, GitHub Actions (*Publicar*) pasa las comprobaciones, construye el instalador, ensaya la instalación y la actualización, lo sube al borrador y lo publica en [Releases](https://github.com/SamuelFriasNieto/ss-link/releases). Las apps instaladas la descargan solas en la siguiente hora. Si algo falla, el borrador no le llega a nadie. Si fue un fallo pasajero, relanza los trabajos fallidos desde *Actions*. Si falla el código, borra solo el borrador (nunca la etiqueta), une el arreglo y publica el siguiente PR de versión (ADR 0017).

- **El número sale de los títulos de los PR** (se unen con squash): `feat: …` sube el segundo número (0.3.63 → 0.4.0) y `fix: …` el tercero (→ 0.3.64). Los demás tipos (`docs`, `test`, `refactor`, `chore`…) no generan versión ni salen en las notas.
- **No cuentan** los commits que solo tocan `docs/`, las herramientas de `tools/` o el servidor de salas. Lo que no llega a quien juega, aunque toque la app, lleva otro tipo que `feat` o `fix`.
- **Si cambia el protocolo de sala,** publica el servidor antes de unir el PR (`apps/rooms-server/CLAUDE.md`). Si no, la publicación se para.
- **Si una versión sale mal,** une el arreglo: saldrá otra más alta. Las apps nunca vuelven a una anterior.
- **No borres** los archivos de la última versión (`RELEASES` y `*.nupkg`): son los que bajan las apps instaladas.

Para probar el instalador sin publicar nada y sin tocar tu app ni tus partidas:

```bash
pnpm --filter @ss-link/desktop run installer --test   # ss-link-prueba, en apps/desktop/installer/
pnpm --filter @ss-link/desktop run installer --test --version=0.3.1 --previous=apps/desktop/installer/prueba-0.3.0   # y una actualización
```

La app de prueba busca las actualizaciones en `http://127.0.0.1:8799`: sirve ahí la carpeta de la versión nueva.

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
