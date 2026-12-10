# Harness de IA del proyecto

Fecha: 2026-12-07
Estado: borrador para aprobación
Relacionado: `2026-12-07-arquitectura-hexagonal-plugins-design.md` (las reglas de capas que este harness comprueba vienen de ahí).

## Intención

ss-link lo van a desarrollar varios colaboradores, **todos con Claude Code**. Para que el proyecto escale sin degradarse, cada colaborador (y su agente) debe seguir el mismo método **sin depender de que se acuerde**:

- las decisiones de arquitectura quedan registradas (ADRs);
- cada desarrollo termina con **lint, tsc, build y tests** pasando;
- cada cambio que no sea minúsculo lo revisa **un agente con contexto limpio** antes de darse por terminado.

El harness vive **dentro del repositorio**: quien clona el proyecto lo tiene, sin instalar nada más.

## Objetivos

1. `CLAUDE.md` en la raíz (y uno breve por paquete) con lo que un agente necesita para trabajar bien en ss-link: arquitectura, reglas de capas, convenciones, flujo de trabajo.
2. **Comprobaciones automáticas** al terminar cada desarrollo: lint (incluidas las reglas de capas), tsc, build y tests.
3. **Revisión automática con contexto limpio** tras cada cambio no minúsculo, con un revisor que conoce las reglas de ss-link.
4. **ADRs** en `docs/adr/`, con una skill para crearlos y el revisor comprobando que no falten.
5. **Integración continua** en GitHub que repite las comprobaciones en cada PR y es la que manda.
6. **Skills de proyecto** para las tareas repetidas (crear un ADR, una funcionalidad, un juego o una versión de juego).

## Fuera de este proyecto

- Revisión antes de cada PR (decisión del usuario: basta la revisión tras cada cambio).
- Soporte de otros agentes (Codex, Cursor, Copilot...): todos los colaboradores usan Claude Code.
- Dependencias de plugins externos de Claude Code (p. ej. superpowers). Quien quiera puede usarlos por su cuenta.
- Publicar el repositorio en GitHub o configurar la protección de ramas: el usuario lo hace (ver "Requisitos previos").

## Anti-objetivos

- **Normas que solo existen en un texto.** Todo lo que diga "siempre" tiene un gancho o una comprobación que lo hace cumplir.
- **Revisar cambios minúsculos.** Gastaría tiempo y dinero sin aportar.
- **Un proceso tan pesado que se acabe saltando.** Una erratas no necesita diseño, plan ni revisión.
- **Un revisor genérico.** Debe juzgar con las reglas de ss-link (capas, capacidades, ADRs, versiones como datos).
- **Comprobaciones lentas en cada parada del agente.** En local se comprueba solo lo afectado; el repositorio completo, en la integración continua.

## Restricciones

- Claude Code como única herramienta de agentes.
- Windows como plataforma principal de desarrollo: los ganchos se escriben en Node (`.mjs`), no en bash.
- Monorepo pnpm (ver diseño de arquitectura).

## Enfoques considerados

| Opción | Ventajas | Inconvenientes |
|---|---|---|
| **A. Harness propio dentro del repositorio** (elegido) | Lo tiene quien clona; revisor con criterios de ss-link; el umbral de "minúsculo" se comprueba automáticamente; control total | Lo mantiene el equipo |
| B. Apoyarse en el plugin superpowers y añadir solo lo específico | Menos que escribir; método completo ya probado | Dependencia de un plugin ajeno que cambia por su cuenta; proceso pesado para tareas pequeñas |
| C. Solo un `CLAUDE.md` con normas | Mínimo | No garantiza el "siempre" |

**Elegido por el usuario: A**, tomando de superpowers las ideas que funcionaron (revisión con contexto limpio, ver fallar el test antes de arreglar, registrar decisiones), adaptadas.

## Diseño

### Estructura

```
CLAUDE.md                       reglas, arquitectura, flujo de trabajo
packages/*/CLAUDE.md            el contrato del paquete y sus reglas (breve)
.claude/
  settings.json                 ganchos y permisos del proyecto
  hooks/*.mjs                   comprobaciones y puerta de revisión
  agents/revisor.md             revisor con contexto limpio
  skills/adr/                   crear un ADR
  skills/nueva-funcionalidad/   esqueleto de un paquete features/*
  skills/nuevo-juego/           esqueleto de un motor o de una versión (datos)
docs/adr/                       ADRs numerados + plantilla
.github/workflows/ci.yml        comprobaciones en cada PR
```

### `CLAUDE.md`

Corto y operativo (un agente lo lee en cada sesión). Contiene:

