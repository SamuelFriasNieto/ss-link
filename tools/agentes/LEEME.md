# Agentes autónomos

El PC Windows trabaja solo, por la noche, en los issues `ready-for-agent` del repositorio. Para cada ticket abre un PR contra la rama `agentes` (con TDD, pruebas en el juego y la puerta de siempre), y ese PR se une solo cuando la CI pasa. `agentes → main` lo une siempre una persona, porque unir a `main` publica la app (ADR 0017).

- Decisión: [ADR 0045](../../docs/adr/0045-los-agentes-trabajan-solos-en-el-pc-contra-la-rama-agentes.md).
- Diseño: [`docs/superpowers/specs/2026-12-15-agentes-autonomos-design.md`](../../docs/superpowers/specs/2026-12-15-agentes-autonomos-design.md).

| Archivo | Qué es |
| --- | --- |
| `orquestador.mjs` | La noche: elige ticket, prepara el worktree, lanza `claude -p` y decide por lo que hay en GitHub |
| `siguiente.mjs` | Qué ticket toca (función pura) |
| `github.mjs`, `claude.mjs` | `gh` y `claude` por línea de órdenes |
| `config.mjs`, `recursos.mjs` | `config.json` y `recursos.json` |
| `prompt.md`, `prompt-ci.md` | Lo que se le dice al agente (ticket nuevo, arreglo de la CI) |
| `cli.mjs` | `pnpm --filter @ss-link/tools agentes [-- --un-ticket=<n> \| --simular \| --config=<ruta>]` |
| `noche.ps1` | Lo que lanza la tarea programada: pone el clon en `origin/main` y arranca el orquestador |
| `instalar.ps1` | La preparación del PC (fase 0), sin administrador |

Todo `tools/agentes/` es harness: cualquier cambio lleva la revisión completa, y un PR de agente que lo toque nunca se une solo.

## Fase 0: preparación (una vez)

Los agentes trabajan en **tu cuenta de Windows**, con **tu sesión de `gh`** (iniciada por navegador, sin token) y **tu sesión de Claude Code**. No hay cuenta aparte ni nada que ejecutar como administrador (ADR 0045).

### Lo que ya está hecho

Lo hizo un agente el 15-12-2026.

**En GitHub**, con tu sesión de `gh` y por `gh api`, porque las reglas `deny` no dejan a ningún Claude usar `gh label` ni `gh repo edit`:

- la rama `agentes`, creada desde `main`;
- las etiquetas `ready-for-agent`, `agente-trabajando` y `needs-human`;
- la unión automática del repositorio, activada;
- los rulesets de `main` y `agentes`: solo por PR, con el check `checks` de `.github/workflows/ci.yml` en verde, y sin borrado ni force-push.

Que `agentes` exija PR importa: la puerta y las reglas `deny` viven en archivos que el agente puede editar en su worktree, y sin esa regla un agente desviado podría publicar directamente en `agentes` un commit que ya tuviera la CI en verde.

**En Windows**, con `instalar.ps1`, que no necesita administrador y se puede repetir:

```powershell
powershell -ExecutionPolicy Bypass -File tools\agentes\instalar.ps1 [-Root C:\ss-agente] [-At 01:00]
```

El script hace esto:

