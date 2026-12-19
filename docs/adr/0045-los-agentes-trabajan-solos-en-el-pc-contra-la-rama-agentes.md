# 0045. Los agentes trabajan solos en el PC contra la rama agentes

- Estado: Sustituido por 0050
- Fecha: 2026-12-15
- Diseño: `docs/superpowers/specs/2026-12-15-agentes-autonomos-design.md` (borrado por el ADR 0050; está en el historial de git)

## Contexto

Samuel prepara los tickets y quiere que el PC Windows los trabaje solo, sin nadie delante, cuando él lo lance. El PC Windows es imprescindible porque el núcleo libretro, Electron y las ROMs solo están ahí. La calidad tiene que ser la de una sesión con él: TDD, prueba en el juego real y la puerta del ADR 0034.

Hay tres restricciones:

- Unir a `main` publica la app para todos (ADR 0017), así que eso lo decide siempre Samuel.
- No hay cuenta de bot: el agente usa la cuenta de GitHub de Samuel, y GitHub no lo distingue de él.
- El repositorio es público: un issue o un comentario de otra persona es un prompt ajeno.

## Decisión

- **Rama `agentes`.** Los agentes trabajan cada ticket en una rama `agent/issue-<n>` que sale de `agentes`, y abren el PR contra `agentes`. El orquestador lo une con `gh pr merge --auto --squash` cuando la CI está en verde. `agentes → main` lo une siempre Samuel. `agentes` se pone al día con `main` mediante un PR `main → agentes` con *merge commit*.
- **Orquestador en `tools/agentes/`.** Es un script de Node, sin dependencias nuevas, que Samuel lanza a mano (`lanzar.ps1`) en su cuenta de Windows: nada se lanza de forma automática (decisión suya, 15-12-2026). Trabaja un ticket a la vez con `claude -p --permission-mode bypassPermissions` hasta que no quedan o llega a un tope por cada vez que se lanza; una ventana horaria es opcional. Siempre corre desde un clon en `origin/main`.
- **Qué tickets coge.** Solo issues que creó Samuel y cuya etiqueta `ready-for-agent` puso él, sin bloqueadores abiertos, ni nativos ni escritos como `Blocked by #N`. Entre esos, el de número más bajo.
- **Cuándo un ticket está hecho.** Cuando su PR se une a `agentes`, el orquestador cierra el issue, porque `Closes #N` solo funciona contra la rama por defecto. «Cerrado» significa «en `agentes`», no «publicado».
- **Solo PR y CI del propio repositorio.** El orquestador descarta los PR de forks (`isCrossRepository`), lee la CI por el commit de cabeza del PR y solo arregla la CI de issues de confianza: el log entra en el prompt.
- **Cuándo un PR se une solo.** Solo si el agente terminó bien: sin `needs-human`, sin quedarse sin tiempo y con `result: success`. Además, el PR no puede tocar las rutas del harness de `classify.mjs`. En cualquier otro caso, el ticket pasa a `needs-human` y el PR espera a Samuel.
- **Cuatro capas protegen `main`**, y ninguna basta sola:
  1. **La puerta del push.** Con `SS_LINK_AGENTE=1`, `gate.mjs push` solo deja publicar en `refs/heads/agent/*` y falla cerrada. Con esa variable, la base de la revisión y de las comprobaciones es `origin/agentes`.
  2. **Las reglas `deny` de `.claude/settings.json`.** Bloquean unir PR (también por `gh api`), borrar o editar el repo, `gh secret`, tocar rulesets o protecciones de rama (`gh ruleset`, `gh api …rulesets…`), los push a `main` o a `agentes` (también como `refs/heads/…`) y poner `ready-for-agent`. Se ha comprobado que `claude -p` las respeta con `bypassPermissions`.
  3. **El orquestador.** Solo une `agent/issue-<n> → agentes` y `main → agentes`, siempre por PR y con CI.
  4. **Los rulesets de GitHub.** PR y CI obligatorios, y sin borrado ni force-push, en `main` y en `agentes`. Que `agentes` exija PR importa: las capas 1 y 2 viven en archivos que el agente puede editar en su worktree. Con la sesión de `gh` de Samuel, que es administrador del repositorio, el agente podría desactivar los rulesets: esta capa depende de la capa 2.
