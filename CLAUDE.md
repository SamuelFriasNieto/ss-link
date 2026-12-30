# ss-link

App de escritorio (y, algún día, web) para jugar a juegos de consola con amigos por internet, cada uno desde su casa. Hoy: Pokémon SoulSilver en DS con el núcleo libretro melonDS DS. Arquitectura hexagonal con plugins.

- Decisiones: `docs/adr/` (léelas antes de cambiar algo de arquitectura)
- Mapa: `pnpm architecture --open` (quién usa a quién y quién da qué, sacado del código; ver «El mapa de la arquitectura»)

## Capas (ADR 0003, las comprueba `pnpm lint`)

```
core                 ← nada                 núcleo: puertos, capacidades, eventos, sesión, plugins
systems/<consola>    → core                 mapa de memoria y cabecera de ROM (nds…)
families/<familia>   → core                 lo común a juegos que hablan entre sí (pokemon…); src/ui (React) opcional
engines/<motor>      → core, systems, families   el código de un grupo de juegos + versions/*.json
features/<función>   → core, families       src/logic (motor), src/ui (React), src/desktop (opcional)
adapters/<adaptador> → core (+ plataforma)  libretro, almacenamiento, canal de mensajes…
apps/<app>           → todo                 raíz de composición (apps/desktop)
```

- **Plataforma** (`node:*`, `electron`, `koffi`): solo en `adapters/*`, `apps/*` y `src/desktop/` de una funcionalidad.
- **React/DOM**: solo en `apps/*` y en `src/ui/` de una funcionalidad o de una familia (ADR 0052).
- Una funcionalidad o un motor **nunca importa otra funcionalidad ni otro motor** (sí su familia y su sistema, según la tabla): se hablan por capacidades, eventos y puertos del núcleo.
- El núcleo **no sabe nada** de Pokémon ni de ninguna consola concreta.
- Lo específico de una **versión** de un juego es **dato** (`versions/*.json`), nunca código.

## Convenciones

- Código e identificadores en inglés; comentarios, documentación, ADRs y textos de la interfaz en español. En un paquete con `src/texts/`, lo que lee el jugador va ahí, en todos los idiomas (ADR 0075). **Lo que ve el público va en inglés**: `README.md`, `CONTRIBUTING.md`, `docs/playing.md`, los formularios y la plantilla de `.github/`, los títulos de los PR (de ahí salen las notas de cada versión) y los issues, título y cuerpo. Quien viene de fuera puede escribir en inglés o en español, también los comentarios del código.
- TypeScript estricto. Paquetes solo-fuente (ADR 0004): sus `exports` apuntan a `src/*.ts`.
- **TDD**: escribe el test, **míralo fallar**, implementa lo mínimo, míralo pasar. Para un bug, primero el test que lo reproduce.
- Nunca versiones ROMs, partidas, BIOS ni núcleos (`*.nds`, `*.sav`, `cores/`, `bios/`). Para pruebas con el juego real usa una **copia** del `.sav`.
- Cada paquete tiene su `CLAUDE.md` breve con su contrato: léelo antes de tocarlo.

## Comandos

```bash
pnpm install          # dependencias (instala también los ganchos pre-commit y pre-push de git)
pnpm fetch-core       # descarga los núcleos (melonDS DS, Azahar y mGBA) a cores/
pnpm format           # formatea todo con oxfmt; el commit ya formatea lo que lleva
pnpm format:check     # solo comprueba el formato
pnpm lint             # oxlint + reglas de capas
pnpm typecheck        # este y test se saltan lo que no ha cambiado; con --force, no
pnpm test
pnpm build
pnpm ready            # todo lo anterior a la vez, y las pruebas con el juego que tocan por lo que has cambiado
pnpm architecture     # el mapa de la arquitectura; con --open, además lo abre
pnpm --filter @ss-link/desktop start   # la app
pnpm --filter <paquete> test            # un paquete
```

## Flujo de trabajo