- comprueba `gh`, Claude Code, Node 24 y pnpm;
- crea `C:\ss-agente\` con sus carpetas;
- clona el repositorio en `C:\ss-agente\ss-link` (aparte del tuyo de desarrollo) y hace `pnpm install`;
- configura que el PC no se suspenda enchufado;
- registra la tarea programada «ss-link agentes» a la 01:00, en tu cuenta y solo con tu sesión iniciada;
- añade las exclusiones de Defender, solo si lo ejecutas como administrador.

**El agente no usa tu configuración personal de Claude.** Se lanza con `--setting-sources project,local` y `--strict-mcp-config`: sin tus plugins, sin tus hooks y sin ningún conector (ni Gmail, ni Drive, ni Canva). Solo tiene lo del repositorio: sus reglas, sus agentes revisores y sus órdenes.

### Lo que queda de ti

Copia las ROMs a `C:\ss-agente\recursos\roms\` y las partidas de referencia a `C:\ss-agente\recursos\partidas\`. No las marques de solo lectura: el atributo pasaría a las copias y la app no podría guardar en ellas. El agente trabaja siempre sobre copias. Las partidas salen en las capturas de los PR, así que usa partidas con un nombre de entrenador neutro. Después escribe `C:\ss-agente\recursos\recursos.json`, con rutas relativas a esa carpeta:

```json
{
  "roms": [{ "id": "soul-silver-es", "ruta": "roms/soul-silver-es.nds" }],
  "partidas": [{ "id": "totodile-segundo", "rom": "soul-silver-es", "ruta": "partidas/totodile.sav", "describe": "Al aire libre, Totodile en el 2.º hueco, pocos niveles" }]
}
```

**La configuración**, si quieres cambiar algo. Es opcional: sin `C:\ss-agente\config.json` se usan estos valores:

```json
{
  "ventana": { "desde": "01:00", "hasta": "07:30" },
  "ticketsPorNoche": 4,
  "minutosPorTicket": 120,
  "minutosMinimos": 30,
  "maxTurns": 150,
  "modelo": "sonnet",
  "esperaCiMinutos": 5,
  "propietario": null,
  "limiteUso": "usage limit|hit your limit|limit reached|limit will reset",
  "rutas": { "raiz": "C:\\ss-agente" }
}
```

- `propietario: null` es el usuario de `gh`. Solo se trabajan los issues que creó él y cuya etiqueta `ready-for-agent` puso él.
- `minutosMinimos`: no se empieza un ticket con menos tiempo que ese hasta el final de la ventana.
- `limiteUso`: el texto con el que `claude` dice que se ha llegado al límite de la suscripción.

**Deja la sesión abierta por la noche.** Puede estar bloqueada, pero no cerrada: la tarea solo corre con tu sesión iniciada, porque Electron necesita escritorio.

**Compartir cuenta tiene estas consecuencias:**

- si estás usando el PC durante la ventana, las ventanas de Electron del agente te salen en el escritorio;
- el agente gasta el mismo límite de la suscripción que tus sesiones de Claude Code;
- tu configuración personal no se carga, pero tus archivos sí están a su alcance;
- tu sesión de `gh` administra el repositorio, así que los rulesets solo protegen mientras las reglas `deny` frenen al agente. Lo aceptaste (ADR 0045).

**Windows Update (opcional).** En Configuración › Windows Update › Opciones avanzadas › Horas activas, pon unas que cubran la noche (por ejemplo, 00:00–09:00). Si no, un reinicio puede cortar la noche. No es grave: la noche siguiente lo recupera.

## Uso diario

- **Dar trabajo.** Pon `ready-for-agent` a un issue tuyo. Escribe en el cuerpo `Blocked by #N` si depende de otro, o usa las dependencias de GitHub. Cada noche se coge el de número más bajo que esté libre.
- **Por la mañana.** El resumen está en `C:\ss-agente\logs\<fecha>-resumen.md`, junto a los logs de cada ticket (`<fecha>-issue-<n>.jsonl`), el del orquestador y el de la tarea (`<fecha>-noche.log`).
  - Los issues cuyo PR se unió a `agentes` quedan cerrados con un comentario.
  - Los que necesitan a alguien tienen `needs-human` y un comentario que explica por qué.
