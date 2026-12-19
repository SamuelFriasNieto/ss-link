# Agentes autónomos

Cuando tú lo lanzas, el PC Windows trabaja solo en los issues `ready-for-agent` del repositorio, en tandas de uno o más, hasta que no quedan o llega al tope. Nada se lanza de forma automática. Para cada ticket abre un PR contra la rama `agentes` (con TDD, pruebas en el juego y la puerta de siempre), y ese PR se une solo cuando la CI pasa. `agentes → main` lo une siempre una persona, porque unir a `main` publica la app (ADR 0017).

- Decisión vigente en [ADR 0046](../../docs/adr/0046-codex-y-claude-en-tandas-paralelas-de-tickets-independientes.md). Antecedente en [ADR 0045](../../docs/adr/0045-los-agentes-trabajan-solos-en-el-pc-contra-la-rama-agentes.md).
- Diseño: [`docs/superpowers/specs/2026-12-15-agentes-autonomos-design.md`](../../docs/superpowers/specs/2026-12-15-agentes-autonomos-design.md).

| Archivo | Qué es |
| --- | --- |
| `orquestador.mjs` | Cada ejecución: elige ticket, prepara el worktree, lanza al proveedor elegido y decide por lo que hay en GitHub |
| `siguiente.mjs` | Qué ticket toca (función pura) |
| `github.mjs`, `claude.mjs` | `gh` y `claude` por línea de órdenes |
| `config.mjs`, `recursos.mjs` | `config.json` y `recursos.json` |
| `prompt.md`, `prompt-ci.md` | Lo que se le dice al agente (ticket nuevo, arreglo de la CI) |
| `cli.mjs` | `pnpm --filter @ss-link/tools agentes [-- --un-ticket=<n> \| --simular \| --config=<ruta>]` |
| `lanzar.ps1` | Cómo se lanza a mano: pone el clon en `origin/main` y arranca el orquestador |
| `instalar.ps1` | La preparación del PC (fase 0), sin administrador |

Todo `tools/agentes/` es harness: cualquier cambio lleva la revisión completa, y un PR de agente que lo toque nunca se une solo.

## Codex y paralelismo

El lanzador usa el código integrado en `main`. Para probar la selección con hasta tres procesos de Codex usa la siguiente orden desde una copia actualizada.

```powershell
powershell -ExecutionPolicy Bypass -File tools\agentes\lanzar.ps1 -Proveedor codex -Paralelo 3 -Simular
```

Quita `-Simular` para trabajar de verdad. Una simulación no lanza el modelo ni escribe en GitHub. Hace mantenimiento local de worktrees, por lo que se debe usar el clon dedicado. Se puede combinar con `-UnTicket 72` para trabajar solo ese ticket. Los argumentos tienen preferencia sobre `C:\ss-agente\config.json`. Sin opciones ni configuración sigue trabajando Claude de uno en uno.

Ejemplo de configuración para los tickets del MVP con exclusión entre cambios del mapa y entre cambios de combate.

```json
{
  "proveedor": "codex",
  "modeloCodex": null,
  "paralelo": 3,
  "ticketsPorVez": 8,
  "grupos": [[71, 76], [73, 74, 75, 77]]
}
```

- Elige un proveedor por ejecución. Comprueba `codex login status` o la sesión de Claude. Se ha probado Codex CLI 0.179.0. Con `modeloCodex` a null se usa el modelo por defecto del CLI. `modelo`, `maxTurns` y `limiteUso` corresponden a Claude. Codex reconoce errores de cuota en los eventos JSON y comparte el presupuesto de tiempo entre desarrollo y revisión.
- `paralelo` limita los procesos simultáneos de desarrollo y `ticketsPorVez` limita el total de la ejecución. El arranque, la creación de worktrees y las operaciones de GitHub pasan por un único orquestador. Espera al más lento antes de elegir otra tanda. Si se agota la cuota espera tras acabar la tanda. Los arreglos de CI tienen prioridad y se hacen de uno en uno.
- Puedes escribir en una línea del cuerpo del issue `Rutas: packages/core, apps/desktop/src/main.ts` con rutas relativas o directorios, separados por comas. Si coinciden rutas o comparten grupo, el segundo espera a que se integre el primero. Sin declaración se presumen independientes. Para imponer un orden usa `Blocked by #72` o las dependencias nativas. Si dos PR de una tanda acaban cambiando el mismo fichero, el segundo que termina requiere revisión humana. Los PR independientes pueden integrarse en distinto orden según su CI.
- Codex usa `codex exec` con `workspace-write`, sin aprobaciones interactivas, sin configuración personal, apps, hooks de Codex ni plugins. En Windows usa la opción de aislamiento `unelevated`. El orquestador le pasa el texto del propietario y los issues enlazados directamente. Las ramas de investigación están disponibles con `git show`. Las reglas deny de Claude se leen como instrucciones, sin aplicación nativa por Codex.
- El padre hace commit, push y PR. Con una petición de revisión del gancho ejecuta otra sesión de solo lectura y guarda el informe en la ruta indicada. Para las capturas usa solo la hoja `pr.png` que el agente deja en el temporal de `SS_LINK_CAPTURAS`. El orquestador la publica en un gist secreto. Los eventos van al JSONL y los diagnósticos al archivo contiguo `.stderr`.
- El aislamiento cubre los comandos del modelo. Los ganchos, el código de pruebas y las instalaciones se ejecutan con tu cuenta. Usa solo tickets y ramas de confianza. Mantén la sesión de Windows abierta.

