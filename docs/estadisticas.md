# Estadísticas

Están en [PostHog](https://eu.posthog.com) (ADR 0079), con el plan gratuito: un millón de eventos al mes y un año de historial. Las salas gastan unos 9.000 al mes y las descargas, unos 2.500.

| Evento | Quién lo envía | Propiedades |
| --- | --- | --- |
| `rooms_status` | El servidor de salas, cada 5 minutos (`apps/rooms-server/src/stats.ts`) | `players` y `rooms`: gente y salas en ese momento. `plan_used`: % del cupo gratuito gastado hoy. `requests`: las peticiones que son |
| `game_started` | La app publicada, al iniciar un juego (`apps/desktop/src/main/usage.ts`) | `game`: el id del juego (`soul-silver`, `platinum`…) o `unknown`. `app_version`. `first_today`: si es el primero del día (UTC) en ese equipo |
| `$exception` | La app publicada, cuando algo falla (`apps/desktop/src/main/reports.ts`) | El error, limpio, con archivo y línea. `process`: `main`, `engine`, `window` o `gpu`. `game` y `app_version` |
| `game_problem` | La app publicada, cuando algo va mal sin que haya un error | `problem` (abajo), `game`, `app_version` y, según el caso, `feature` o `file_type` |
| `installer_downloads` | GitHub Actions, cada madrugada y con la fecha del día anterior (`tools/stats/downloads.mjs`), uno por versión | `version`, `downloads`: el total desde que salió |

## Ponerlo en marcha (lo hace el usuario, una vez)

1. **PostHog.** Crea la cuenta en <https://eu.posthog.com/signup> (**EU Cloud**), sin tarjeta. En *Settings → Project* copia la clave del proyecto (empieza por `phc_`) y comprueba que *Discard client IP data* está activado.
2. **Permiso de Cloudflare.** En <https://dash.cloudflare.com/profile/api-tokens>, crea un *Custom Token* con un solo permiso: *Account → Account Analytics → Read*. Apunta también el id de la cuenta (*Account ID*), que está en la página de *Workers & Pages*.
3. **Servidor de salas.** Publícalo primero y guarda después los tres secretos. Cada orden pide el valor sin enseñarlo:

   ```bash
   cd apps/rooms-server
   pnpm run deploy
   pnpm dlx wrangler@4 secret put CLOUDFLARE_ACCOUNT_ID
   pnpm dlx wrangler@4 secret put CLOUDFLARE_ANALYTICS_TOKEN
   pnpm dlx wrangler@4 secret put POSTHOG_KEY
   ```

   Publicar corta un momento las salas abiertas, y las apps vuelven a entrar solas. Mejor cuando haya poca gente.
4. **Descargas y app.** `gh secret set POSTHOG_KEY` (la misma clave: GitHub la mete también en cada instalador que publica) y, para no esperar a la noche, `gh workflow run stats.yml`.

En unos minutos salen los primeros `rooms_status` en *Activity*. Si no llegan, o les falta `plan_used`, el motivo está en los registros del Worker (`pnpm dlx wrangler@4 tail`). La primera vez, compara `requests` con lo que diga Cloudflare en *Durable Objects*, contando los mensajes de WebSocket como uno de cada 20.

## Los errores

Salen en *Error tracking*, agrupados: cada uno es un *issue* con su mensaje, dónde ha pasado y cuántas veces. Hay 100.000 al mes gratis, aparte de los eventos. Cada apertura de la app envía cada error una sola vez, así que el número dice **en cuántas aperturas ha salido**. Lo que PostHog llama usuarios (*users*) no son personas: cada envío lleva un identificador nuevo.

- **Aviso de un error nuevo en Discord:** en la configuración de *Error tracking*, *Alerting → New notification*, elige que se cree un *issue* y pega la dirección de un webhook del canal (en Discord, *Ajustes del canal → Integraciones → Webhooks*). Que sea un canal privado.
- **Al arreglar uno**, márcalo como resuelto. Mira `app_version` antes de buscarlo: puede ser de una versión vieja.
- `EngineCrash`, `WindowCrash` y `GpuCrash` son procesos que se han caído, con el código de Windows. `0xC0000005` es un acceso a memoria inválido: suele ser del núcleo del emulador o de los controladores gráficos.

Cuando un juego no carga, el tipo del error dice por qué, y el mensaje, lo que ha dicho el emulador (`packages/adapters/libretro-desktop/src/cannot-load.ts`):

| Tipo | Qué es |
| --- | --- |
| `NO_VULKAN` | El equipo no tiene Vulkan 1.1, o su controlador es viejo (solo 3DS) |
| `ROM_ENCRYPTED` | El emulador ve la ROM como cifrada, aunque la app no (solo 3DS). Hasta la 0.16.0, casi siempre una copia descifrada que conserva la marca; desde entonces el emulador las abre |
| `OLD_CPU` | El procesador no tiene SSE4.2 (solo 3DS) |
| `ROM_REJECTED` | Cualquier otro motivo; casi siempre, un archivo cortado o dañado |
| `CORE_BLOCKED` | Windows no deja abrir el emulador: el Control inteligente de aplicaciones o un antivirus |

`game_problem` dice en `problem` qué ha pasado, una vez por juego en cada apertura:

| `problem` | Qué es |
| --- | --- |
| `unsupported_rom` | Ha elegido un juego que no tenemos (`file_type`: el tipo de archivo). No dice cuál |
| `unreadable_rom` | Ha elegido un archivo que no se puede leer como ROM |
| `unverified_version` | Juega a una versión de un juego que no hemos comprobado |
| `feature_unavailable` | Una función (`feature`) no está en ese juego. Algunas es normal que no estén: interesa si aparece una nueva |
| `save_stuck` | El juego se ha quedado atascado al cargar la partida (ADR 0077) |
| `save_not_repaired` | Y no se ha sabido reparar |
| `save_rejected` | El emulador no acepta la partida guardada |
| `state_rejected` | El emulador no acepta un estado de guardado |

## Las gráficas

En *Product analytics → New insight*, tipo *Trends*:

- **Gente a la vez:** `rooms_status`, el máximo (*maximum*) de `players`, por hora o por día.
- **Cupo gastado:** `rooms_status`, el máximo de `plan_used`, por día. Si se acerca a 80, toca el plan de pago de Cloudflare (desde 5 $ al mes), que no tiene tope diario.
- **Gente que juega cada día:** `game_started` con el filtro `first_today = true`, *Total count*, por día. Son equipos, no personas, y no se sabe cuántos vuelven.
- **Los juegos más jugados:** `game_started`, *Total count*, con *Breakdown* por `game`. Cuenta cada vez que se abre un juego, también si no llega a arrancar o si la app lo reabre para reparar una partida.

- **Qué va mal:** `game_problem`, *Total count*, con *Breakdown* por `problem`, y otra igual filtrada por `feature_unavailable` con *Breakdown* por `feature` y `game`.

Las **descargas de cada día** son una resta, así que van en un *insight* de tipo *SQL*. El primer día no sale, porque no hay con qué comparar:

```sql
SELECT day, total - previous AS downloads
FROM (
  SELECT day, total, lagInFrame(total) OVER (ORDER BY day ROWS BETWEEN UNBOUNDED PRECEDING AND UNBOUNDED FOLLOWING) AS previous
  FROM (
    SELECT day, sum(downloads) AS total
    FROM (
      SELECT toDate(timestamp) AS day, properties.version AS version, max(toFloat(properties.downloads)) AS downloads
      FROM events WHERE event = 'installer_downloads' GROUP BY day, version
    ) GROUP BY day
  )
)
WHERE previous > 0 ORDER BY day
```

Las actualizaciones de quien ya tiene la app no cuentan como descargas. Si un día la tarea no corre, sus descargas se suman a las del siguiente. GitHub la desactiva tras 60 días sin actividad en el repositorio: se vuelve a activar en *Actions → Estadísticas*.
