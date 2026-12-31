# 0011. Harness de IA propio en el repositorio

- Fecha: 2026-12-07

## Contexto

Todos los colaboradores trabajan con Claude Code y deben seguir el mismo método sin depender de acordarse.

## Decisión

El harness vive en el repositorio: `CLAUDE.md` (y uno por paquete), ganchos en `.claude/settings.json` y `tools/harness/`, el agente `revisor`, skills de proyecto (`/adr`, `/crear-issue`, `/nueva-funcionalidad`, `/nuevo-juego`, `/revisar-pr-externo`, `/trabajar-issue`), ADRs en `docs/adr/` e integración continua en GitHub. No depende de plugins externos de Claude Code.

## Alternativas consideradas

- **Apoyarse en el plugin superpowers**: dependencia de un plugin ajeno que cambia por su cuenta y proceso pesado para tareas pequeñas.
- **Solo un `CLAUDE.md`**: no garantiza el "siempre".

## Consecuencias

Quien clona el repositorio tiene el harness. El equipo lo mantiene.