1. Una rama por cambio (`git switch -c <tipo>/<tema>`).
2. **Diseño a la medida del cambio.** Si no toca contratos (puertos, capacidades, formato de red, la partida guardada) ni el harness y cabe en una sesión, acuerda el diseño en la conversación y ponte a programar, sin documento ni plan. Lo grande o de contrato se diseña por escrito en el issue (o en un comentario suyo) y se acuerda allí. Los diseños y planes no van al repositorio, aunque una skill los escriba en `docs/superpowers/` (está ignorado): lo que siga valiendo al terminar pasa al ADR, al `CLAUDE.md` del paquete o al código. Si la tarea no cabe en una sesión (500k tokens de contexto; el cálculo está en `.claude/skills/trabajar-issue/tamano.md`), divídela en issues y haz el primero.
3. Desarrolla con TDD siguiendo estas reglas.
4. **Añade todo lo que va en el commit (`git add`) y haz commit.** El `pre-commit` de git (`tools/harness/gate.mjs`, ADR 0034) formatea los archivos del commit, los vuelve a añadir y ejecuta format:check, lint y typecheck, uses Bash o PowerShell; los tests los pasa el push, así que mientras desarrollas lanza tú los del paquete. Si hay cambios en disco que no van en el commit (archivos versionados modificados, o nuevos de código o configuración, sin `git add`), **el commit falla** y te los lista: añádelos o apártalos. Si algo falla, arréglalo, vuelve a hacer `git add` y repite el commit. Haz todos los commits que quieras: **el commit no pide revisión**.
5. **Con el cambio terminado y en un commit, publica la rama (`git push -u origin <rama>`)**. El `pre-push` pasa format:check, lint, typecheck, tests y build de todo (la caché de Turborepo se salta lo que no ha cambiado, ADR 0004) y después dice si hace falta revisión. **Cuando los tests hayan pasado, lanza `pnpm ready` en segundo plano, a la vez que la revisión**: no dependen una de otra, y `ready` aprovecha la caché. No lo lances a la vez que un push, tampoco el que repites tras la revisión: correrían los mismos tests dos veces. Abre el PR cuando acaben los dos. Leen los archivos del disco: no los edites mientras corren. Si `ready` falla, mientras lo arreglas repite solo lo que dice (`--only …`), y al final pásalo entero una vez; también si arreglas código por la revisión. La revisión mide lo acumulado desde la última revisión de la rama. Si no es minúsculo, **el push falla** y pide revisión: lanza el subagente que nombra (`revisor-ligero` para lo corriente; `revisor`, el completo, si toca contratos o el harness) con exactamente los valores `base`, `tree`, `round` y `report` que indica, espera su informe y a que acabe `ready`, y repite el push.
6. Si el informe marca hallazgos **críticos o importantes**, arréglalos (cada uno con un test que primero falla), haz commit y repite el push: la puerta pedirá una ronda de arreglos, que normalmente hace el `revisor-ligero`. Tras **dos rondas** con hallazgos, para y explícaselo al colaborador humano. Decide esa persona: para aceptar los hallazgos pendientes, edita el último informe de `.claude/reviews/<rama>/` (`blocking: false` y una nota `Decisión humana: …`) y el siguiente cambio sigue el criterio normal; para revisar la rama entera desde cero, borra esa carpeta.
7. Abre el PR con la plantilla y un **título en formato Conventional Commits** (`tipo(ámbito): descripción`, con la descripción en inglés; la CI comprueba la forma): los PR se unen con squash, así que el título es el commit en `main`, decide el número de la versión (`feat` sube el segundo, `fix` el tercero) y es la línea que leen los amigos en las notas. La descripción puede ir en español. Copia el resumen de las revisiones y los hallazgos menores pendientes. Si el cambio se nota en el juego o en la app, pon en «How it was tested» **alguna captura de las pruebas** (ver abajo). La integración continua repite las comprobaciones y es la que decide: no la esperes. Deja `gh pr checks <número> --watch --fail-fast` en segundo plano, da el trabajo por entregado y vuelve solo si falla. Unir a `main` no publica: release-please va acumulando los cambios en su **PR de versión**, y **unir ese PR publica la versión** para todos los que tienen la app instalada (ADR 0017). Unir, el PR de versión o cualquier otro, lo decide siempre el colaborador humano.