- **`tools/agentes/` es harness.** Cualquier cambio en esa carpeta lleva la revisión completa (`classify.mjs`).
- **La cuenta de Samuel, sin token.** El agente usa la sesión de `gh` y de Claude Code de esa cuenta: `gh` iniciado por navegador, sin token personal. Así no hay nada que instalar a mano: `instalar.ps1` no necesita administrador, y la parte de GitHub (rama `agentes`, etiquetas, unión automática y rulesets) la hizo un agente. Lo decidió Samuel el 15-12-2026, porque considera segura su cuenta.
- **El agente no carga la configuración personal de esa cuenta.** `claude` se lanza con `--setting-sources project,local` (ni los plugins, ni los hooks, ni los permisos del usuario) y `--strict-mcp-config` (ningún servidor MCP, tampoco los conectores de claude.ai como Gmail o Drive, que un prompt ajeno podría usar). Tampoco hereda el enlace con una sesión de Claude Code abierta (`agentEnv`): si lo heredara, pasaría sus peticiones de permiso a esa persona.

## Alternativas consideradas

- **Agentes en la nube (Sandcastle o similares).** No tienen Windows con el núcleo, Electron ni las ROMs, y sin eso no se puede probar en el juego.
- **Una cuenta de bot en GitHub.** Permitiría que GitHub los distinguiera, pero Samuel no quiere mantener otra cuenta. Lo cubren las cuatro capas.
- **Una cuenta de Windows aparte (`ss-agente`) con un token *fine-grained* limitado a `ss-link`.** Era el diseño inicial y aislaba más. Pero crear la cuenta pide administrador, y alguien tiene que entrar en ella para iniciar `gh` y Claude. Samuel prefiere su cuenta y no ejecutar pasos a mano.
- **PR de agente directamente contra `main`.** Cada unión publicaría la app, o haría falta que Samuel uniera PR uno a uno y los tickets encadenados no avanzarían solos.
- **Etiqueta `en-agentes` y cierre al llegar a `main`.** El estado de cada issue sería más fiel, pero hace falta una orden y una etiqueta más. Se prefirió la sencillez.
- **Una revisión extra del orquestador antes de unir.** No hace falta, porque la puerta del ADR 0034 ya es la que decide la calidad.
- **`claude -p` con una lista `--allowedTools` en lugar de `bypassPermissions`.** Es innecesario, porque las reglas `deny` se respetan.
- **`claude --bare`** para no cargar la configuración del usuario. Rechaza `bypassPermissions`.

## Consecuencias

- Los tickets avanzan solos cuando Samuel lanza a los agentes. Lo único que espera a Samuel es unir `main` y resolver lo que acaba en `needs-human` o en un PR que toca el harness.
- `gate.mjs` tiene un modo de agente: refs restringidas y base `origin/agentes`. Sin `SS_LINK_AGENTE`, nada cambia.
- Las reglas `deny` nuevas valen también en las sesiones de Samuel con Claude Code. Es coherente: unir también lo decide él.
- Un issue cerrado puede no estar publicado aún. Su comentario de cierre lo dice.
- Riesgos aceptados, que detalla el diseño:
  - si el agente se salta las cuatro capas, actúa como Samuel, y en su cuenta de Windows: alcanza todo lo que alcanza su sesión de `gh` (todos sus repositorios, con los ámbitos `repo`, `workflow` y `gist`) y sus archivos. Lo aceptó Samuel al elegir su cuenta;
  - con la cuenta de Samuel, los rulesets dependen de las reglas `deny`, y una lista de órdenes prohibidas nunca cubre todas las formas de hacer algo: un agente desviado a propósito podría encontrar otra y publicar en `main`, lo que publica la app. **Decisión humana (15-12-2026): Samuel lo acepta**;
  - las capas 1 y 2 viven en archivos que el agente puede editar en su worktree. Un agente desviado podría quitárselas y unir su propio PR con `gh api` en cuanto la CI esté en verde, saltándose las comprobaciones del orquestador. Para eso tendría que saltarse varias capas a propósito, y aun así haría falta la CI en verde. Se podría blindar con las reglas `deny` en la configuración gestionada de Claude Code (`C:\ProgramData\ClaudeCode\managed-settings.json`), pero valdría para todas las cuentas y proyectos del PC. **Decisión humana (15-12-2026): se acepta el riesgo** para no bloquear esas órdenes en las sesiones de Samuel;
  - en el PC se ejecutan tests del núcleo que la CI se salta, y pueden fallar de forma intermitente;
  - los límites de la suscripción;
  - los cortes de Windows;
  - el prompt no es una barrera perfecta contra los comentarios ajenos.
- La CI se ejecuta también en los push a `agentes`.