## Dificultades durante el desarrollo

Ambos proveedores reciben las pautas de `autonomia.md` para tickets y arreglos de CI. Si una técnica falla, deben investigar y probar alternativas que respeten las decisiones y los criterios vigentes.

Codex puede solicitar una única sesión adicional mediante `REINTENTO_TECNICO` cuando conoce otra vía segura. Continúa en el mismo directorio, con el tiempo restante y los hallazgos de revisión pendientes. El reintento consume cuota del proveedor y conserva el límite de rondas. Un `BLOQUEADO` se comunica directamente al propietario con las pruebas realizadas y queda en `needs-human`. También se pide ayuda si vuelve a solicitarse recuperación. Ni el rechazo de una revisión ni las restricciones de seguridad dan permiso para insistir por otra vía.

## Fase 0: preparación (una vez)

Los agentes trabajan en **tu cuenta de Windows**, con **tu sesión de `gh`** (iniciada por navegador, sin token) y **tu sesión del proveedor elegido**. No hay cuenta aparte ni nada que ejecutar como administrador (ADR 0045).

### Lo que ya está hecho

Lo hizo un agente el 15-12-2026.

**En GitHub**, con tu sesión de `gh` y por `gh api`, porque las reglas `deny` no dejan a ningún Claude usar `gh label` ni `gh repo edit`:

- la rama `agentes`, creada desde `main`;
- las etiquetas `ready-for-agent`, `agente-trabajando` y `needs-human`;
- la unión automática del repositorio, activada;
- los rulesets de `main` y `agentes`: solo por PR, con el check `checks` de `.github/workflows/ci.yml` en verde, y sin borrado ni force-push.

Que `agentes` exija PR importa: la puerta y las reglas `deny` viven en archivos que el agente puede editar en su worktree, y sin esa regla un agente desviado podría publicar directamente en `agentes` un commit que ya tuviera la CI en verde.

**En Windows**, con `instalar.ps1`, que no necesita administrador y se puede repetir:

```powershell
powershell -ExecutionPolicy Bypass -File tools\agentes\instalar.ps1 [-Root C:\ss-agente]
```

El script hace esto:

