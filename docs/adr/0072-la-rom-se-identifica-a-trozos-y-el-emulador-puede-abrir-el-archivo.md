# 0072. La ROM se identifica a trozos y el emulador puede abrir el archivo

- Fecha: 2026-12-26

## Contexto

Una ROM de 3DS ocupa 2 GB (#403). La app leía cada ROM entera en memoria para identificarla y para cargarla, y con esa falla: 2 GiB justos ya pasan del límite de `readFile`. Aunque cupiera, serían 2 GB de memoria para sacar una huella y unos bytes de cabecera.

La huella tiene que seguir siendo el SHA-1 del archivo entero: reconoce las versiones (ADR 0008), une cada juego con su partida en la biblioteca y está ya guardada en `rom-library.json`.

## Decisión

**`identifyRom` recibe un `RomFile`**: un `RomReader` (ADR 0035) que además da su huella, `sha1()`. La calcula quien lee el archivo, no el núcleo, porque Web Crypto no admite trozos. En escritorio, `rom-file.ts` lee de 8 en 8 MB con `node:crypto`. `romBytes` da un `RomFile` de una ROM que ya está en memoria, para los tests y las herramientas.

**`SystemPlugin.readHeader` es asíncrono y recibe un `RomReader`**: lee solo la cabecera. Sin una que valga, no se calcula la huella.

**`Emulator.load` admite `null` en lugar de los bytes**: el emulador abre el archivo de la ruta por su cuenta. La app solo lee la ROM entera si la consola tiene `soundPacing`, cuyos cambios (`RomPatch`) se aplican sobre los bytes. Es el caso de la DS, que se carga como antes.

## Alternativas consideradas

- **Un SHA-1 en TypeScript en el núcleo:** valdría en todas las plataformas, pero es más código propio, y más lento que el nativo justo con los archivos más grandes.
- **Una huella parcial** (la cabecera y unos trozos): rápida, pero no distingue una ROM modificada de la original, y dejaría dos tipos de huella en la biblioteca.
- **Guardar la huella** con el tamaño y la fecha del archivo, para no recalcularla: no hace falta en un disco rápido (1,7 s con 2 GB, ya en la caché de Windows), y calcularla en cada carga protege la partida si el archivo cambia. Se puede añadir en la app sin tocar estos contratos, si en discos lentos molesta.
- **Que cada consola diga si necesita los bytes**, con un campo propio: hoy solo los necesita `soundPacing`, y su presencia ya lo dice.

## Consecuencias

- Identificar una ROM de 2 GB sube la memoria unos 10 MB.
- Una ROM de DS se lee dos veces al cargarla: a trozos para la huella y entera para el sonido. Son 0,1 s más con 128 MB. Si el archivo cambiara justo entre las dos lecturas, se cargaría una ROM distinta de la comprobada; antes eran los mismos bytes. Se acepta por improbable.
- Una consola con ROMs que no caben en memoria no puede tener `soundPacing` tal como es hoy.
- Quien ponga la app en la web (ADR 0007) tiene que dar un `sha1()` por trozos, por ejemplo con WebAssembly, o leer entera la ROM si cabe.
