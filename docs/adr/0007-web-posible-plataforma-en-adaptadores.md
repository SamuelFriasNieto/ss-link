# 0007. Web posible: lo de plataforma, en adaptadores

- Estado: Aceptado
- Fecha: 2026-12-07

## Contexto

Quizá algún día haya versión web, pero no queremos renunciar a nada exclusivo del escritorio.

## Decisión

Lo exclusivo de una plataforma se usa siempre a través de un puerto. Los puertos pueden no existir en una plataforma: una funcionalidad declara los que necesita en `requiresPorts` y, si falta alguno, aparece como no disponible ("solo escritorio") con el motivo. Una funcionalidad puede definir su propio puerto y traer su adaptador de escritorio en una entrada `src/desktop/`, la única parte de una funcionalidad que puede usar Node o Electron.

## Alternativas consideradas

- **Prohibir lo exclusivo de escritorio**: limita sin necesidad.
- **Ignorar la web**: rehacerlo después sería caro.

## Consecuencias

La versión web será escribir adaptadores web. Las funcionalidades de solo escritorio degradan con un motivo en lugar de fallar.
