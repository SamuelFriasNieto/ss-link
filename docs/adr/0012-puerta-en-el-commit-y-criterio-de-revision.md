# 0012. Puerta en el commit y criterio de revisión

- Estado: Aceptado
- Fecha: 2026-12-07

## Contexto

Cada desarrollo debe terminar con lint, tsc, build y tests en verde, y los cambios no minúsculos deben pasar una revisión con contexto limpio. El gancho `Stop` de Claude Code salta al final de cada turno (también al preguntar o con un test en rojo a propósito), así que no sirve como puerta.

## Decisión

- **La puerta es el commit, en el `pre-commit` de git** (instalado con `pnpm install`): ejecuta lint (con reglas de capas), typecheck, tests y build de lo afectado y bloquea si algo falla. Cuando el commit lo hace Claude Code (`CLAUDECODE=1`) además exige la revisión; cuando lo hace una persona, solo comprueba. Es el único punto que ve el índice real (`git add -A && git commit`, `commit -a`) y que salta igual desde Bash que desde PowerShell; por eso no se usa un gancho `PreToolUse` sobre el comando.
- **Criterio de revisión**: sin revisión si solo cambian docs/comentarios, formato, erratas, versiones de dependencias sin código, o menos de ~20 líneas de código que no toquen ningún contrato. Siempre con revisión si toca puertos o capacidades del núcleo, formatos de red, reglas de capas o crea un paquete.
- Se mide **lo acumulado desde la última revisión de la rama**. Tras una revisión con hallazgos, cualquier arreglo necesita la ronda siguiente, sea del tamaño que sea. Si hace falta y no hay informe del `revisor` para el estado exacto (huella `git write-tree`), el commit se bloquea. Máximo dos rondas; después decide el humano.
- Los informes son locales, **una carpeta por rama** (`.claude/reviews/<rama>/`); su resumen va en la descripción del PR. Sin revisión antes del PR.

## Alternativas consideradas

- **Gancho `PreToolUse` sobre el comando `git commit`** (primera versión): se lo saltaban los commits desde PowerShell o escritos de otra forma, y con `git add -A && git commit` medía el índice anterior al `add`. Lo encontró la primera revisión real del harness.
- **Bloquear en `Stop`**: haría imposible conversar con el agente.
- **Revisar también antes de cada PR**: el usuario lo descartó; basta la revisión por cambio.

## Consecuencias

Nadie commitea código roto desde Claude Code. La integración continua repite las comprobaciones y es la que decide si un PR se une.
