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
| `instalar.ps1` | La parte de Windows de la fase 0 |

Todo `tools/agentes/` es harness: cualquier cambio lleva la revisión completa, y un PR de agente que lo toque nunca se une solo.

## Fase 0: preparación (una vez)

### 1. Windows, desde tu cuenta y como administrador

Programas para todas las cuentas:

```powershell
winget install OpenJS.NodeJS.LTS   # Node 24
winget install Git.Git
winget install GitHub.cli
corepack enable                     # pnpm 10.34.9 sale del packageManager del repo
```

Después, en una consola nueva con permisos de administrador, desde una copia del repositorio:

```powershell
powershell -ExecutionPolicy Bypass -File tools\agentes\instalar.ps1
```

El script hace esto:

- crea la cuenta estándar `ss-agente` (te pide la contraseña);
- crea `C:\ss-agente\` con sus carpetas y deja `recursos\` en solo lectura para el agente;
- añade las exclusiones de Defender;
- configura que el PC no se suspenda enchufado;
- registra la tarea programada «ss-link agentes» a la 01:00, en la cuenta `ss-agente` y solo con su sesión iniciada.

Admite `-At 23:00` para cambiar la hora. Se puede repetir sin romper nada.

**Windows Update.** En Configuración › Windows Update › Opciones avanzadas › Horas activas, pon unas que cubran la noche (por ejemplo, 00:00–09:00). Si no, un reinicio puede cortar la noche. No es grave: la noche siguiente lo recupera.

### 2. GitHub, desde tu cuenta habitual

Estas órdenes van en tu propia terminal, no a través de Claude Code: las reglas `deny` del repositorio no se lo permiten a ningún agente. El token de `ss-agente` tampoco puede hacerlo.

```powershell
# La rama agentes, desde main
git fetch origin
git push origin origin/main:refs/heads/agentes

# Las etiquetas
gh label create ready-for-agent --color 0E8A16 --description "Listo para que lo trabaje un agente autónomo"
gh label create agente-trabajando --color FBCA04 --description "Un agente autónomo está trabajando en él"
gh label create needs-human --color D93F0B --description "El agente autónomo necesita a una persona"

# Unión automática en el repositorio
gh repo edit --enable-auto-merge

# Reglas: main y agentes solo por PR y con CI; ninguna se borra ni admite force-push
@'
{ "name": "main", "target": "branch", "enforcement": "active",
  "conditions": { "ref_name": { "include": ["refs/heads/main"], "exclude": [] } },
  "rules": [
    { "type": "deletion" }, { "type": "non_fast_forward" },
    { "type": "pull_request", "parameters": { "required_approving_review_count": 0, "dismiss_stale_reviews_on_push": false,
      "require_code_owner_review": false, "require_last_push_approval": false, "required_review_thread_resolution": false } },
    { "type": "required_status_checks", "parameters": { "strict_required_status_checks_policy": false,
      "required_status_checks": [ { "context": "checks" } ] } } ] }
'@ | gh api 'repos/{owner}/{repo}/rulesets' --method POST --input -

@'
{ "name": "agentes", "target": "branch", "enforcement": "active",
  "conditions": { "ref_name": { "include": ["refs/heads/agentes"], "exclude": [] } },
  "rules": [
    { "type": "deletion" }, { "type": "non_fast_forward" },
    { "type": "pull_request", "parameters": { "required_approving_review_count": 0, "dismiss_stale_reviews_on_push": false,
      "require_code_owner_review": false, "require_last_push_approval": false, "required_review_thread_resolution": false } },
    { "type": "required_status_checks", "parameters": { "strict_required_status_checks_policy": false,
      "required_status_checks": [ { "context": "checks" } ] } } ] }
'@ | gh api 'repos/{owner}/{repo}/rulesets' --method POST --input -
```

`checks` es el job de `.github/workflows/ci.yml`. Que `agentes` exija PR importa: la puerta y las reglas `deny` viven en archivos que el agente puede editar en su worktree, y sin esa regla un agente desviado podría publicar directamente en `agentes` un commit que ya tuviera la CI en verde.

### 3. Dentro de la cuenta `ss-agente`

Entra en la cuenta (Cambiar de usuario) y abre PowerShell.

**Token de GitHub.** En GitHub, en Settings › Developer settings › Fine-grained tokens, crea un token *fine-grained*:

- **Repository access:** solo `ss-link`.
- **Repository permissions:**
  - Contents: Read and write.
  - Issues: Read and write.
  - Pull requests: Read and write.
  - Actions: Read.
  - Metadata: Read, que se añade solo.
- **Account permissions:** Gists: Read and write.

Sin el permiso Workflows, el token no puede publicar cambios en `.github/workflows`, y eso es una barrera más.

```powershell
gh auth login --with-token   # pega el token y pulsa Ctrl+Z, Intro; no lo guardes en un archivo
gh auth setup-git            # git push usa ese token
gh auth status
# Comprueba que puede crear gists, que es donde van las capturas de los PR:
"prueba" | Out-File -Encoding utf8 $env:TEMP\prueba.md; gh gist create $env:TEMP\prueba.md; Remove-Item $env:TEMP\prueba.md
```

Si `gh gist create` falla con el token *fine-grained*, usa un token *classic* con los ámbitos `repo`, `gist` y `read:org`. Ten en cuenta que ese token alcanza **todos** tus repositorios, y apúntalo en el ADR 0045. Borra el gist de prueba en gist.github.com.

**Git**, con el nombre y el correo con los que quieras que salgan los commits del agente. Por ejemplo, la dirección *noreply* de GitHub:

```powershell
git config --global user.name "<nombre>"
git config --global user.email "<correo>"
```

**Claude Code**, con tu suscripción:

```powershell
irm https://claude.ai/install.ps1 | iex
claude          # inicia sesión y sal con /exit
claude --version
```

**El repositorio y los recursos:**

```powershell
git clone https://github.com/SamuelFriasNieto/ss-link C:\ss-agente\ss-link
cd C:\ss-agente\ss-link
pnpm install    # instala también los ganchos de git: la puerta
```

Copia las ROMs a `C:\ss-agente\recursos\roms\` y las partidas de referencia a `C:\ss-agente\recursos\partidas\`. Hazlo desde tu cuenta, porque `ss-agente` no puede escribir ahí. Las partidas salen en las capturas de los PR, así que usa partidas con un nombre de entrenador neutro. Después escribe `C:\ss-agente\recursos\recursos.json`, con rutas relativas a esa carpeta:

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

**Deja la sesión abierta.** Cierra las ventanas y pasa a tu cuenta con «Cambiar de usuario», sin cerrar la sesión. La tarea solo corre con la sesión de `ss-agente` iniciada, porque Electron necesita escritorio.

## Uso diario

- **Dar trabajo.** Pon `ready-for-agent` a un issue tuyo. Escribe en el cuerpo `Blocked by #N` si depende de otro, o usa las dependencias de GitHub. Cada noche se coge el de número más bajo que esté libre.
- **Por la mañana.** El resumen está en `C:\ss-agente\logs\<fecha>-resumen.md`, junto a los logs de cada ticket (`<fecha>-issue-<n>.jsonl`), el del orquestador y el de la tarea (`<fecha>-noche.log`).
  - Los issues cuyo PR se unió a `agentes` quedan cerrados con un comentario.
  - Los que necesitan a alguien tienen `needs-human` y un comentario que explica por qué.
