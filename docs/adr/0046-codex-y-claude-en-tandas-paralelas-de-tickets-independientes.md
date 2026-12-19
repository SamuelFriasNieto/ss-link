# 0046. Codex y Claude en tandas paralelas de tickets independientes

- Estado: Sustituido por 0050
- Fecha: 2026-12-18

## Contexto

El ADR 0045 reserva la publicación a una persona y permite integrar tickets contra la rama agentes. Hay trabajo independiente y queremos usar también la suscripción de Codex en el PC de pruebas.

## Decisión

Se conservan las decisiones de 0045 sobre la cuenta, el arranque manual, la confianza, las ramas, los ganchos, la CI y la recuperación. Cambia la ejecución. Se elige Claude o Codex por lanzamiento. Un proceso coordina tandas con límite configurable, dependencias, rutas y grupos de exclusión. Los arreglos de CI se ejecutan solos.

Claude conserva su ejecutor. Codex trabaja en una sesión efímera en el worktree. El orquestador proporciona el contexto de GitHub, hace commit y push con los ganchos habituales y publica el PR. Cuando la puerta lo pide, un proceso independiente de Codex lee el cambio y devuelve el informe. El orquestador valida sus identificadores y lo guarda. Codex no interpreta las reglas de Claude de forma nativa y recibe instrucciones de leerlas. Se usa el aislamiento de escritura y red del CLI y se desactivan los conectores personales.

## Alternativas consideradas

- Lanzar varios orquestadores haría que la recuperación de uno eliminase el trabajo de otro.
- Conceder acceso irrestricto a Codex dejaría la cuenta de GitHub en manos del agente.

## Consecuencias

El valor inicial sigue siendo un proceso de Claude. El paralelismo consume más memoria y cuota. Las rutas previstas se declaran y los solapamientos detectados al publicar se derivan a una persona. GitHub decide cuándo integra cada PR con su CI. La cuenta y la máquina siguen siendo compartidas y los tests del commit se ejecutan en el PC con los permisos habituales.

Diseño en `docs/superpowers/specs/2026-12-18-codex-paralelo-design.md` (borrado por el ADR 0050; está en el historial de git).
