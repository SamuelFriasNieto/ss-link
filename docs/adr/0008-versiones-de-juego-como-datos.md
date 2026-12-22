# 0008. Versiones de juego como datos e identificación en tres niveles

- Fecha: 2026-12-07
- Precisado por 0018: en HeartGold y SoulSilver, por prefijo también funciona la posición, sin datos de la versión.

## Contexto

Cada juego tiene varias versiones (idiomas, revisiones, hacks). LinkCable no escribe código por versión: las identifica por huella y aplica datos.

## Decisión

El código se escribe una vez por **motor** (juegos que comparten código fuente). Cada versión es un `versions/*.json` con huella SHA-1, código del juego, idioma y direcciones. Identificación en tres niveles: **exacta** (huella conocida); **por código completo** (p. ej. `IPGS` con otra huella: se usan esos datos como "no verificada" y cada lectura pasa una comprobación de cordura); **por prefijo** (p. ej. `IPG` de otra región: el motor se carga sin tabla y solo funcionan las capacidades genéricas). Los parches de código se localizan por patrones de bytes.

En DS, `pokemon-gen4` agrupa los juegos de cuarta generación. Separar sus motores duplicaría el código común que depende de la consola, porque la familia no puede depender de `system-nds` (ADR 0003).

## Alternativas consideradas

- **Código por versión**: duplica lógica y no escala.
- **Solo coincidencia exacta**: un hack o un volcado distinto quedaría sin nada.

## Consecuencias

Añadir una versión es añadir un JSON y registrarlo con una línea en `src/versions/index.ts` del motor (skill `/nuevo-juego`). Nunca se muestran datos basura con apariencia de buenos.
