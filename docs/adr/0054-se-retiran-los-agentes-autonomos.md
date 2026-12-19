# 0054. Se retiran los agentes autónomos

- Fecha: 2026-12-19

## Contexto

Los ADR 0045 y 0046 (borrados; están en el historial de git) crearon un orquestador en `tools/agentes/`. Trabajaba solo los issues `ready-for-agent` con Claude o Codex, contra la rama `agentes`. No se usa: los issues se hacen en sesiones con una persona delante (`/trabajar-issue`). Mantenerlo tiene coste. Las reglas de `CLAUDE.md` para el modo autónomo, el modo de la puerta y sus tests, y las referencias en la skill se leen en cada sesión y en cada revisión completa.

## Decisión

Se borran `tools/agentes/`, sus diseños en `docs/superpowers/specs/` y la orden `agentes` de `@ss-link/tools`. La puerta (`tools/harness/gate.mjs`) pierde el modo `SS_LINK_AGENTE=1`: ya no restringe las ramas `agent/*` y siempre mide la revisión desde `origin/main`. `CLAUDE.md` pierde el apartado «Trabajo autónomo». La CI deja de ejecutarse en las ramas de los agentes: corre en los PR y en los push a `main`. Se quitan las reglas `deny` de la rama `agentes`. Se mantienen las que impiden unir PR, publicar en `main`, cambiar los rulesets o poner `ready-for-agent`, porque protegen también las sesiones con una persona.

La etiqueta `ready-for-agent` sigue marcando los issues listos para `/trabajar-issue`, y solo la pone el propietario.

## Alternativas consideradas

- **Dejarlo sin usar**: seguiría costando contexto en cada sesión y revisión, y obligando a mantener tests de un modo que nadie ejecuta.

## Consecuencias

- Menos reglas que leer en cada sesión y menos harness que revisar.
- Volver a tener agentes autónomos exige otro diseño. El código queda en el historial de git (ADR 0045 y 0046).
- Lo que se creó fuera del repositorio solo para el orquestador lo retira el propietario: la rama `agentes` y su ruleset en GitHub, la etiqueta `agente-trabajando`, y en `C:\ss-agente` el clon, los registros y las carpetas de trabajo. Se queda `C:\ss-agente\recursos`: `/trabajar-issue` saca de ahí las ROMs y las partidas para probar con el juego. También se queda la etiqueta `needs-human`, que sirve para marcar un issue que espera una decisión del propietario.