- **Publicar.** Cuando quieras que llegue a los jugadores, abre el PR `agentes → main` y únelo con **merge commit**, como los demás. Con *squash*, `agentes` y `main` se separan.
- **Devolver un ticket a la cola.** Quita `needs-human` y la asignación. Si su rama ya tiene trabajo, el agente sigue desde ella.
- **Probar a mano**, desde `C:\ss-agente\ss-link`:
  - `pnpm --filter @ss-link/tools agentes -- --simular`: lo recorre todo sin lanzar a Claude ni escribir en GitHub.
  - `pnpm --filter @ss-link/tools agentes -- --un-ticket=<n>`: trabaja solo ese issue, a cualquier hora.
  - Se puede lanzar también desde una sesión de Claude Code. El orquestador quita al agente las variables que lo enlazarían con esa sesión (`agentEnv` en `claude.mjs`). Si no lo hiciera, el agente te pasaría sus peticiones de permiso en un diálogo que bloquea la orden si nadie contesta en 2 minutos. Sin ese enlace, decide su modo de permisos, como de noche.

## Qué hacer si…

- **Se fue la luz, se reinició Windows o se cerró la sesión.** La noche siguiente lo arregla al arrancar: lo que quedó a medias pasa a `needs-human` sin unirse, y los worktrees se borran. Si se cerró tu sesión, la tarea no corre hasta que la vuelvas a abrir.
- **La puesta al día `main → agentes` tiene conflicto.** El orquestador lo comenta en ese PR y no trabaja hasta que lo resuelvas.
- **Un test del núcleo falla de vez en cuando.** En el PC se ejecutan tests de `libretro-desktop` que la CI se salta. El agente debe crear un issue (sin `ready-for-agent`), no apagarlo.
- **Las capturas con la sesión bloqueada.** Si `--screenshot` no saca la imagen con la sesión bloqueada, apúntalo aquí; el agente usará entonces `headless`.

## Lo que protege `main`

Con una sola cuenta de GitHub, GitHub no distingue al agente de ti. Por eso hay cuatro capas, y ninguna basta sola:

1. **La puerta del push.** Con `SS_LINK_AGENTE=1`, solo deja publicar en ramas `agent/*`.
2. **Las reglas `deny` de `.claude/settings.json`.** No dejan unir PR, publicar en `main` ni en `agentes`, cambiar reglas ni poner `ready-for-agent`. Se ha comprobado que `claude -p --permission-mode bypassPermissions` las respeta. En las carpetas de trabajo sin «confiar», Claude Code ignora las reglas `allow`, pero no las `deny`.
3. **El orquestador.** Solo une `agent/issue-<n> → agentes` y `main → agentes`, por PR y con CI, y nunca un PR que toque el harness.
4. **Los rulesets de GitHub.**

Si algo se saltara las cuatro capas, el agente actuaría como tú: con tu sesión de `gh` (todos tus repositorios) y en tu cuenta de Windows. Lo aceptaste al elegir tu cuenta (ADR 0045).

## Prueba en el PC (con alguien delante, tras la fase 0)

Con un issue pequeño creado para la prueba:

1. `--simular` recorre la selección y el worktree sin lanzar a Claude ni escribir en GitHub.
2. Un ticket que se nota en el juego.
   - El agente usa una herramienta de `tools/` con las ROMs de `recursos`.
   - El PR lleva capturas.
   - La puerta lanza el `revisor-ligero`, que tiene que funcionar con `claude -p`.
3. Con la sesión bloqueada, `--screenshot` sigue sacando la imagen. Si no, apúntalo en «Qué hacer si…».
4. Un ticket imposible a propósito acaba en `needs-human` con un comentario útil, y el orquestador pasa al siguiente.
5. Un PR con la CI en rojo a propósito tiene un intento de arreglo y, al segundo fallo, pasa a `needs-human`.
6. Desde `claude -p` con `SS_LINK_AGENTE=1`, como si fuera el agente, fallan `git push origin main`, `gh pr merge` y un push a `agentes`.
7. Una noche completa con 2 o 3 tickets reales. Al día siguiente, el resumen cuadra con GitHub y no quedan worktrees ni procesos de Electron vivos.
