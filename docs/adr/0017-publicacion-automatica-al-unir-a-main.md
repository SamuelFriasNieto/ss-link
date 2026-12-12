# 0017. Publicación automática al unir a main

- Estado: Propuesto
- Fecha: 2026-12-12

## Contexto

El ADR 0016 dejó la publicación en manos de una persona: subir la versión, empujar una etiqueta, probar el borrador y publicarlo. El usuario va a sacar versiones a menudo y quiere que salgan solas al unir algo a `main`.

Sin una persona delante, algo tiene que cubrir lo que esa persona comprobaba: que la app instalada abre y se actualiza, y que el servidor de salas ya se ha publicado si cambia el protocolo (ADR 0014).

## Decisión

- **Unir a `main` un cambio que llega a la app publica una versión**, y las apps instaladas la descargan solas. Precisa el ADR 0016: ya no hay borrador ni etiquetas a mano.
- **Qué cambios cuentan** (`tools/release/next.mjs`): `apps/desktop`, `packages`, el núcleo fijado, las dependencias y la licencia. No cuentan la documentación, los tests ni el servidor de salas. Se compara con la última versión publicada, así que si una publicación falla, la siguiente lo incluye todo.
- **Nunca se publica código más viejo que la última versión.** Relanzar una publicación antigua cuando ya ha salido otra posterior no publica nada: repartiría código viejo con un número más alto, y las apps no vuelven atrás.
- **El número sube solo** (0.3.0 → 0.3.1). Para pasar a 0.4.0, se cambia `version` en `apps/desktop/package.json`.
- **Antes de publicar, en GitHub Actions:**
  - lint, tipos, build y tests;
  - el servidor de salas publicado deja entrar a esta versión de la app;
  - el empaquetado comprueba la app (ADR 0016);
  - se instala la versión publicada, se actualiza a la nueva, se abre y se desinstala (`apps/desktop/scripts/try-installer.ps1`).

  Si algo falla, no se publica nada.
- **El permiso de escritura** lo tiene solo el trabajo que crea la versión, que no ejecuta código del repositorio ni de sus dependencias.
- **Los PR que tocan la publicación** ensayan todo lo anterior sin publicar, aunque no toquen la app.
- **`tools/release/` pasa siempre por revisión**, como el resto del harness (ADR 0012): decide qué se reparte.

## Alternativas consideradas

- **Crear solo el borrador al unir a `main`:** conserva la prueba de una persona, pero no es lo que pide el usuario: cada versión seguiría esperando a alguien.
- **Publicar solo cuando cambia `version` en `package.json`:** un paso más en cada PR, fácil de olvidar, y el cambio no llegaría sin avisar a nadie.
- **Que la integración continua escriba el número en `package.json`:** exige que un robot haga commits en `main`. El número vive en la etiqueta, y `package.json` solo marca el mínimo.

## Consecuencias

- Unir un PR es repartirlo. La revisión del PR es la última vez que una persona mira el cambio.
- Nadie juega a la versión antes que los amigos: un fallo que los tests no vean les llega a todos. Se arregla publicando otra, porque las apps no vuelven a una anterior.
- Quien pueda escribir en `main` puede mandar código a los PC de los amigos. Conviene proteger la rama si se suman colaboradores.
- Si cambia el protocolo de sala, hay que publicar el servidor antes de unir el PR. Si se olvida, la publicación falla y se relanza después.
- La versión de `package.json` en desarrollo puede ir por detrás de la publicada.
