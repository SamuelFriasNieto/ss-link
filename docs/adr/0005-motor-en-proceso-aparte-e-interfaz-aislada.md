# 0005. Motor en proceso aparte e interfaz aislada

- Fecha: 2026-12-07
- Precisado por 0013: en escritorio, la ventana lleva además la conexión con el servidor de salas y pasa al motor lo que llega.
- Precisado por 0081: la app va a pasar a Tauri, con el motor en Rust. Mientras se publique la de Electron, esto sigue valiendo.

## Contexto

En la fase 1 todo corría en la ventana con Node activado: un plugin pesado congela la interfaz y un fallo en la interfaz da acceso total al equipo.

## Decisión

En escritorio, el emulador, el núcleo y la lógica de los plugins corren en un `utilityProcess` de Electron. La ventana (React) corre con `contextIsolation` y sin Node, y se comunica con el motor solo por mensajes (fotogramas, sonido, entrada, eventos y canales de plugins). Cada ROM cargada arranca un proceso de motor nuevo.

## Alternativas consideradas

- **Todo en la ventana**: simple, pero inseguro y propenso a bloqueos.
- **Motor en el proceso principal**: bloquea los eventos de la ventana.

## Consecuencias

Misma forma que la futura versión web (Web Worker + página). Cada plugin con interfaz tiene dos partes (`logic` y `ui`) unidas por un canal tipado. Hay que mantener la capa de mensajes.