- Qué es ss-link y la arquitectura en un párrafo, con enlace al diseño y a los ADRs.
- Las reglas de capas (qué paquete puede importar qué) y dónde se permite Node/Electron.
- Convenciones: código e identificadores en inglés; comentarios, documentación, ADRs y textos de la interfaz en español; TDD (el test se ve fallar antes de implementar); nunca versionar ROMs, partidas, BIOS ni núcleos.
- El flujo de trabajo: rama por cambio, comprobaciones, revisión, PR.
- Cuándo hace falta un ADR.

Cada paquete tiene su propio `CLAUDE.md` breve (Claude Code lo carga al trabajar en esa carpeta): qué ofrece, qué capacidades o puertos usa y qué no debe hacer.

### Comprobaciones antes de cada commit

**El commit es el momento de "terminado".** No se usa el gancho `Stop` como puerta, porque salta al final de cada turno del agente: también cuando hace una pregunta, presenta un plan o se para a propósito con un test en rojo (TDD). Bloquear ahí haría la conversación imposible y podría entrar en bucle.

- **Gancho de git `pre-commit`** (ver ADR 0012, que sustituye la primera idea de un gancho `PreToolUse` sobre el comando): calcula qué paquetes cambian en lo que se va a commitear, ejecuta **lint, tsc, build y tests** de esos paquetes y de los que dependen de ellos, y si algo falla bloquea el commit con el error resumido. Cuando el commit lo hace Claude Code (`CLAUDECODE=1`), además aplica la revisión (abajo); cuando lo hace una persona, solo comprueba.
- **Gancho `Stop` solo informativo**: si al acabar un turno hay cambios sin commitear que no pasan las comprobaciones, lo recuerda, pero no bloquea.
- **Rama base**: el punto de partida de la rama respecto a `main` (`git merge-base`), y `origin/main` cuando exista el repositorio en GitHub.

### Revisión con contexto limpio

**Cuándo** (criterio acordado con el usuario):

- **Sin revisión** (minúsculo): solo documentación o comentarios, formato, erratas, subidas de versión de dependencias sin cambios de código, o menos de ~20 líneas de código que no toquen ningún contrato.
- **Siempre con revisión**, aunque sea pequeño: cambios en puertos o capacidades del núcleo, formatos de red, configuración de las reglas de capas, o un paquete nuevo.

**Cómo se hace cumplir:** el mismo `pre-commit`, después de las comprobaciones, clasifica con ese criterio **todo lo cambiado en la rama desde la última revisión** (incluido lo que se va a commitear). Así, una serie de cambios pequeños acaba sumando y pidiendo revisión. Si hace falta revisión y **no existe un informe para ese estado exacto**, bloquea el commit y pide al agente que lance el revisor. El estado se identifica con una huella del diff; cualquier modificación posterior a la revisión vuelve a pedirla.

**Alcance y rondas:** el revisor ve lo cambiado desde la última revisión. Tras los arreglos, la segunda revisión cubre solo los arreglos. Como máximo **dos rondas**: si tras la segunda siguen quedando hallazgos críticos o importantes, el agente se detiene y se lo explica al colaborador humano en vez de seguir.

**Los informes son locales**, una carpeta por rama (`.claude/reviews/<rama>/`, ignorada por git): la revisión se hace cumplir en la máquina del colaborador, porque todos usan Claude Code. Al abrir el PR, el agente copia en su descripción el resumen de las revisiones y los hallazgos menores pendientes, para que queden a la vista del equipo.

**El revisor** (`.claude/agents/revisor.md`):

- Arranca sin el contexto de la conversación; recibe solo el diff, los documentos de diseño y los ADRs.
- Comprueba: corrección y casos límite; reglas de capas y de capacidades; que lo específico de una versión sea dato y no código; que los tests prueben comportamiento real; y si el cambio necesitaba un ADR y no lo trae.
- Clasifica cada hallazgo como crítico, importante o menor, y escribe su informe en un archivo ligado a la huella del diff. Ese archivo es el que mira el gancho.

**Qué pasa con los hallazgos:** el agente que desarrolló arregla los críticos e importantes, cada uno con un test que primero falla, en una sola pasada. Los menores se anotan en el informe. Si el arreglo cambia el diff, la huella cambia y el gancho vuelve a pedir revisión de lo nuevo.

### ADRs

- `docs/adr/NNNN-titulo.md`, formato corto (contexto, decisión, alternativas, consecuencias, estado), en español, con plantilla.
- **Hace falta un ADR** para: un puerto o capacidad nuevos o cambiados en el núcleo; un cambio en las reglas de capas; una dependencia externa nueva de peso; un cambio en el formato o protocolo de red; un tipo de plugin nuevo; cambiar una decisión ya registrada (el ADR viejo pasa a "sustituido por").
- Skill `/adr`: pregunta lo necesario y crea el archivo con el siguiente número.
- **ADRs iniciales**, a partir de lo decidido: arquitectura hexagonal; plugins propios registrados al compilar; capas y reglas de dependencia; monorepo pnpm; motor en proceso aparte con interfaz aislada; salas multijuego con formato común de familia; web posible con lo exclusivo de escritorio en adaptadores; versiones de juego como datos con identificación por huella; React; harness propio; criterio de revisión.

