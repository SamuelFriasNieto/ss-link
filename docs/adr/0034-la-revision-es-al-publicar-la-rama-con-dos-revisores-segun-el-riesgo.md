# 0034. La revisión es al publicar la rama, con dos revisores según el riesgo

- Fecha: 2026-12-13

## Contexto

Antes, cada commit de Claude Code con 20 líneas de código o más desde la última revisión pedía el `revisor` (Opus, sin contexto). Al medir las sesiones guardadas salieron 59 revisiones, de unos 5 minutos cada una y con 20–120 llamadas a herramientas. Son el 18 % del tiempo activo de las sesiones, con hasta 9 revisiones en una sola. Cerca del 35 % de los informes bloqueaban, y cada arreglo pedía otra revisión completa aunque fueran 5 líneas que el propio informe ya dictaba. Además, el gancho `Stop` pasaba lint y typecheck al final de cada turno con cambios pendientes (unos 13 s). Las comprobaciones del commit, en cambio, tardan unos 30 s y no son el problema. Los hallazgos de las revisiones sí eran fallos reales, así que se trata de revisar menos veces y más barato, no de dejar de revisar.

## Decisión

- **El commit comprueba lo rápido.** El `pre-commit` de git (`gate.mjs git-hook`) ejecuta format:check, lint y typecheck, igual para Claude Code que para una persona, y sigue bloqueando a Claude Code si hay cambios en disco fuera del índice. Las comprobaciones se lanzan sin las variables `GIT_*` del gancho: en un worktree apuntan al repositorio real, y los tests que crean repositorios temporales llegaron a escribir en su configuración y su índice.
- **El commit formatea lo que lleva.** Antes de comprobar, el `pre-commit` pasa oxfmt por los archivos del commit y los vuelve a añadir. Va después de mirar si hay cambios fuera del índice, y los archivos que los tienen no se tocan: así nunca mete en el commit algo que no iba en él. Si lo añadido de uno de esos está sin formatear, bloquea, porque `format:check` solo ve el disco. Con `git commit <archivo>` solo comprueba, porque git confirma un índice temporal y el de verdad se quedaría sin lo formateado. La CI y `pnpm ready` comprueban el formato, pero no cambian archivos.
- **Los tests y el build son al publicar.** El `pre-push` de git (`gate.mjs push`) ejecuta format:check, lint, typecheck, tests y build del repositorio entero, sin repetir lo que ya pasó con los mismos archivos (ADR 0004), también para una persona. Repite format:check, lint y typecheck porque un `rebase` no pasa por el `pre-commit`. Corren sobre el disco: si lo que se publica no es lo que hay en él, bloquea a Claude Code y avisa a una persona.
- **La revisión es al publicar, después de los tests.** Con Claude Code (`CLAUDECODE=1`), el mismo gancho mide lo acumulado desde la última revisión de la rama hasta el commit que se publica. Si hace falta revisión y no hay informe para ese árbol (`<sha>^{tree}`), bloquea el push. Normalmente esto ocurre una vez por rama, antes de abrir el PR. Borrar ramas y publicar etiquetas no pide nada.
- **Dos revisores según el riesgo** (`classify.mjs`):
  - `revisor` (completo, Opus): contratos (`packages/core/src/`, `capabilities.ts` y `wire/` de una familia, los demás formatos de red —protocolo de sala, `wire.ts` de una funcionalidad, chat—, el adaptador `storage-*` que escribe la partida guardada, paquetes nuevos) y el propio harness, aunque sea una línea.
  - `revisor-ligero` (Sonnet, sin arrancar la app ni el núcleo): el resto del código desde 20 líneas.
  - Sin revisión: menos de 20 líneas de código, y los cambios solo de interfaz (componentes `.tsx` y estilos, no la lógica de la ventana) de menos de 80 líneas, que se ven al probar la app.
- **Rondas de arreglos baratas.** Tras un informe con hallazgos, cualquier arreglo se revisa, pero con el `revisor-ligero`, que solo comprueba que cada hallazgo está resuelto y tiene test. Si el arreglo toca un contrato o el harness, se encarga el completo. Se mantienen el máximo de dos rondas y la decisión humana: para aceptar los hallazgos pendientes, la persona edita el último informe (`blocking: false` y una nota `Decisión humana: …`).
- **Cada informe dice qué revisor lo escribió** (`level: completo | ligero`). Un informe ligero no vale donde hace falta el completo, ni como punto de partida para medir los commits siguientes. Los informes anteriores, sin ese campo, cuentan como completos.
- **Sin gancho `Stop`.** El commit y el push ya lo comprueban.
- **Carril rápido de diseño.** Si un cambio no toca contratos ni el harness y cabe en una sesión, el diseño se acuerda en la conversación, sin documento ni plan.

## Alternativas consideradas

- **Que el commit solo avise de lo que está sin formatear**: obliga a repetirlo por algo que la máquina arregla sola.
- **Los tests y el build en cada commit**: así fue al principio. Los PR se unen con squash y los commits intermedios no llegan a `main`, así que cada uno pagaba unos tests que solo importan al publicar.
- **Mantener la revisión por commit y solo subir el umbral**: seguiría habiendo varias revisiones por rama y una completa por cada ronda de arreglos.
- **Revisar al abrir el PR desde la CI**: la CI no tiene Claude Code. Además, el agente se enteraría tarde, con el PR ya abierto.
- **Un solo revisor con el modelo como parámetro**: la puerta no puede comprobar qué modelo se usó. Dos agentes con plantillas distintas dejan constancia en el informe.

## Consecuencias

Una rama corriente pasa por una revisión ligera al publicarse en vez de por varias completas, y los commits intermedios son baratos. A cambio, un fallo se descubre más tarde, al publicar y no al commitear, y un commit intermedio puede tener tests en rojo. Los arreglos acaban en commits nuevos de la misma rama, lo que encaja con unir los PR por squash o merge. Límite conocido: la puerta que se ejecuta es la del árbol de trabajo, y un `git push --no-verify` se la salta, igual que `--no-verify` en el commit. Ambos están prohibidos en `CLAUDE.md` y en los permisos.
