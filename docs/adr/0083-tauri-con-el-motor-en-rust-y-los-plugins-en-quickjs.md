# 0083. Tauri con el motor en Rust y los plugins en QuickJS

- Fecha: 2026-12-30

## Contexto

Queremos jugar también en Android y en Linux. Electron no existe para Android, y el anfitrión del emulador (`adapter-libretro-desktop`) solo funciona en Windows: carga el núcleo con koffi y pone la hora con `msvcrt.dll`. Además, el instalador de la 0.15.0 ocupa 175 MB.

El prototipo de `apps/desktop/prototype-tauri` (#544) mueve el motor a Rust sin cambiar los plugins ni la ventana. En Windows se ha jugado con él a Pokémon Blanco y a Pokémon X. En un móvil Android, sin ventana, Blanco va a 1×. En Linux, el motor aguanta 1× y 5×, y la ventana solo se ha visto en una pantalla virtual.

## Decisión

La app pasa a **Tauri**, con una sola base para Windows, Linux y Android.

- **Rust pone el mecanismo:** carga el núcleo libretro, y lleva la memoria del juego, el disco, la imagen, el sonido y el canal con la ventana. No sabe nada de Pokémon ni de ninguna consola.
- **TypeScript pone las reglas:** `EngineHost`, los motores y las funcionalidades son los mismos archivos que en Electron. Corren en **QuickJS** (`rquickjs`), dentro del proceso de Rust y en el hilo del emulador, así que leer la memoria del juego sigue siendo una llamada normal.
- **El proceso principal también es el mismo** (`src/main/main.ts`): biblioteca, carátulas, cambio de juego y cierre. Corre en otro QuickJS, y `quickjs/electron.ts` hace de Electron. En el ordenador, cada juego va en su propio proceso (ADR 0005); en Android, un proceso de la app por juego.
- **La frontera es pequeña.** Los plugins usan solo los puertos del núcleo, nunca las funciones de Rust (`native`), que solo conoce `quickjs/`. Las imágenes van de Rust a la ventana sin pasar por JavaScript.
- **Algo pasa de TypeScript a Rust solo si una medida lo pide.**
- **La ventana (React) habla con el motor por un WebSocket** que solo escucha en el propio equipo y pide una clave nueva en cada arranque: cualquier página web puede intentar conectarse a un puerto local.

**Las pruebas con el juego real corren en el motor de Rust,** y solo en él: `pnpm ready` y las herramientas de `tools/` que abren un juego van dentro de QuickJS, con lo mismo que usan los plugins (`tools/rust`). Node reparte el trabajo y hace las cuentas largas. `app` y `coop` abren la ventana de Tauri. Así se prueba lo que se va a publicar, y al quitar Electron no hay que rehacer las pruebas.

**Electron se sigue publicando** hasta que la app de Tauri tenga instalador y sepa actualizar a quien ya tiene ss-link, sin perder partidas. Hasta entonces valen los ADR 0005 y 0016.

## Alternativas consideradas

- **Seguir en Electron:** en Windows, cambiar no hace el juego más fluido. Pero deja fuera Android, y Linux pediría otro anfitrión igualmente.
- **Probar también en Electron, o una sala con un motor de cada:** dobla el tiempo de las pruebas para algo que se va a quitar.
- **Tauri con el motor en Bun o en Node, en otro proceso:** es lo que menos código cambia, y se midió. A 1×, uno de cada cien fotogramas llega con 29,7 ms o más de separación, frente a 18,6 con Rust. Gasta más memoria (1395 MB frente a 1272), y en Android es difícil llevar otro proceso.
- **Los plugins también en Rust o en WASM:** habría que reescribir unas 42 000 líneas y tener los tipos en dos lenguajes. A 5×, TypeScript gasta unos 40 ms de cada segundo, y el emulador, entre 600 y 670.
- **V8 dentro de Rust:** es más rápido con cálculos largos, pero suma decenas de MB y es difícil de compilar para Android. No se ha medido dentro de Rust. Es el recambio si QuickJS se queda corto.
- **El motor dentro de la ventana:** los plugins leen la memoria del juego sin esperar. Desde la ventana habría que esperar cada lectura, y cambiarían los puertos del núcleo.

## Consecuencias

- **Medido en Windows, frente a Electron:** con Blanco, un 13 % menos de memoria (1272 MB frente a 1458). Con X, un 9 % menos (2034 frente a 2223), pero a 5× gasta más procesador (0,81 núcleos frente a 0,61), y no sabemos por qué. El ejecutable ocupa 6,8 MB sin los núcleos.
- **QuickJS cuesta algo más que V8:** a 1×, 37 ms de cada segundo frente a 35, y a 5×, 42 frente a 31. Con un plugin que calcule mucho la diferencia será mayor.
- **Un plugin lento frena el juego,** porque comparte hilo con el emulador.
- **QuickJS no trae Node.** Lo que el motor use de Node o de koffi hay que darlo en `quickjs/`. Fijar la hora del juego en DS y GBA (ADR 0026) lo hace `clock.rs`: en Windows, con las variables de `msvcrt.dll`, como en Electron; en otro sistema, cambiando `TZ` mientras corre el núcleo.
- **Dibujar la DS a más resolución (ADR 0070) solo funciona en Windows, como en Electron:** la ventana oculta de OpenGL es suya (`gl.rs`). En otro sistema el juego va a la de la consola.
- **Las pruebas con el juego ya no comprueban el anfitrión de Electron,** aunque es el que se publica hoy. Le quedan los tests de `adapter-libretro-desktop`, que pasan con los dos anfitriones.
- **Para probar con el juego hay que compilar Rust** (`docs/herramientas.md`, «El motor de Rust»).
- **Hay código en Rust que mantener,** con su compilación y sus tests. `tauri.yml` los corre en Windows y en Linux.
- **Cada plataforma necesita sus núcleos.** El de 3DS para Android se compila con su propia receta (ADR 0073) y aún no se publica.
- **En Android, el móvil probado sin ventana da entre 3,5× y 4× cuando se pide 5×.** Con la ventana, un móvil con Snapdragon 695 y Android 14 aguanta 2× con Blanco. No trae ADPF, y Android pasa el motor a ratos a los núcleos lentos: por eso `pace.rs` lo deja en los rápidos. A 2×, en un combate, las imágenes tarde bajan de 654 a 24 por minuto, y en el arranque, a 1×, de 30 a 11.
- Antes de publicarla faltan el instalador, las actualizaciones y las partidas de quien viene de Electron, y probar la ventana en un Linux con pantalla y en más móviles.
