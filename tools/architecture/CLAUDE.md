# El mapa de la arquitectura

Lee el código y hace una página interactiva con los paquetes, las capacidades, los puertos y los formatos de red. **Es interno**: se genera en cada equipo y se ve ahí. No lo publiques en la web, ni en un gist, ni en ningún otro sitio.

## Levantarlo

1. `pnpm architecture` (antes, `pnpm install`). Tarda un par de segundos y no hace falta ningún servidor. Escribe:
   - `dist/index.html`, la página, y `dist/architecture.json`, los mismos datos. Git no los guarda.
   - `snapshot.txt`, la foto: cada relación en una línea. **Va en git.**
2. Enséñasela a quien la pide: `pnpm architecture --open` la abre en su navegador. En la app de escritorio de Claude, ábrela en el panel del navegador con `file:///<ruta que imprime la orden>`.
3. Para responder tú a una pregunta de arquitectura («¿quién usa `pokemon.party`?») no necesitas la página: busca en `snapshot.txt` o en `dist/architecture.json`.

## Tenerlo al día

La página se rehace entera del código. Lo que hay que mantener son la foto y las notas, **en el mismo cambio que toca la arquitectura**: un paquete, una dependencia entre paquetes, una regla de capas, un puerto, una capacidad (quién la da o la pide) o un formato de red.

1. Lanza `pnpm architecture`. Si la rama cambia la arquitectura, enseña qué entra (`+`) y qué sale (`-`).
2. **Mira que sea lo que querías.** Una dependencia que no esperabas es un aviso sobre el código, no sobre el mapa.
3. Revisa las notas de esos paquetes (abajo).
4. Mete `snapshot.txt` en el commit y cuenta en el PR qué cambia en la arquitectura.

`snapshot.test.mjs` falla si la foto no coincide con el código, y corre en el push y en la CI. **La foto solo lleva relaciones**: si cambias por dentro un puerto, una capacidad o un formato de red que ya existía, no se entera, y mirar el mapa y las notas es cosa tuya. Si git da un conflicto en `snapshot.txt`, quédate con cualquiera de las dos versiones y vuelve a lanzar la orden. Nunca la edites a mano.

## Las notas

`notes.json` es lo que el código no cuenta: lo medido (`performance`) y lo pendiente (`debt`). Solo entra lo que tiene fuente, sin estimaciones ni opiniones.

- Cada nota lleva `what`, `detail`, `packages`, `date` (cuándo se supo o se midió) y `sources` (archivos del repositorio o páginas).
- **Añade una** cuando midas algo o dejes algo pendiente a propósito. **Quítala** cuando se arregle. Si vuelves a medir, cambia el dato y la fecha.
- `notes.test.mjs` falla si nombra un paquete o un archivo que ya no existe. Si la rama cambia un archivo que cita una nota, `pnpm ready` pide mirarla: léela y decide si sigue valiendo.

## Si falla o sale un «Aviso»

La herramienta no ha sabido leer algo. Arréglala aquí, no quites el test:

- **«no se sabe qué clave es…»**: se da o se pide una capacidad de una forma nueva. Usa su constante, como en los demás sitios, o enseña la forma nueva a `graph.mjs`.
- **«no se ha encontrado su plugin»**: un paquete no exporta su plugin en su entrada principal.
- **Una capa nueva** sale de `tools/layers/rules.mjs`. Ponle nombre en `views.mjs` (`NAMES`) y color en `page/style.css` (`--k-<capa>`). Si es de plugins, añádela también a `PLUGIN_KINDS`, en `graph.mjs`.
- **«Sin comentario en el código»** en la página: escribe el comentario encima de la interfaz del puerto o la capacidad, o al principio del `wire.ts`.

## Dónde está cada cosa

`graph.mjs` saca los datos del código, `snapshot.mjs` hace la foto, `views.mjs` coloca las piezas, `page.mjs` rellena la plantilla de `page/`, `notes.mjs` comprueba las notas y `cli.mjs` es la orden. La página no pide nada a internet: sin librerías ni letras de fuera.
