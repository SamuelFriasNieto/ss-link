# 0017. Versiones con el PR de versión de release-please

- Fecha: 2026-12-12
- Revisado: 2026-12-21 (#239). Antes, cada cambio de la app unido a `main` se publicaba al momento y solo subía el tercer número.

## Contexto

El ADR 0016 dejó la publicación en manos de una persona: subir la versión, empujar una etiqueta, probar el borrador y publicarlo. Después pasó a ser automática: cada cambio de la app unido a `main` publicaba una versión, con un número que solo subía el tercer dígito (0.3.0 → 0.3.62).

El usuario quiere dos cosas: que el número diga qué ha cambiado y decidir cuándo sale una versión, sin repartir un instalador por cada PR.

Sin una persona delante en cada paso, algo tiene que cubrir lo que esa persona comprobaba: que la app instalada abre y se actualiza, y que el servidor de salas ya se ha publicado si cambia el protocolo (ADR 0014).

## Decisión

- **release-please** (`release-please-config.json`, `.release-please-manifest.json`) mantiene abierto un **PR de versión** con el número que toca y el `CHANGELOG.md`. Se pone al día cada vez que se une algo a `main`. **Unir ese PR es publicar**, y lo decide siempre una persona.
- **El número sale de los títulos de los PR**, en formato Conventional Commits. Antes de 1.0, `feat` sube el segundo número (0.3.63 → 0.4.0) y `fix` o `perf` el tercero (→ 0.3.64). Un cambio incompatible (`feat!`) también sube solo el segundo: pasar a 1.0 es a propósito (`Release-As: 1.0.0` en un commit). El resto de tipos no generan versión.
- **Los PR se unen con squash**: el título del PR es el commit en `main` y la línea del changelog, así que va en inglés, como el resto de lo que ve el público. La CI comprueba el título (`.github/workflows/pr-title.yml`, `tools/release/pr-title.mjs`).
- **Qué cambios cuentan:** los de `apps/desktop`, `packages`, el núcleo fijado (`tools/core`), las dependencias y la licencia. No cuentan los commits que solo tocan `docs/`, `apps/rooms-server/`, `apps/site/`, `videos/`, el resto de `tools/`, `.claude/` o `.github/` (`exclude-paths`, que un test mantiene al día con las carpetas de `tools/`). `exclude-paths` solo quita carpetas: un `feat` o `fix` que toque además un `.md` de la raíz o un test de la app sí cuenta. Lo que no llega a quien juega lleva otro tipo (`docs`, `test`, `chore`…); la web (ADR 0069), `chore(site)`, porque un `feat` que cambie también `pnpm-lock.yaml` contaría; los vídeos (ADR 0078), `chore(videos)`.
- **La versión se crea en borrador.** Al unir el PR de versión, release-please crea la etiqueta `vX.Y.Z` y una versión en borrador con las notas del changelog. El flujo *Publicar* (`.github/workflows/release.yml`) construye el instalador desde esa etiqueta, lo sube al borrador y lo publica como la última versión. Las apps instaladas no ven los borradores (ADR 0016), así que nunca ven una versión sin instalador.
- **El número vive en el repositorio:** release-please lo escribe en el manifiesto, en `package.json` de la raíz y en `apps/desktop/package.json`, que es el que se empaqueta. La publicación comprueba que coinciden.
- **Nunca se publica código más viejo que la última versión.** Relanzar la publicación de un borrador antiguo cuando ya ha salido otra posterior no publica nada: repartiría código viejo con un número más alto, y las apps no vuelven atrás.
- **Antes de publicar, en GitHub Actions:**
  - lint, tipos, build y tests;
  - el servidor de salas publicado deja entrar a esta versión de la app;
  - el empaquetado comprueba la app (ADR 0016);
  - se instala la versión publicada, se actualiza a la nueva, se abre y se desinstala (`apps/desktop/scripts/try-installer.ps1`).

  Si algo falla, el borrador sigue oculto. Un fallo pasajero o de fuera (la red, el servidor de salas sin publicar) se arregla con «Re-run failed jobs». Si falla el código de la etiqueta, o el instalador construido ya caducó (5 días), relanzar no sirve: release-please da esa versión por hecha. Se borra solo el borrador, **nunca la etiqueta** (release-please la necesita para saber dónde se quedó), se une el arreglo y se publica el siguiente PR de versión, que lleva todo el código aunque sus notas solo cuenten lo nuevo.
- **El permiso de escritura** lo tienen solo release-please, que no ejecuta código del repositorio ni de sus dependencias, y el trabajo que sube el instalador y publica, que tampoco. El que construye el instalador no lo tiene.
- **Los PR que tocan la publicación** ensayan todo lo anterior sin publicar, con una versión una por encima de la última (`tools/release/next.mjs`).
- **`tools/release/` y la configuración de release-please pasan siempre por revisión completa**, como el resto del harness (ADR 0034): deciden qué se reparte.

## Alternativas consideradas

- **Publicar al unir cada PR y subir solo el tercer número** (lo que había): el número no decía nada, y cada PR repartía un instalador.
- **Que release-please gestione solo el PR y que el flujo cree la etiqueta y la versión:** se conservaba más código propio, pero release-please busca la última versión por su etiqueta. Habría que mantener a mano que ambos lados estén de acuerdo, y un fallo ahí deja atascado el PR de versión.
- **Que release-please publique la versión directamente y subir el instalador después:** durante unos minutos, las apps verían una versión nueva sin instalador, y si la construcción falla la versión rota se queda publicada.
- **Publicar solo cuando cambia `version` en `package.json`:** un paso más en cada PR, fácil de olvidar, y con el número elegido a ojo.
- **Unir con merge:** el changelog llevaría cada commit del PR, también los de las rondas de revisión.

## Consecuencias

- Unir el PR de versión es repartir. Lo que lleva cada versión se ve en ese PR antes de unirlo.
- El título de cada PR importa: decide el número y es lo que lee quien juega en las notas de la versión.
- Un robot hace commits en `main`: los del PR de versión. Ese PR lo abre el token de Actions y no lanza la CI. Solo cambia el número y el changelog, y todo se comprueba antes de publicar. Si se exigen comprobaciones para unir a `main`, hará falta un token propio.
- En GitHub hay que permitir que Actions abra PR (Settings → Actions → General) y dejar solo la unión con squash, con el título del PR como mensaje.
- Nadie juega a la versión antes que los amigos: un fallo que los tests no vean les llega a todos. Se arregla publicando otra, porque las apps no vuelven a una anterior.
- Quien pueda escribir en `main` puede mandar código a los PC de los amigos. Conviene proteger la rama si se suman colaboradores.
- Si cambia el protocolo de sala, hay que publicar el servidor antes de unir el PR de versión. Si se olvida, la publicación falla y se relanza después.