**Sin revisión**: solo docs/comentarios, formato, erratas, versiones de dependencias sin código, menos de ~20 líneas de código, o solo interfaz (componentes `.tsx` y estilos) por debajo de ~80 líneas, sin tocar contratos. **Revisión completa siempre**: puertos o capacidades del núcleo, formatos de red (si creas uno fuera de un `wire.ts`, añádelo a `tools/harness/classify.mjs`), el adaptador de la partida guardada, un paquete nuevo, o el propio harness aunque sea una línea o un `.md` (`tools/harness/`, `tools/layers/`, `tools/release/`, `release-please-config.json`, `.release-please-manifest.json`, `.claude/`, `.github/`, este `CLAUDE.md`, el `package.json` de la raíz, `.oxlintrc.json`, `.oxfmtrc.json`, `tsconfig.base.json`, `turbo.json`). **Lo demás**: revisión ligera.

Nunca uses `--no-verify` (ni en el commit ni en el push), `SKIP_SIMPLE_GIT_HOOKS` ni cambies `core.hooksPath` para saltarte la puerta. Los informes se guardan por rama en `.claude/reviews/<rama>/` (cada `/` del nombre de la rama pasa a `_`: `feat/x` → `feat_x`).

## Capturas en el PR

Si el cambio se nota en el juego o en la app, la descripción del PR enseña lo que se ha visto al probarlo: pocas capturas, las que lo demuestran (el antes y el después de un arreglo, lo nuevo funcionando), mejor juntas en una hoja con un pie que diga qué se ve. Sirven **solo para la descripción**: no se quedan ni en el repositorio ni en el equipo.

1. Hazlas en una carpeta temporal **fuera del repositorio**: apunta ahí la carpeta de capturas de las herramientas de `tools/` y el `--screenshot` de la app.
2. Súbelas a un gist secreto: `gh gist create` (sin `--public`: la imagen se ve igual en el PR) con un `.md` que diga de qué PR son, clónalo en la carpeta temporal, añade solo los `.png` que vas a enlazar y haz push.
3. Enlázalas en «How it was tested» con `![qué se ve](https://gist.githubusercontent.com/<usuario>/<id>/raw/<archivo>.png)`.
4. **Borra la carpeta temporal entera** (con las capturas que no hayas usado) y la copia del gist en cuanto estén subidas. Bórrala con su ruta literal o con `rm -rf "${C:?}"`, nunca con `rm … "$C"/*`: la comprobación de seguridad de Claude Code rechaza una variable seguida de un comodín (si viniera vacía sería `rm /*`) y pide permiso a una persona; sin nadie delante, el borrado falla.

El repositorio es público, y un gist secreto solo no sale en las listas: quien vea el PR ve las capturas. Que no salga en ellas nada personal. Si el cambio no tiene nada que se vea, dilo en esa sección.

## Pruebas con el juego real

Si el cambio se nota en el juego o en la app, pruébalo con la ROM, no solo con tests. Usa **siempre copias** de las partidas en una carpeta temporal **fuera del repositorio**, que también es donde van las capturas y los volcados. Bórrala al terminar.

**Empieza por `pnpm ready`**: elige las pruebas por los archivos cambiados, usa partidas que no cambian y te dice qué tienes que mirar tú (`--plan` lo enseña sin correr nada). Lo de esta tabla es para lo que él no cubre: mirar algo mientras desarrollas, la interfaz, o un caso concreto.

| Qué compruebas | Herramienta |
| --- | --- |
| Mapa, casilla y equipo que lee el motor, sin ventana | `pnpm --filter @ss-link/tools headless -- <rom> <copia.sav> <salida> <plan.json>` (plan de pulsaciones: `tools/headless/plan-ejemplo.json`) |
| Combates en pareja y reparto de experiencia, dos juegos con el motor de la app | `pnpm --filter @ss-link/tools duo-battle -- <rom> <copia.sav> [--casos …] [--capturas <carpeta>]` |
| Lo que lee `BATTLE` en un combate de entrenador: bando, nombre y quién está en el campo, y tu bando frente a `PARTY` hasta el final | `pnpm --filter @ss-link/tools battle -- <rom> <copia.sav> [--dificultad Hard\|Harder] [--exp <n>] [--capturas <carpeta>]` |
| La interfaz y lo que se hace con amigos: la app con su ventana, abierta entre órdenes, con una copia o dos en una sala | `pnpm --filter @ss-link/tools app open --rom=<rom> --sav=<sav> --shots=<temporal> [--two]`, luego `app do …` y al final `app close` (solo lee las partidas, para copiarlas) |
| Lo mismo, para jugar a mano | `pnpm --filter @ss-link/tools coop --rom=<rom> --sav-a=<sav> --sav-b=<sav> --speed=5` |

