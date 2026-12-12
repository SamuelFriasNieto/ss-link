# Instalador para Windows y actualizaciones (diseño)

- Fecha: 2026-12-12
- Estado: aprobado (2026-12-12)
- Parte de: `main` con el PR #3 integrado (fase 2, red y salas)

## Intención

Los amigos del usuario tienen que poder jugar sin Node, pnpm ni el código: bajan un archivo, lo abren y juegan. Después van a salir versiones nuevas **bastante a menudo**, así que ponerse al día tiene que costar casi nada, tanto a ellos como a quien publica.

Lo que pidió el usuario:

- un instalador para Windows, para amigos;
- que la app no se pueda abrir dos veces;
- que avise cuando haya una versión nueva y que actualizar sea fácil.

## Objetivos

1. Un único `.exe` que instala la app con el núcleo del emulador dentro, sin permisos de administrador, y la deja en el escritorio y en el menú Inicio.
2. La app descarga sola las versiones nuevas, avisa cuando están listas y las aplica al reiniciar o la próxima vez que se abre.
3. Una sola copia abierta por carpeta de datos. El segundo intento trae al frente la ventana que ya está abierta.
4. Publicar una versión es subir una etiqueta y pulsar un botón en GitHub.

### Cómo sabremos que funciona

- En un Windows sin Node ni el repositorio, se instala, se abre, carga una ROM y entra en una sala.
- Con una versión instalada y otra más nueva publicada, aparece el aviso, **Reiniciar ahora** abre la nueva y la partida guardada sigue ahí, byte a byte igual.
- Sin pulsar nada, al cerrar y volver a abrir la app ya es la nueva.
- Quien se salta varias versiones llega a la última de una vez.
- Sin internet, o con GitHub caído, la app abre y funciona igual, sin errores a la vista.
- Desinstalar quita la app y los accesos directos, y deja las partidas.

## Fuera de alcance

- **Firma digital.** Es de pago o exige solicitarla. Más adelante se puede pedir una gratuita para proyectos de código abierto.
- macOS, Linux, Windows ARM y la versión web.
- Canales de prueba (beta), volver a una versión anterior desde la app e instalar para todos los usuarios del PC.
- Elegir carpeta u opciones al instalar: Squirrel no tiene asistente.
- Asociar los archivos `.nds` con la app.

## Lo que sería un fracaso aunque funcione

- Que instalar, actualizar o desinstalar toque `%APPDATA%\ss-link` (partidas y ajustes).
- Que la app se reinicie sola, robe el foco o tape el juego mientras alguien juega.
- Que una tecla del juego (Enter es Start) pulse un botón del aviso sin querer.
- Que una versión rota llegue a los amigos sin que nadie la haya abierto antes.
- Que el paquete lleve una ROM, una partida o una BIOS.

## Enfoques considerados

- **Squirrel.Windows, el sistema propio de Electron (elegido por el usuario).** Descarga en segundo plano e instala la versión nueva al lado de la que está en uso. Con versiones frecuentes es lo que menos molesta: se aplica sola al volver a abrir. En contra: no hay asistente de instalación ni barra de progreso de la descarga.
- **electron-builder + electron-updater.** El usuario pulsa «Actualizar» y entonces descarga e instala. Da más control, a cambio de más pasos en cada versión y una librería dentro de la app.
- **Aviso propio con enlace a la descarga.** Sin dependencias, pero hay que reinstalar a mano cada vez.

## Lo que verá un amigo

**Primera vez.** Abre el enlace de la última versión en GitHub, baja `ss-link-Setup.exe` y lo abre. Windows avisa de que no conoce al editor: **Más información → Ejecutar de todas formas**. Sale una animación breve y la app se abre.

En los PC con el *Control inteligente de aplicaciones* de Windows 11 activado, Windows puede bloquear una app sin firma sin ofrecer esa opción. El README lo explica.

**Cuando hay versión nueva.** La app la descarga sin decir nada y, cuando está lista, muestra una franja bajo la cabecera:

```
┌ Cargar ROM  Última ROM   C:\…\SoulSilver.nds ───────────────────────┐
│ La versión 0.4.0 está lista. Se usará la próxima vez que abras la   │
│ app.                     [Novedades]  [Ahora no]  [Reiniciar ahora] │
├─────────────────────────────────────────────────────────────────────┤
```

- **Novedades** abre en el navegador la página de esa versión en GitHub.
- **Ahora no** quita la franja hasta la próxima vez que se abra la app.
- **Reiniciar ahora** hace lo mismo que cerrar la ventana (el motor guarda la partida y para) y abre la versión nueva. Con un juego cargado, antes pide confirmación: «Se cerrará el juego. Lo que no hayas guardado dentro del juego se pierde.»

## Diseño

### Empaquetado

- Un script de `apps/desktop` prepara una carpeta limpia con `dist/`, un `package.json` mínimo y la única dependencia que no va en el paquete de esbuild (`koffi` y su binario `win32-x64`). Encima van `@electron/packager` y `electron-winstaller`, como dependencias de desarrollo.
- No se usa Electron Forge: pide cambiar cómo instala pnpm las dependencias de todo el repositorio, y aquí solo hace falta copiar una.
- El núcleo va fuera del `.asar`, en los recursos de la app. La app lo busca ahí si está instalada, y en `cores/` si corre desde el repositorio.
- **Identidad, que ya no cambia nunca** (si cambia, las actualizaciones dejan de llegar): paquete `sslink`, ejecutable `ss-link.exe`.
- Icono: el caramelo raro que eligió el usuario (`F:\Descargas\Caramelo_raro_29.webp`, 360×356 con fondo transparente). Se centra en un cuadrado y se convierte a `.ico` con los tamaños de Windows (16 a 256). Va en el instalador, la app, los accesos directos y la lista de programas instalados. Es un dibujo de Pokémon y el repositorio es público (avisado al usuario): si diera problemas, cambiarlo es sustituir un archivo.
- **Compilación de prueba:** el mismo script genera una variante con otro nombre, otra identidad, otra carpeta de datos y otro origen de actualizaciones (un servidor local). Así se prueba instalar y actualizar en el PC del usuario sin tocar su app ni su partida.

