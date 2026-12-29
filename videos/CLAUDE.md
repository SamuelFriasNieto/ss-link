# Vídeos para Instagram

Vídeos verticales hechos con Remotion (React). Aparte de la app, con sus propias dependencias y fuera del espacio de trabajo de pnpm (ADR 0078): **ni la puerta ni la CI pasan sus tests ni sus tipos**; pásalos a mano. Los PR van como `chore(videos): …`.

Para hacer un vídeo, usa la skill `/video`. Cómo tienen que ser está en `STYLE.md`; cuáles hay, en `CATALOG.md`.

## Dónde está cada cosa

- `src/videos/<nombre>.tsx`: un vídeo. Dentro, el guion, las pausas y las escenas. Se da de alta en `src/Root.tsx`.
- `src/pieces/`: lo común a todos (fondo, ventana de juego, toma, título, subtítulos, cierre, logo). Lo que vaya a repetirse va aquí; cambiar una pieza cambia todos los vídeos, también los publicados si se vuelven a sacar.
- `src/script.ts`: del guion a los tiempos, sin React y con tests. **Las escenas se colocan por palabras** (`start(27)`), no por segundos: si cambia el guion, todo se recoloca, pero hay que repasar los números de palabra.
- `public/takes/`: los trozos de juego que usa Remotion. **No están en git** (salen del juego, ADR 0035).

## Tomas

Las grabaciones originales, sin pérdida, y los guiones que las hicieron los guarda quien mantiene el proyecto, fuera del repositorio. De una grabación se saca el trozo que hace falta con:

```bash
node take.mjs <grabación.mkv> <toma>-<Leo|Ana> <desde> <segundos>    # a public/takes/, solo la pantalla de arriba
```

Para grabar otra hay dos juegos sin ventana, con el motor de la app y en una sala local, que avanzan a la vez. Cada uno usa una **copia** de una partida, en una carpeta temporal. Lo que hace buena una toma:

- El juego en inglés.
- Sin parpadeos: al aparecer el amigo, la pantalla puede salir negra uno o dos fotogramas. `take.mjs` los quita y dice cuáles; uno más largo hay que volver a grabarlo.
- Nadie atraviesa a nadie ni anda por encima de nada, y es de día.
- Leo es el personaje chico y Ana la chica, cada uno con sus Pokémon de siempre (Quilava y Vaporeon en Johto; Monferno y Prinplup en Sinnoh; Lucario y Gardevoir en Kalos).
- El nombre que sale en los textos del juego es el suyo. En la pantalla de datos de Ana sale el de la partida original: ahí se recorta.

De Pokémon X e Y, además:

- Se graba a 3× y solo la pantalla de arriba (1200×720). En el vídeo, sus ventanas llevan `rows: ROWS_3DS`.
- Las partidas fijas son de un chico. Para que Ana sea chica no basta con cambiar el sexo en la copia, que el juego se cuelga: hay que ponerle también ropa de chica y vaciar los personajes guardados del mapa (`saveFile.characters`).
- Antes de retar hay que esperar a que el combate en pareja esté puesto en el juego (`duoReadyXY`): si no, quien reta pelea a solas.

## Órdenes

Hacen falta `ffmpeg` y `ffprobe` en el PATH.

```bash
pnpm install --ignore-workspace     # la primera vez, dentro de videos/
pnpm studio                         # vista previa en el navegador
pnpm draft <nombre>                 # borrador a media resolución y su hoja de fotogramas, en out/
pnpm final <nombre>                 # el de publicar, en out/
pnpm test && pnpm typecheck
```