- comprueba `gh`, Claude Code o Codex, Node 24 y pnpm;
- crea `C:\ss-agente\` con sus carpetas;
- clona el repositorio en `C:\ss-agente\ss-link` (aparte del tuyo de desarrollo) y hace `pnpm install`;
- configura que el PC no se suspenda enchufado;
- no programa nada (y quita la tarea «ss-link agentes» si quedó de una versión anterior): los agentes se lanzan a mano;
- añade las exclusiones de Defender, solo si lo ejecutas como administrador.

**El agente no usa tu configuración personal de Claude.** Se lanza con `--setting-sources project,local` y `--strict-mcp-config`: sin tus plugins, sin tus hooks y sin ningún conector (ni Gmail, ni Drive, ni Canva). Solo tiene lo del repositorio: sus reglas, sus agentes revisores y sus órdenes.

### Lo que queda de ti

Copia las ROMs a `C:\ss-agente\recursos\roms\` y las partidas de referencia a `C:\ss-agente\recursos\partidas\`. No las marques de solo lectura: el atributo pasaría a las copias y la app no podría guardar en ellas. El agente trabaja siempre sobre copias. Las partidas salen en las capturas de los PR, así que usa partidas con un nombre de entrenador neutro. Después escribe `C:\ss-agente\recursos\recursos.json`, con rutas relativas a esa carpeta:

```json
{
  "roms": [{ "id": "soul-silver-es", "ruta": "roms/soul-silver-es.nds" }],
  "partidas": [{ "id": "totodile-segundo", "rom": "soul-silver-es", "ruta": "partidas/totodile.sav", "describe": "Al aire libre, Totodile en el 2.º hueco, pocos niveles" }]
}
```

**La configuración**, si quieres cambiar algo. Es opcional: sin `C:\ss-agente\config.json` se usan estos valores:

```json
{
  "ventana": null,
  "ticketsPorVez": 4,
  "minutosPorTicket": 120,
  "minutosMinimos": 30,
  "maxTurns": 150,
  "modelo": "sonnet",
  "esperaCiMinutos": 5,
  "esperaCiMaxMinutos": 60,
  "propietario": null,
  "limiteUso": "usage limit|hit your limit|limit reached|limit will reset",
  "rutas": { "raiz": "C:\\ss-agente" }
}
```

- `propietario: null` es el usuario de `gh`. Solo se trabajan los issues que creó él y cuya etiqueta `ready-for-agent` puso él.
- `ventana`: sin ventana (`null`) trabaja hasta que no quedan tickets o llega al tope (`ticketsPorVez`). Con `{ "desde": "01:00", "hasta": "07:30" }` solo trabaja dentro de esas horas.
- `esperaCiMinutos` y `esperaCiMaxMinutos`: si los tickets que quedan esperan a que se una el PR de otro, consulta cada 5 minutos, y si en 60 seguidos no avanza nada, termina diciéndolo.
- `minutosMinimos`: con ventana, no se empieza un ticket con menos tiempo que ese hasta su final.
- `limiteUso`: el texto con el que `claude` dice que se ha llegado al límite de la suscripción.

**Mientras trabajan, deja la sesión abierta.** Puede estar bloqueada, pero no cerrada, porque Electron necesita escritorio.

**Compartir cuenta tiene estas consecuencias:**

- si estás usando el PC mientras trabajan, las ventanas de Electron del agente te salen en el escritorio;
- el agente consume cuota de tu suscripción al proveedor elegido;
- tu configuración personal no se carga, pero tus archivos sí están a su alcance;
- tu sesión de `gh` administra el repositorio, así que los rulesets solo protegen mientras las reglas `deny` frenen al agente. Lo aceptaste (ADR 0045).

**Windows Update (opcional).** En Configuración › Windows Update › Opciones avanzadas › Horas activas, pon unas que cubran las horas en que sueles dejarlos trabajando. Si no, un reinicio puede cortarlos. No es grave: la siguiente vez que los lances lo recuperan.

## Uso

- **Dar trabajo.** Pon `ready-for-agent` a un issue tuyo. Escribe en el cuerpo `Blocked by #N` si depende de otro, o usa las dependencias de GitHub. Se coge siempre el de número más bajo que esté libre.
- **Lanzarlos**, cuando quieras, desde cualquier terminal (o pídeselo a Claude Code):

  ```powershell
  powershell -ExecutionPolicy Bypass -File C:\ss-agente\ss-link\tools\agentes\lanzar.ps1
  ```

  Trabajan hasta que no quedan tickets o llegan al tope (4 por vez, configurable). Se pueden dejar solos: no preguntan nada. Para pararlos, cierra esa terminal o pulsa Ctrl+C. Lo que quede a medias pasa a `needs-human` la siguiente vez que los lances.
  - `-UnTicket <n>`: solo ese issue.
  - `-Simular`: lo recorre todo sin lanzar al modelo ni escribir en GitHub.
- **Al terminar.** El resumen está en `C:\ss-agente\logs\<fecha>-<hora>-resumen.md` (uno por cada vez que los lanzas), junto a los logs de cada ticket (`<fecha>-issue-<n>.jsonl`), el del orquestador y el del lanzador (`<fecha>-lanzar.log`).
  - Los issues cuyo PR se unió a `agentes` quedan cerrados con un comentario.
  - Los que necesitan a alguien tienen `needs-human` y un comentario que explica por qué.
