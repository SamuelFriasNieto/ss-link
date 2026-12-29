# @ss-link/system-3ds

Sistema Nintendo 3DS (capa `system`, solo depende de `@ss-link/core`).

- `n3dsSystem`: extensiones `.3ds` y `.cci`, la región `main` y sus dos pantallas dentro de la imagen de 400×480. La táctil mide 320×240 y va centrada. Tiene joystick (`stick`, ADR 0076).
- **La memoria son zonas sueltas** (ADR 0074): `main` va de `0x00100000` a `0x40000000` y tiene huecos. Pide siempre un trozo: la región entera es null, y un trozo que toque un hueco, también.
- `readHeader`: el código es el de 4 letras del cartucho (`EK2A` de `CTR-P-EK2A`) y el título, el nombre en inglés del icono. Con una ROM cifrada **falla con un mensaje**, en el idioma que recibe (`src/texts/`), no da null.
- Los archivos de la ROM (`files.ts`), siempre a trozos, porque mide unos 2 GB: `romFiles` abre uno por su ruta (RomFS), `openGarc` uno de los de un paquete, `lz11` lo descomprime y `paletteBitmap` pinta una imagen con paleta. Lo que no cuadra es null.
- `modules.ts`: `loadedModules` da las piezas del programa (CRO) que el juego tiene cargadas, por su nombre, y `moduleSegment`, dónde está su código o sus datos. Dónde empieza la lista lo dice cada motor.
- `arm-finder.ts`: `ArmFinder` encuentra una función ARM por su huella (`fingerprint`: `eb......` deja libre a dónde salta) y lee sus saltos (`callAt`, también los indirectos de una pieza al programa) y sus constantes (`constantAt`). Una huella que no aparece exactamente una vez es null.
- `arm-asm.ts`: `assemble`, un ensamblador mínimo de ARM; con una instrucción que no conoce, falla. Si te hace falta una nueva, añádela con su test, comparada con un ensamblador de verdad. `callTo` y `jumpTo` dan los bytes de un salto.
- `code-hooks.ts`: `CodeHooks` mantiene unos saltos a código nuestro en un trozo del juego que puede irse, volver en otro sitio o venir de un estado guardado. Llama a `keep` en cada fotograma. Lo que hay en el juego (`game`) se calcula, no se lee: en un estado puede estar ya cambiado.
- `program.ts`: `programTails`, lo que sobra de la última página del código y de los datos del programa: unos cientos de bytes que nadie más toca.
- `game-call.ts`: `GameCaller` pide al juego que ejecute una función, con ocho datos enteros como mucho, y recoge lo que contesta. Se engancha a un `bl` del bucle principal, que da cada motor. `start` da false si hay otra a medias; mira `running` y `result` en cada fotograma. Un estado cargado puede perder la llamada: entonces no está pendiente y su resultado es null.
- `own-memory.ts`: `OwnMemory` consigue memoria solo nuestra, pidiéndosela a la consola desde el juego. Llama a `ready` en cada fotograma, antes de usarla: cargar un estado puede quitarla. La primera palabra es la marca.
- `heap.ts`: `largestFree`, el trozo libre más grande de uno de los montones de memoria del juego (los de la biblioteca de Nintendo), por su número.
- `camera.ts`: `project`, dónde cae un punto del mapa en la pantalla de arriba con la matriz del juego.
- `testing` tiene también `GappyMemory`, una memoria con huecos, `putModules` y `runArm`, el intérprete que ejecuta en los tests el código que se mete en un juego.
- `@ss-link/system-3ds/testing` hace cartuchos de mentira, también cifrados y con archivos dentro. Está escrito a partir de lo mismo que el lector: un error de los dos solo se ve con el juego (`tools/n3ds`).
- No sabe nada de juegos concretos. Nada de `node:*`, Electron ni DOM.
