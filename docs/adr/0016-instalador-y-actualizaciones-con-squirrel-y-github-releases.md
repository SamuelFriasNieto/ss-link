# 0016. Instalador y actualizaciones con Squirrel y GitHub Releases

- Fecha: 2026-12-12
- Precisado por 0017: release-please mantiene un PR de versión; al unirlo crea la etiqueta y el borrador, y la publicación sube el instalador y lo publica, sin pasos a mano.
- Precisado por 0032: el núcleo fijado puede ser uno propio, compilado y publicado desde este repositorio.
- Precisado por 0081: todo esto es de Windows. En macOS la app se empaqueta en un `.dmg`, sin publicarla ni actualizaciones, y los núcleos se compilan en cada Mac.

## Contexto

Los amigos del usuario tienen que poder jugar sin Node, pnpm ni el código, y van a salir versiones nuevas a menudo. La app, además, solo funcionaba dentro del repositorio, se podía abrir dos veces con la misma partida y usaba un núcleo distinto según el día en que se descargara.

## Decisión

- **Squirrel.Windows** (elección del usuario), con el `autoUpdater` de Electron.
  - Se instala por usuario, sin permisos de administrador, en `%LOCALAPPDATA%\sslink`. Las partidas siguen en `%APPDATA%\ss-link`, que ni instalar, ni actualizar, ni desinstalar tocan.
  - La versión nueva se descarga en segundo plano y se usa al reiniciar o la próxima vez que se abre la app. La app nunca se reinicia sola.
- **GitHub Releases como origen**, directamente: `…/releases/latest/download`. Los borradores no cuentan, así que una versión no llega a nadie hasta que una persona la publica.
- **Empaquetado propio** (`apps/desktop/scripts/installer.mjs`) con `@electron/packager` y `electron-winstaller`. El script parte de una carpeta que solo lleva lo necesario, y antes de crear el instalador comprueba que no van ROMs, partidas ni BIOS, que la app carga el núcleo y que abre su ventana.
- **La identidad es fija:** `sslink` (paquete) y `ss-link` (nombre, ejecutable y carpeta de datos), en `src/build/product.ts`. La variante de prueba (`--test`) usa otra, para ensayar sin tocar la app ni las partidas de verdad.
- **Una copia por carpeta de datos** (`requestSingleInstanceLock`). Los avisos de Squirrel se atienden antes de pedir el bloqueo, porque Squirrel lanza la versión nueva con la vieja aún abierta.
- **La versión publicada no admite un servidor de salas local:** ni en la CSP ni con `--rooms-url`. Precisa el ADR 0014.
- **Los núcleos van fijados** por versión y huella SHA-256 (`tools/core/pinned-core.mjs`): el melonDS DS propio (ADR 0032), el de 3DS (ADR 0073) y el de GBA (ADR 0080). Son los mismos para los desarrolladores, la integración continua y el instalador, que lleva los tres: el de 3DS lo sube de 160 a 174 MB, y el de GBA no llega a sumar 1.
- **Sin firma digital** por ahora.

La lógica de actualización vive en el proceso principal de la app y no es un puerto del núcleo: ningún plugin la necesita, y una versión web no la tendría.

## Alternativas consideradas

- **electron-builder + electron-updater:** más control sobre cuándo se descarga, a cambio de más pasos en cada versión y una librería dentro de la app. Con versiones frecuentes, al usuario le compensa Squirrel.
- **Electron Forge:** obliga a cambiar cómo instala pnpm las dependencias de todo el repositorio (`node-linker=hoisted`). Aquí solo hay que copiar una, `koffi`.
- **`update.electronjs.org`:** hace lo mismo con un servicio intermedio que no aporta nada, porque GitHub ya sirve los archivos. Es el repuesto si la dirección directa dejara de valer.
- **Seguir con el núcleo «más reciente» de cada día:** dos instaladores de la misma versión podrían llevar núcleos distintos, y no se podría decir qué código fuente le corresponde a cada uno, como pide la GPL.

## Consecuencias

- Publicar es unir el PR de versión de release-please (ADR 0017).
- `id`, `name` y `feedUrl` no se pueden cambiar: las apps instaladas dejarían de actualizarse.
- Sin firma, Windows avisa en la primera instalación y, con el *Control inteligente de aplicaciones* activado, puede bloquearla. Las actualizaciones se fían de la cuenta de GitHub: quien la controle puede mandar código a los amigos.
- Al desinstalar, Squirrel deja unos 4 MB suyos y, a veces, el ejecutable (250 MB) si Windows aún lo tiene cogido. Se asume: borrarlos después exige dejar un proceso oculto en marcha, que bloqueó la desinstalación en las pruebas y que un antivirus vería con malos ojos en una app sin firma. Volver a instalar los limpia.
- Cambiar de núcleo es un cambio explícito, que se prueba con una copia de una partida real.
- Dependencias de desarrollo nuevas: `@electron/packager`, `@electron/asar` y `electron-winstaller`. Nada nuevo dentro de la app.
