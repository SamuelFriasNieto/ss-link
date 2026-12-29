---
name: video
description: Hace un vídeo vertical para el Instagram de ss-link con Remotion, del guion al archivo listo para publicar y su texto, con el estilo de la cuenta. Úsala cuando el usuario escriba /video, pida un vídeo, reel o anuncio de una funcionalidad, quiera ideas para el siguiente, o pida cambiar uno que ya existe en videos/.
---

# Hacer un vídeo

Se trabaja en `videos/`. Lee antes `videos/STYLE.md` (cómo son), `videos/CATALOG.md` (cuáles hay) y `videos/CLAUDE.md` (cómo se montan), y `src/videos/intro.tsx`, que es el modelo.

Para cambiar un vídeo que ya existe, empieza en el paso 4.

1. **La idea.** Una sola. Si el usuario no trae tema, propón tres del catálogo y recomienda una. Comprueba en `docs/playing.md` que existe y **en qué juegos**. Hecho cuando cabe en una frase que diría un jugador a un amigo.
2. **El guion.** Enséñaselo al usuario en una tabla, con una fila por escena: subtítulo (inglés), título, qué pasa en el juego y qué toma se usa (la que ya hay en `public/takes/`, o «por grabar»). Debajo, la duración y qué dice en español. **Espera su visto bueno**: a partir de aquí cada cambio cuesta grabar y montar.
3. **Las tomas.** Pide al usuario la carpeta con las grabaciones originales y los guiones de grabar, que no están en git; sin ellos, parte de `tools/duo-battle`, que ya mueve dos juegos sin ventana en una sala. Graba lo que falte y sácalo con `take.mjs`. Mira una hoja de fotogramas de cada una. Hecho cuando sabes en qué segundo de cada toma cae el instante clave y ninguna incumple lo de «Tomas» en `videos/CLAUDE.md`.
4. **El montaje.** Un archivo en `src/videos/` y su alta en `src/Root.tsx`, con las piezas de `src/pieces/`. Los instantes clave se colocan por palabra, restando a la toma lo que falta para llegar a ellos, como `MEET` y `SPOTTED` en el modelo.
5. **La revisión.** `pnpm draft <nombre>` y mira la hoja **entera**, escena por escena:
   - el fotograma 0 sirve de portada;
   - cada instante clave cae con su palabra;
   - ningún texto se corta, se pisa con otro o se va antes de poder leerlo;
   - Leo y Ana están en su sitio y con su color, y las dos ventanas enseñan lo mismo;
   - lo que dice es cierto en el juego que se ve, y no sale nada personal.

   Arregla y repite hasta que se cumplan las cinco. Después, `pnpm final <nombre>`, `pnpm test` y `pnpm typecheck`.
6. **La entrega.** Dale al usuario la ruta del vídeo y el texto para publicar («Al publicar», en `STYLE.md`), y recuérdale que la música la pone él. Se publica desde el móvil, que es donde está la música de Instagram: si el usuario tiene una carpeta sincronizada con él, deja ahí el vídeo y, con el mismo nombre, un `.txt` con el texto listo para pegar. Publica siempre una persona. Si pide cambios que valen para todos los vídeos, llévalos también a `STYLE.md` o a las piezas.
7. **El catálogo.** Con el visto bueno, pasa el vídeo a «Hechos» en `CATALOG.md`, quita su idea y haz commit. El PR, `chore(videos): …`: con `feat` o `fix` podría subir la versión de la app (ADR 0017). Las tomas, los borradores y el vídeo se quedan fuera de git.
