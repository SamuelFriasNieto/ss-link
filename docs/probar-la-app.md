# Probar la app mientras se desarrolla

Hay dos: la de Electron, que es la que se publica, y la de Tauri, que la va a sustituir (ADR 0083). `start` y las órdenes con `electron` abren la primera. `tools/app` y `tools/coop`, la segunda.

```bash
pnpm --filter @ss-link/desktop start
```

(O abre la app instalada; las dos comparten partidas, así que no pueden estar abiertas a la vez.)

## Sin hacer clic

Con `tools/app` la app se queda abierta entre una orden y la siguiente, y se le pide lo que sea por la terminal: jugar hasta un punto, pulsar un botón de la ventana, leerla o capturarla, con una copia o con dos en una sala. Está en «Probar la app» de [`herramientas.md`](herramientas.md). Es lo que usan los agentes.

La app de Electron también tiene opciones de desarrollo para una captura suelta:

```bash
cd apps/desktop
pnpm build
pnpm exec electron . --rom="F:/ruta/al/juego.nds" --speed=5 --press=2500:Enter,3500:KeyX --screenshot="$TEMP/ss-link/captura.png" --after=6000
```

`--rom` carga la ROM al abrir; `--speed` pone el juego a una velocidad de Opciones (hasta 5) sin cambiar la guardada; `--resolution=2` dibuja al doble de resolución (1, 2 o 3); `--press` pulsa teclas (`KeyboardEvent.code`) a esos milisegundos, que son reales, vaya como vaya el juego: para llegar a un punto concreto, mejor `tools/app`; `--screenshot` guarda una captura y el texto de la interfaz (`.txt`) tras `--after` milisegundos y cierra la app (guardando la partida). Si Windows no deja capturar la ventana, la captura es solo del canvas del juego.

## Dos jugadores en el mismo PC

El servidor de salas corre en Cloudflare y lo publica quien mantiene el proyecto (ver `apps/rooms-server/CLAUDE.md`); su dirección va en `apps/desktop/rooms.json`. Sin ella, la app funciona igual pero sin salas.

Para probar con dos instancias en el mismo PC, con un servidor local y **sin tocar tu partida real**:

```bash
pnpm --filter @ss-link/tools coop
```

Compila la app, arranca un servidor de salas y abre dos ventanas, una en cada mitad de la pantalla, con el último juego que abriste y ya en la misma sala. La de la derecha va sin sonido. Hace falta lo mismo que para compilar el motor (`herramientas.md`, «El motor de Rust»). Al cerrar las dos, o con Ctrl+C, se guardan las partidas y se para todo.

- Cada una tiene su partida, en `.pruebas/a` y `.pruebas/b`. La primera vez es una copia de la tuya, y después sigue donde la dejaste. `--reset` vuelve a copiarla y olvida la pareja.
- `--rom=<rom>` abre otro juego, y `--rom-b=<rom>` uno distinto en la segunda copia, para probar una sala mixta. `--sav-a=<sav>` y `--sav-b=<sav>` dicen de qué partida parte cada una. Para probar la pareja, mejor dos distintas: si no, los dos jugadores son el mismo entrenador.
- `--speed=5` acelera las dos copias, sin cambiar la velocidad guardada de cada una. Si el PC no llega, bajan solas.
- El teclado solo llega a la ventana activa.

Lo mismo, a mano y con la de Electron:

```bash
pnpm --filter @ss-link/rooms-server dev                     # servidor local en ws://127.0.0.1:8787
cd apps/desktop && pnpm build
pnpm exec electron . --rooms-url=ws://127.0.0.1:8787 --data-dir=../../.pruebas/a
pnpm exec electron . --rooms-url=ws://127.0.0.1:8787 --data-dir=../../.pruebas/b
```

`--data-dir` guarda partidas y ajustes en otra carpeta: copia ahí (`<carpeta>/saves/`) una **copia** de tu `.sav`, nunca el original. `--rooms-url` solo acepta un servidor local (`ws://localhost` o `ws://127.0.0.1`), y la app instalada lo ignora. Con la misma carpeta de datos no se pueden abrir dos: la segunda trae al frente la primera.
