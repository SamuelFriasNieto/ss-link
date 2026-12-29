# 0078. Vídeos: una carpeta aparte con Remotion, fuera de la app y de sus comprobaciones

- Fecha: 2026-12-28

## Contexto

El usuario abre una cuenta de Instagram para enseñar ss-link y animar a colaborar (#475). Los vídeos se hacen con Claude, sesión a sesión, y tienen que parecer todos de la misma cuenta. Para eso el estilo tiene que estar en el repositorio, en una guía y en piezas que se reutilizan, y no en la memoria de quien hizo el anterior.

Hacer vídeos pide herramientas pesadas que la app no necesita, y enseña imágenes del juego que no pueden estar en el repositorio (ADR 0035).

## Decisión

**`videos/` usa Remotion**: cada vídeo es un componente de React, y los tiempos salen del guion. Las piezas comunes están en `src/pieces/`, el estilo en `STYLE.md`, lo ya contado en `CATALOG.md`, y el proceso en la skill `/video`.

**Remotion no es software libre.** Es gratis para una persona o una organización de hasta tres. Solo se usa para sacar los vídeos: nada suyo entra en la app ni se reparte con ella, que sigue siendo GPL.

**Está fuera del espacio de trabajo de pnpm**, con su propio `package.json` y su lockfile. Quien clona el repositorio, la CI y la publicación de la app no instalan Remotion.

**Está fuera de las capas** (ADR 0003): es React fuera de `apps/*` y de `src/ui/`, a propósito. No importa nada del resto del repositorio, ni el resto importa nada de aquí. Los colores y las letras de la web son copias.

**No cuenta para la versión de la app** (ADR 0017): va en `exclude-paths` y sus PR son `chore(videos)`.

**Las grabaciones y los vídeos terminados no se versionan.** Los guarda quien mantiene el proyecto.

## Alternativas consideradas

- **Guiones de Python con ffmpeg**, como el primer vídeo de prueba: sin dependencias, pero cada vídeo era mucho código a medida, sin vista previa y sin subtítulos.
- **Montaje a mano sobre una plantilla:** el estilo dependería de quien monta, y Claude no podría hacerlo entero.
- **Un paquete más del espacio de trabajo:** la puerta y la CI lo comprobarían solas, a cambio de que todos, también la publicación de la app, instalen cientos de megas y una dependencia que no es libre.

## Consecuencias

- La puerta y la CI solo le pasan el lint. Sus tests y sus tipos se pasan a mano (`pnpm test` y `pnpm typecheck`, dentro de `videos/`).
- Quien clone el repositorio puede leer cómo se hizo un vídeo, pero no sacarlo: le faltan las tomas.
- Si algún día lo usa una organización de más de tres personas, hay que pagar la licencia de Remotion o cambiar de herramienta.
