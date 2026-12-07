# 0001. Arquitectura hexagonal

- Estado: Aceptado
- Fecha: 2026-12-07

## Contexto

ss-link va a crecer en juegos, consolas y funcionalidades, y debe poder correr en escritorio y, algún día, en el navegador. La fase 1 mezclaba lógica del juego, emulador e interfaz.

## Decisión

El núcleo y la lógica no tocan el mundo exterior. Todo lo externo (emulador, memoria, almacenamiento, red, interfaz y cualquier API exclusiva de una plataforma) entra por **puertos** (interfaces TypeScript definidas en `@ss-link/core` o en el plugin que los necesita) implementados por **adaptadores** intercambiables.

## Alternativas consideradas

- **Capas clásicas sin puertos**: la lógica acabaría dependiendo de Electron y del sistema de archivos.

## Consecuencias

La lógica se prueba sin emulador ni Electron. Cambiar de emulador o llevar la app a la web es escribir adaptadores, no rehacer la lógica. Cada dependencia externa nueva necesita un puerto.