### Skills de proyecto

`/adr` se construye con el resto del harness. `/nueva-funcionalidad` y `/nuevo-juego` se construyen **al final de la migración**, cuando ya existen el formato del manifiesto, el registro de plugins y el de `versions/*.json` (los fija la migración), para no adivinarlos.

- `/adr`: ver arriba.
- `/nueva-funcionalidad`: crea `packages/features/<nombre>` con `logic`, `ui` y (opcional) `desktop`, manifiesto, tests de ejemplo y su `CLAUDE.md`, ya registrada en la app.
- `/nuevo-juego`: según el caso, crea un motor nuevo o añade una **versión** a un motor existente a partir de una ROM: calcula la huella SHA-1, lee la cabecera y crea el `versions/*.json`. Explica cómo encontrar direcciones con `tools/`.

### Integración continua

`.github/workflows/ci.yml` en cada PR y en `main`: instalación, `pnpm fetch-core` (descarga del núcleo; no `pnpm setup`, que es un comando propio de pnpm), lint, tsc, build y tests de todo el repositorio, en `windows-latest` (la plataforma principal; los tests que usan la DLL del núcleo corren ahí). Es la comprobación que manda: si falla, el PR no se une.

### Permisos del proyecto (`.claude/settings.json`)

Permitir sin preguntar los comandos habituales y seguros (pnpm test, lint, build, git status/diff/log...), y denegar los peligrosos (push forzado, borrar ramas remotas, `rm -rf` fuera del proyecto).

### Flujo de trabajo de un colaborador

1. Crea una rama para el cambio.
2. Desarrolla con su agente (con TDD, siguiendo `CLAUDE.md`).
3. Al terminar, el gancho comprueba y, si el cambio no es minúsculo, exige la revisión; el agente arregla lo importante.
4. Commit y PR. La integración continua repite las comprobaciones.
5. Se une a `main` cuando la integración continua está en verde.

### Requisitos previos (del usuario)

- Crear el repositorio en GitHub y subir el código.
- Activar la protección de `main`: PR obligatorio y la integración continua en verde para unir.

### Orden recomendado respecto a la arquitectura

El harness se monta **al principio de la migración a la nueva arquitectura**, para que la propia migración se haga ya con comprobaciones y revisiones:

1. Esqueleto del monorepo y herramientas (lint con reglas de capas, tsc, build, tests). Lo construye el plan de la arquitectura; este harness lo usa.
2. `CLAUDE.md`, ganchos, revisor, `/adr`, ADRs iniciales e integración continua.
3. Migración del código de la fase 1, paso a paso, bajo el harness.
4. Skills `/nueva-funcionalidad` y `/nuevo-juego`.

Ambos diseños se implementan con **un único plan** en ese orden.

## Cuándo está terminado

- Un agente que deja un error de tipos, un test roto o una importación que salta capas **no puede hacer commit**: el gancho lo bloquea con el error (probado a propósito). Un turno que acaba con un test en rojo a propósito no se bloquea.
- Un cambio de 3 líneas en un README se commitea sin revisión; un cambio de 50 líneas en una funcionalidad, o de 2 líneas en un puerto del núcleo, no se commitea hasta que existe el informe del revisor (probado a propósito). Tres cambios seguidos de 10 líneas piden revisión en el tercero.
- Modificar el código después de la revisión vuelve a pedirla.
- `/adr` crea un ADR numerado con la plantilla; existen los ADRs iniciales.
- La integración continua falla en un PR con un test roto y pasa en uno correcto.
- Un colaborador nuevo clona, ejecuta `pnpm install` y `pnpm fetch-core`, y su Claude Code ya tiene reglas, ganchos, revisor y skills sin configurar nada.

## Decisiones tomadas tras la revisión del diseño (del asistente)

- **La puerta es el commit, no el final de cada turno**, para no bloquear preguntas, planes ni el rojo de TDD.
- **La revisión cubre lo acumulado desde la última revisión**, con un máximo de dos rondas antes de pasar la decisión al humano.
- **Informes de revisión locales**, con resumen en la descripción del PR.
- **Las skills de esqueleto, al final de la migración**, cuando sus formatos existan.
- **Un solo plan de implementación** para arquitectura y harness.

## Lo que queda a criterio de quien lo construya

- Formato exacto del informe del revisor y de la huella del diff.
- Cómo se cuentan las "~20 líneas" (añadidas + borradas de código, excluyendo tests y documentación) y la lista exacta de rutas que cuentan como "contrato".
- Plantilla exacta de los ADRs.
- Herramienta para el gancho de git (`simple-git-hooks`, `husky` o un script propio).
- Redacción de `CLAUDE.md`, siempre que sea corto y cubra lo descrito.