**No pulses a ciegas.** Para llegar a un punto del juego usa `until` (`{"until": "map", "press": "A"}` en un plan de `headless`, `until:map/A` en `app`), no tiempos calculados: si no llega, para con una captura que dice dónde está. No escribas otro controlador de la ventana ni uses `--press`, que cuenta milisegundos reales y se descuadra en cuanto el PC va cargado. Si basta con leer el juego, hazlo sin ventana: va mucho más deprisa.

**Prueba siempre acelerado.** Las herramientas sin ventana ya corren sin freno (`--velocidad` de `duo-battle` no las acelera: imita cómo recibe los fotogramas el motor); `app` va a 5×, y `coop` y la app abierta a mano, a 1× si no les pasas `--speed=5`. Usa 1× solo si lo que compruebas depende del ritmo (sonido, fluidez, tiempos de red). `--capturas` obliga a `duo-battle` a dibujar y lo frena: pásalo solo si vas a mirar las capturas.

Sin `--data-dir`, la app usa la carpeta de datos de la cuenta y su partida: no lo hagas en pruebas. `docs/herramientas.md` («Cómo encontrar direcciones» y los apartados «Comprobar…») explica cada herramienta.

## El mapa de la arquitectura

`pnpm architecture` lo saca del código, y es interno: no se publica en ningún sitio. **Si cambias la arquitectura, ponlo al día en el mismo cambio**: un paquete, una dependencia entre paquetes, una regla de capas, un puerto, una capacidad (quién la da o la pide) o un formato de red.

1. Lanza `pnpm architecture`, que dice qué cambia la rama, y mira que sea lo que querías.
2. Revisa las notas de esos paquetes en `tools/architecture/notes.json` (lo medido y lo pendiente): quita la que ya no valga.
3. Mete en el commit `tools/architecture/snapshot.txt`. Si falta, falla un test en el push y en la CI. Solo lleva quién se relaciona con quién: si cambias por dentro un puerto, una capacidad o un formato de red que ya existía, ningún test te lo recuerda.
4. Cuenta en el PR qué cambia en la arquitectura.

Cómo abrirlo para enseñarlo, cómo se escribe una nota y qué hacer si algo no lo entiende: `tools/architecture/CLAUDE.md`.

## Cuándo hace falta un ADR (usa `/adr`)

Un ADR explica lo que el código no cuenta solo (ADR 0055):

- Un puerto o una capacidad nuevos, o un cambio que obliga a cambiar a quien los usa.
- Un cambio en las reglas de capas (`tools/layers/rules.mjs`).
- Una dependencia externa nueva de peso.
- Un protocolo de red nuevo, o un cambio incompatible de uno (el que sube su versión).
- Un tipo de plugin nuevo.
- Una decisión con alternativas descartadas que alguien desharía sin conocerlas.

Lo demás (un campo opcional, cómo funciona una funcionalidad, el detalle de una implementación) va en el comentario del código, en el `wire.ts` o en el `CLAUDE.md` del paquete. Si la decisión precisa un ADR que ya existe, edita ese ADR para que diga cómo es ahora; si lo sustituye entero, borra el viejo y pasa sus citas al nuevo. El ADR va en el mismo cambio que lo implementa. El revisor comprueba que no falte.

## Investigar la memoria de un juego

`tools/` tiene un arranque sin ventana con volcados de RAM (que dice qué lee el motor en cada captura), una búsqueda de valores entre volcados y un buscador de cadenas de punteros estables. Ver "Cómo encontrar direcciones" en `docs/herramientas.md`.