### Compilación publicada y de desarrollo

Una sola marca de compilación decide lo que cambia en la versión publicada:

- la CSP deja conectar solo con el servidor de salas publicado, sin los locales (pendiente anotado en `apps/desktop/CLAUDE.md`);
- `--rooms-url` se ignora, porque la CSP bloquearía ese servidor;
- se comprueban actualizaciones. En desarrollo, nunca.

Las demás opciones (`--rom`, `--data-dir`…) siguen: sirven para probar la app instalada con una copia de la partida.

### Arranque del proceso principal

El orden importa:

1. **Avisos de Squirrel** (`--squirrel-install`, `-updated`, `-obsolete`, `-uninstall`): crear o quitar los accesos directos y salir. Van antes que nada, porque Squirrel lanza la versión nueva mientras la vieja sigue abierta.
2. `--data-dir`.
3. **Instancia única** (`requestSingleInstanceLock`). Si ya hay otra, sale sin abrir ventana ni motor, y la primera se restaura y se pone al frente.
4. La ventana, como hoy.

El bloqueo va por carpeta de datos. La app instalada y la del repositorio comparten `%APPDATA%\ss-link`, así que tampoco pueden estar abiertas a la vez: es lo que protege la partida. Dos instancias con distinto `--data-dir` siguen funcionando, como pide el README para probar las salas.

### Actualizaciones

- Origen: `https://github.com/SamuelFriasNieto/ss-link/releases/latest/download`, con el `autoUpdater` de Electron. Se fija al compilar; no hay opción para cambiarlo al arrancar. No pasa por `update.electronjs.org`. Ese servicio usa los mismos archivos, así que queda como repuesto si Squirrel no se llevara bien con las redirecciones de GitHub.
- Se comprueba al abrir (con unos segundos de margen, que Squirrel necesita tras instalar) y después cada hora. Cuando hay una versión lista se deja de comprobar.
- Los fallos van al registro, nunca a la ventana, y se reintenta en la siguiente comprobación.
- La lógica es una pieza del proceso principal con el `autoUpdater` inyectado, probada sin Electron. La ventana solo recibe «lista la versión X» y solo puede pedir «reinicia» y «abre las novedades». La dirección de las novedades la construye el proceso principal.
- Los botones de la franja no cogen el foco al aparecer.

### Núcleo del emulador

- `fetch-core` pasa de «el último de hoy» a **melonDS DS 1.4.0**, del GitHub de su autor, y comprueba su huella SHA-256. Si en `cores/` hay otro, lo sustituye. La integración continua y los desarrolladores usan el mismo que los amigos.
- Antes de darlo por bueno se prueba con una **copia** de la partida real. Si falla, se prueba con la 1.3.1 y se avisa al usuario.

### Publicar una versión

1. Subir `version` en `apps/desktop/package.json`, en el mismo PR que los cambios.
2. Con el PR en `main`: `git tag v0.3.0` y `git push origin v0.3.0`.
3. GitHub Actions comprueba que la etiqueta coincide con la versión y que está en `main`, pasa lint, tipos y tests, construye el instalador y comprueba que la app empaquetada arranca y carga el núcleo. Después crea una versión **en borrador** con las notas generadas.
4. El usuario baja el instalador del borrador, lo prueba y pulsa **Publicar**. Hasta entonces nadie recibe nada.

Se publica también el paquete diferencial respecto a la versión anterior, para que actualizar baje poco. Si no sirve (por ejemplo, porque alguien se salta versiones), Squirrel baja el completo.

La primera versión será la **0.3.0**.

### Licencias y seguridad

- La app y el núcleo son GPLv3. El paquete lleva `LICENSE`, las licencias de terceros y un aviso con la versión exacta del núcleo y los enlaces a su código y al de ss-link.
- Sin firma, quien controle la cuenta de GitHub puede mandar código al PC de los amigos. De ahí el borrador que publica una persona, la verificación en dos pasos en la cuenta, y que solo el flujo de publicación tenga permiso de escritura.

## Pruebas

- **Con TDD, sin Electron:** orden de arranque y avisos de Squirrel, instancia única, estados de la actualización, ruta del núcleo, CSP y `--rooms-url` en la versión publicada, franja y confirmación, comprobación de la huella del núcleo, y que el paquete no lleva `*.nds`, `*.sav` ni BIOS.
- **De verdad, con la compilación de prueba:** instalar, actualizar de una versión a otra por los dos caminos (reiniciar, cerrar y abrir), saltarse una versión, abrir dos veces, quedarse sin red y desinstalar.
- **Del usuario:** la primera instalación en el PC de un amigo, y la primera actualización real desde GitHub.

## Restricciones

- Las de `CLAUDE.md`: capas, TDD y puerta del commit con revisión (toca `.github/` y el arranque).
- ADR nuevo (0016): instalador, actualizaciones y dependencias nuevas.
- Quedan unos 5 GB libres en C:. La carpeta de empaquetado se limpia en cada ejecución y no se versiona.
- Unir el PR, subir la etiqueta y publicar lo hace el usuario.

## A criterio de quien lo construya

Nombres de archivos y del script, aspecto exacto de la franja, cómo se obtiene la versión anterior para el paquete diferencial, y si el paquete lleva los mapas de código.
