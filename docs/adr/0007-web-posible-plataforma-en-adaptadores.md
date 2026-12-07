# 0007. Web posible: lo de plataforma, en adaptadores

- Estado: Aceptado
- Fecha: 2026-12-07

## Contexto

Quizá algún día haya versión web, pero no queremos renunciar a nada exclusivo del escritorio.

## Decisión

Lo exclusivo de una plataforma se usa siempre a través de un puerto. Los puertos pueden no existir en una plataforma: el núcleo lo trata como una capacidad que falta y la funcionalidad que lo necesita aparece como no disponible ("solo escritorio"). Una funcionalidad puede definir su propio puerto y traer su adaptador de escritorio en una entrada `src/desktop/`, la única parte de una funcionalidad que puede usar Node o Electron.

## Alternativas consideradas

- **Prohibir lo exclusivo de escritorio**: limita sin necesidad.
- **Ignorar la web**: rehacerlo después sería caro.

## Consecuencias

La versión web será escribir adaptadores web. Las funcionalidades de solo escritorio degradan con un motivo en lugar de fallar.
