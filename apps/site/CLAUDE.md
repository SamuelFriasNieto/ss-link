# @ss-link/site

La web pública (capa `app`, ADR 0069): una sola página estática, en inglés y en español, sin framework. No importa nada de la app ni de los paquetes. Lo que se le parece (colores, bocadillos, tarjetas, lista de juegos) es una copia: si cambia allí, se pasa a mano.

## La página quieta y lo que se mueve

`src/index.html`, `src/es/index.html` y `src/style.css` son la página, y se publican sin tocar. **Tiene que bastar sin programa**: textos, una foto por escena con su descripción y la descarga. Lo nuevo se escribe ahí primero, y `live/` lo mueve después.

**Son dos páginas iguales, una por idioma:** la portada, en inglés, y `es/`. Lo que cambies en una, cámbialo en la otra: un test compara sus etiquetas. Lo que solo hace falta en una lleva `data-only` (hoy, en la inglesa, los avisos de que la app y los clips están en español: se quitan cuando dejen de ser verdad). Los términos del juego llevan su nombre oficial en cada idioma, y lo que imita a la app, las palabras de sus `texts/`. Lo poco que dicen los programas está en `src/texts.ts`. Lo compartido se pide desde `es/` con `../`.

El estado va en `<html>`, y `style.css` se guía por él:

- `js`: hay JavaScript. `data-system` (`windows` u `other`): qué dice y qué hace el botón de descargar.
- `live`: la página se mueve. La pone el programa del `<head>`, antes de pintar, si el sistema no pide menos movimiento y los capítulos caben de alto. Esa condición es `CALM` (`live/index.ts`), que la sigue mirando después: está escrita en los dos sitios.
- `data-started`: `site.js` ha arrancado. Si no aparece, el `<head>` quita lo anterior y queda la quieta.
- `painted`: las dos ventanas que viajan (`.window.moving`) ya tienen algo pintado. Hasta entonces no se ven, salvo en la mesa de los capítulos; después tapan a las quietas, que siguen ahí para los lectores de pantalla.

Reglas, casi todas con su test:

- Si algo falla mientras se mueve, o si `CALM` empieza a cumplirse (un móvil que se gira), `quit()` (`live/index.ts`) deja la quieta por donde se iba leyendo.
- Nada se mueve solo con «reducir movimiento» ni después de pulsar el botón de parar.
- Lo escondido solo con `opacity` lo sigue leyendo un lector de pantalla. Así están, a propósito, las ventanas quietas y los textos de los capítulos; lo que la app enseña encima del juego se esconde con `visibility`.
- No se pide nada a otros sitios ni se guarda nada del visitante.
- Los textos se leen en los siete temas: contraste de 4,5 o más.
- Un clip se pide al acercarse a su escena. La página entera no pasa de 5 MB.

## Dónde está cada cosa

- `src/texts.ts`: lo que dicen los programas, en el idioma de `<html lang>`.
- `src/main.ts`: arranca los temas (`themes.ts`), la descarga (`download.ts`) y, si se mueve, `live/`.
- `src/live/index.ts`: junta todo en cada fotograma. La lógica va aparte y sin DOM: dónde va cada ventana (`layout.ts`, `spring.ts`), qué pasa en cada segundo de cada clip (`moments.ts`) y el mosaico (`mosaic.ts`).
- `src/live/window.ts` pinta cada ventana con lo que da `clips.ts` (el clip o, mientras no llega, su foto) y encima lo de la app (`overlay.ts`). `sparks.ts` y `light.ts` son las chispas y la luz de detrás.
- `build.mjs`: deja la página en `dist/`. Se abre con doble clic, sin servidor.

## La invitación al Discord

`/discord` es una redirección de `src/vercel.json`. La usan la web, el README y las apps ya instaladas: si la invitación cambia, se cambia ahí y se vuelve a publicar la web. No quites esa dirección.

## Los clips no están en git

Salen del juego (ADR 0035), así que van en `media/`, que git ignora; `media.json` es la lista. Se bajan de la web ya publicada con `fetch-media`. Las tomas de las que salen y `media/LEEME.md`, que cuenta cómo se hacen, solo los tiene quien mantiene el proyecto. Sin los clips todo se construye y pasa los tests, pero las ventanas se quedan vacías.

Cada escena (`live/scenes.ts`) es un clip y una foto con las dos partidas a la vez, Leo a la izquierda y Ana a la derecha. Si cambias un clip, ajusta los segundos de `scenes.ts` y `moments.ts`, y saca otra vez la foto del segundo `still`.

Hay escenas de SoulSilver y de Platino, y la portada alterna los dos: `games` dice de cuál es cada tramo. De ahí salen el rótulo de la ventana y la altura de los bocadillos, porque en Platino a un amigo se le ve algo más lejos (`PLAYERS`, en `moments.ts`). Lo que se cuenta tiene que valer para el juego que se ve: que tu Pokémon te siga es solo de HeartGold y SoulSilver.

## Trabajar en ella

```bash
pnpm --filter @ss-link/site build    # y abre dist/index.html
pnpm --filter @ss-link/site test
pnpm --filter @ss-link/site run fetch-media    # baja de la web publicada lo que falte en media/, sin tocar lo que ya está
pnpm --filter @ss-link/site run deploy         # la publica en Vercel; solo quien mantiene el proyecto, tras `pnpm dlx vercel@69 login`
```

`deploy` (`publish.mjs`) construye la página en una carpeta temporal y se niega si falta algo de `media.json` o si pasa de 5 MB. Publica lo que tengas en el disco: hazlo desde `main` al día. Si sale mal, se vuelve a la publicación anterior desde el panel de Vercel. La dirección está en `publish.mjs`, `fetch-media.mjs` y los dos `index.html`.

Los tests montan la página de verdad (`test/dom.ts`), con sus estilos si hacen falta. Pero jsdom no coloca ni pinta: un cambio que se vea se mira en el navegador, en el móvil (360 px) y en el ordenador (1920), y también con «reducir movimiento». Los PR se titulan `chore(site): …`, para que no saquen una versión de la app (ADR 0017).
