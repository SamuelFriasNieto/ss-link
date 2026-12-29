# @ss-link/rooms-server

Servidor de salas (capa `app`, ADR 0014). **Es un retransmisor**: conoce el sobre del protocolo de sala (`@ss-link/adapter-network-websocket`), nunca lo que dicen las funcionalidades. No guarda nada más allá de la vida de la sala.

- `src/room.ts`: `RoomLogic`, la lógica de una sala, sin Cloudflare ni Node. Presentación, hasta 8 jugadores, retransmisión a uno o a todos (nunca al remitente), anuncio de juego, bajas, rechazos con motivo y límites (16 KiB por mensaje, 40 mensajes por segundo y conexión sin contar el `ping`). Una conexión rechazada queda marcada (`Conn.refused`): nunca entra, aunque mande un `join` mientras se cierra.
- `src/worker.ts`: Cloudflare. Un Worker enruta `/rooms/<código>` al Durable Object de esa sala (`idFromName`), con la API de hibernación de WebSocket. Cada jugador vive en el attachment de su socket, y los `ping` se responden sin despertar al objeto. Un socket que se cierra queda marcado como rechazado: si Cloudflare aún lo lista, no ocupa sitio ni puede volver a presentarse. Se prueba con dobles de esa API: no se instala el pool de pruebas de Workers, que pesa demasiado.
- `src/stats.ts`: las estadísticas (ADR 0079, `docs/estadisticas.md`). Cada sala avisa a `CensusObject`, el único que hay, de cuánta gente tiene al entrar o salir alguien, y cada 5 minutos el Worker envía a PostHog el total y el cupo gastado. **Solo números**, nunca códigos, nombres ni juegos. Sin `POSTHOG_KEY` no hace nada, y si falla la sala no se entera.
- `src/node-server.ts`: el mismo servidor en Node, sobre `ws`, para los tests de integración y para desarrollar. Escucha el `error` de cada socket: un frame que `ws` no acepta solo echa a quien lo manda.

## Desarrollar

```bash
pnpm --filter @ss-link/rooms-server dev      # servidor local en ws://127.0.0.1:8787
pnpm --filter @ss-link/desktop start -- --rooms-url=ws://127.0.0.1:8787
```

## Cuánta gente cabe

El tope del plan gratuito es de mensajes: [100.000 peticiones al día](https://developers.cloudflare.com/durable-objects/platform/pricing/), y 20 mensajes recibidos cuentan como una, así que unos dos millones entre todas las salas. Los que salen y los `ping` no cuentan. El tiempo tampoco, mientras el objeto pueda hibernar: no pongas en él temporizadores ni `accept()`.

Medido el 25-12-2026 con dos juegos en una sala local, por jugador y segundo: quieto, casi nada; andando, 11 en SoulSilver y 7,5 en Platino; corriendo, 19 y 13,5. Corriendo sin parar, el tope da para unas 29 horas de jugador al día en SoulSilver y 40 en Platino, sumando a todos. Al pasarlo, las salas dejan de funcionar hasta las 00:00 UTC.

## Publicar en Cloudflare (lo hace el usuario)

`wrangler` no se instala en el proyecto, por el espacio en disco: se ejecuta con `pnpm dlx` solo al publicar.

```bash
cd apps/rooms-server
pnpm dlx wrangler@4 login      # una vez: abre el navegador para entrar en la cuenta de Cloudflare
pnpm run deploy                # publica el Worker y crea el Durable Object (plan gratuito)
```

Al terminar, `wrangler` muestra la dirección (`https://ss-link-salas.<subdominio>.workers.dev`). La app usa la misma con `wss://`: va en `apps/desktop/rooms.json`.

Si cambia el protocolo de sala, publica primero el servidor (acepta el rango `MIN_ROOM_PROTOCOL`–`ROOM_PROTOCOL`) y une después el PR de versión de release-please, que es el que publica la app (ADR 0017). `pnpm --filter @ss-link/rooms-server run check wss://<servidor>` dice si el servidor publicado la deja entrar; la publicación lo comprueba y se para si no.