- **Publicar.** Cuando quieras que llegue a los jugadores, abre el PR `agentes → main` y únelo con **merge commit**, como los demás. Con *squash*, `agentes` y `main` se separan.
- **Devolver un ticket a la cola.** Quita `needs-human` y la asignación. Si su rama ya tiene trabajo, el agente sigue desde ella.
- **Probar a mano**, desde `C:\ss-agente\ss-link` en la cuenta `ss-agente`:
  - `pnpm --filter @ss-link/tools agentes -- --simular`: lo recorre todo sin lanzar a Claude ni escribir en GitHub.
  - `pnpm --filter @ss-link/tools agentes -- --un-ticket=<n>`: trabaja solo ese issue, a cualquier hora.
  - Se puede lanzar también desde una sesión de Claude Code. El orquestador quita al agente las variables que lo enlazarían con esa sesión (`agentEnv` en `claude.mjs`). Si no lo hiciera, el agente te pasaría sus peticiones de permiso en un diálogo que bloquea la orden si nadie contesta en 2 minutos. Sin ese enlace, decide su modo de permisos, como de noche.

## Qué hacer si…

- **Se fue la luz, se reinició Windows o se cerró la sesión.** La noche siguiente lo arregla al arrancar: lo que quedó a medias pasa a `needs-human` sin unirse, y los worktrees se borran. Si se cerró la sesión de `ss-agente`, la tarea no corre hasta que la vuelvas a abrir.
- **La puesta al día `main → agentes` tiene conflicto.** El orquestador lo comenta en ese PR y no trabaja hasta que lo resuelvas.
- **Un test del núcleo falla de vez en cuando.** En el PC se ejecutan tests de `libretro-desktop` que la CI se salta. El agente debe crear un issue (sin `ready-for-agent`), no apagarlo.
- **Las capturas con la sesión bloqueada.** Si `--screenshot` no saca la imagen con la sesión de `ss-agente` bloqueada, apúntalo aquí; el agente usará entonces `headless`.

## Lo que protege `main`

Con una sola cuenta de GitHub, GitHub no distingue al agente de ti. Por eso hay cuatro capas, y ninguna basta sola:

1. **La puerta del push.** Con `SS_LINK_AGENTE=1`, solo deja publicar en ramas `agent/*`.
2. **Las reglas `deny` de `.claude/settings.json`.** No dejan unir PR, publicar en `main` ni en `agentes`, cambiar reglas ni poner `ready-for-agent`. Se ha comprobado que `claude -p --permission-mode bypassPermissions` las respeta. En las carpetas de trabajo sin «confiar», Claude Code ignora las reglas `allow`, pero no las `deny`.
3. **El orquestador.** Solo une `agent/issue-<n> → agentes` y `main → agentes`, por PR y con CI, y nunca un PR que toque el harness.
4. **Los rulesets de GitHub.**

El token *fine-grained* limita el daño al repositorio `ss-link` si algo falla.

## Prueba en el PC (con alguien delante, tras la fase 0)

Con un issue pequeño creado para la prueba:

1. `--simular` recorre la selección y el worktree sin lanzar a Claude ni escribir en GitHub.
2. Un ticket que se nota en el juego.
   - El agente usa una herramienta de `tools/` con las ROMs de `recursos`.
   - El PR lleva capturas.
   - La puerta lanza el `revisor-ligero`, que tiene que funcionar con `claude -p`.
3. Con la sesión de `ss-agente` bloqueada, `--screenshot` sigue sacando la imagen. Si no, apúntalo en «Qué hacer si…».
4. Un ticket imposible a propósito acaba en `needs-human` con un comentario útil, y el orquestador pasa al siguiente.
5. Un PR con la CI en rojo a propósito tiene un intento de arreglo y, al segundo fallo, pasa a `needs-human`.
6. Desde `ss-agente`, como si fuera el agente, fallan `git push origin main`, `gh pr merge` y un push a `agentes`.
7. Una noche completa con 2 o 3 tickets reales. Al día siguiente, el resumen cuadra con GitHub y no quedan worktrees ni procesos de Electron vivos.