- **Publicar.** Cuando quieras que llegue a los jugadores, abre el PR `agentes → main` y únelo con **merge commit**, como los demás. Con *squash*, `agentes` y `main` se separan.
- **Con la skill `/trabajar-issue`.** Un issue también se puede trabajar a mano en una sesión interactiva con esa skill, con PR contra `main`. La skill se asigna el issue y no usa `agente-trabajando`. El orquestador descarta los issues asignados, así que los dos no cogen el mismo.
- **Devolver un ticket a la cola.** Quita `needs-human` y la asignación. Si su rama ya tiene trabajo, el agente sigue desde ella.
- **Desde Claude Code.** Se pueden lanzar también desde una sesión de Claude Code, **en segundo plano**: una orden en primer plano se corta a los pocos minutos, y el ticket a medias pasaría a `needs-human`. El orquestador quita al agente las variables que lo enlazarían con esa sesión (`agentEnv` en `claude.mjs`). Si no lo hiciera, el agente te pasaría sus peticiones de permiso en un diálogo que bloquea la orden si nadie contesta en 2 minutos. Sin ese enlace, decide su modo de permisos, como si lo lanzaras desde una terminal.

## Qué hacer si…

- **Se fue la luz, se reinició Windows, se cerró la sesión o los paraste.** La siguiente vez que los lances lo arreglan al arrancar: lo que quedó a medias pasa a `needs-human` sin unirse, y los worktrees se borran.
- **La sincronización está pendiente.** El orquestador espera a que el PR de `main → agentes` se integre antes de crear ramas, hasta `esperaCiMaxMinutos`. Si GitHub devuelve `in clean status` mientras arranca la CI, reintenta dos veces a intervalos de diez segundos. Si se detiene, comprueba los checks y el estado del PR indicado en el resumen. Cuando se haya integrado, vuelve a lanzar la misma orden. Los tickets siguen en la cola.
- **La puesta al día `main → agentes` tiene conflicto.** El orquestador lo comenta en ese PR y no trabaja hasta que lo resuelvas.
- **Un test del núcleo falla de vez en cuando.** En el PC se ejecutan tests de `libretro-desktop` que la CI se salta. El agente debe crear un issue (sin `ready-for-agent`), no apagarlo.
- **Las capturas con la sesión bloqueada.** Si `--screenshot` no saca la imagen con la sesión bloqueada, apúntalo aquí; el agente usará entonces `headless`.

## Lo que protege `main`

Con una sola cuenta de GitHub, GitHub no distingue al agente de ti. Por eso hay cuatro capas, y ninguna basta sola:

1. **La puerta del push.** Con `SS_LINK_AGENTE=1`, solo deja publicar en ramas `agent/*`.
2. **Las reglas `deny` de `.claude/settings.json`.** No dejan unir PR, publicar en `main` ni en `agentes`, cambiar reglas ni poner `ready-for-agent`. Se ha comprobado que `claude -p --permission-mode bypassPermissions` las respeta. En las carpetas de trabajo sin «confiar», Claude Code ignora las reglas `allow`, pero no las `deny`.
3. **El orquestador.** Solo une `agent/issue-<n> → agentes` y `main → agentes`, por PR y con CI, y nunca un PR que toque el harness.
4. **Los rulesets de GitHub.**

Si algo se saltara las cuatro capas, el agente actuaría como tú: con tu sesión de `gh` (todos tus repositorios) y en tu cuenta de Windows. Lo aceptaste al elegir tu cuenta (ADR 0045).

## Prueba en el PC (con alguien delante, tras la fase 0)

Con un issue pequeño creado para la prueba:

1. `--simular` recorre la selección y el worktree sin lanzar al modelo ni escribir en GitHub.
2. Un ticket que se nota en el juego.
   - El agente usa una herramienta de `tools/` con las ROMs de `recursos`.
   - El PR lleva capturas.
   - La puerta lanza el `revisor-ligero`, que tiene que funcionar con `claude -p`.
3. Con la sesión bloqueada, `--screenshot` sigue sacando la imagen. Si no, apúntalo en «Qué hacer si…».
4. Un ticket imposible a propósito acaba en `needs-human` con un comentario útil, y el orquestador pasa al siguiente.
5. Un PR con la CI en rojo a propósito tiene un intento de arreglo y, al segundo fallo, pasa a `needs-human`.
6. Desde `claude -p` con `SS_LINK_AGENTE=1`, como si fuera el agente, fallan `git push origin main`, `gh pr merge` y un push a `agentes`.
7. Una ejecución completa con 2 o 3 tickets reales. Al terminar, el resumen cuadra con GitHub y no quedan worktrees ni procesos de Electron vivos.
