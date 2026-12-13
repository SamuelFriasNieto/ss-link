# ss-link

App de escritorio (y, algún día, web) para jugar a juegos de consola con amigos por internet, al estilo de LinkCable. Hoy: Pokémon SoulSilver en DS con el núcleo libretro melonDS DS. Arquitectura hexagonal con plugins.

- Diseño de la arquitectura: `docs/superpowers/specs/2026-12-07-arquitectura-hexagonal-plugins-design.md`
- Diseño de este harness: `docs/superpowers/specs/2026-12-07-harness-ia-design.md`
- Decisiones: `docs/adr/` (léelas antes de cambiar algo de arquitectura)

## Capas (ADR 0003, las comprueba `pnpm lint`)

```
core                 ← nada                 núcleo: puertos, capacidades, eventos, sesión, plugins
systems/<consola>    → core                 mapa de memoria y cabecera de ROM (nds…)
families/<familia>   → core                 lo común a juegos que hablan entre sí (pokemon…); src/ui (React) opcional
engines/<motor>      → core, systems, families   el código de un grupo de juegos + versions/*.json
features/<función>   → core, families       src/logic (motor), src/ui (React), src/desktop (opcional)
adapters/<adaptador> → core (+ plataforma)  libretro, almacenamiento, canal de mensajes…
apps/<app>           → todo                 raíz de composición (apps/desktop)
```

- **Plataforma** (`node:*`, `electron`, `koffi`): solo en `adapters/*`, `apps/*` y `src/desktop/` de una funcionalidad.
- **React/DOM**: solo en `apps/*` y en `src/ui/` de una funcionalidad o de una familia (ADR 0022).
- Una funcionalidad o un motor **nunca importa otra funcionalidad ni otro motor** (sí su familia y su sistema, según la tabla): se hablan por capacidades, eventos y puertos del núcleo.
- El núcleo **no sabe nada** de Pokémon ni de ninguna consola concreta.
- Lo específico de una **versión** de un juego es **dato** (`versions/*.json`), nunca código.

## Convenciones

- Código e identificadores en inglés; comentarios, documentación, ADRs y textos de la interfaz en español.
- TypeScript estricto. Paquetes solo-fuente (ADR 0004): sus `exports` apuntan a `src/*.ts`.
- **TDD**: escribe el test, **míralo fallar**, implementa lo mínimo, míralo pasar. Para un bug, primero el test que lo reproduce.
- Nunca versiones ROMs, partidas, BIOS ni núcleos (`*.nds`, `*.sav`, `cores/`, `bios/`). Para pruebas con el juego real usa una **copia** del `.sav`.
- Cada paquete tiene su `CLAUDE.md` breve con su contrato: léelo antes de tocarlo.

## Comandos

```bash
pnpm install          # dependencias (instala también el gancho pre-commit de git)
pnpm fetch-core       # descarga el núcleo melonDS DS a cores/
pnpm lint             # ESLint + reglas de capas
pnpm typecheck
pnpm test
pnpm build
pnpm --filter @ss-link/desktop start   # la app
pnpm --filter <paquete> test            # un paquete
```

## Flujo de trabajo

1. Una rama por cambio (`git switch -c <tipo>/<tema>`).
2. Desarrolla con TDD siguiendo estas reglas.
3. **Añade todo lo que va en el commit (`git add`) y haz commit.** El `pre-commit` de git ejecuta la puerta (`tools/harness/gate.mjs`, ADR 0012), uses Bash o PowerShell:
   - las comprobaciones se ejecutan sobre los archivos del disco, así que si hay cambios en disco que no van en el commit (archivos versionados modificados, o nuevos de código o configuración, sin `git add`), **el commit falla** y te los lista: añádelos si van en el commit o apártalos. Tras arreglar algo, vuelve a hacer `git add` antes de repetir el commit;
   - ejecuta lint, typecheck, tests y build de lo afectado; si algo falla, **el commit falla** con el error: arréglalo y vuelve a intentarlo;
   - si el cambio acumulado desde la última revisión de la rama **no es minúsculo**, el commit falla pidiendo revisión: lanza el subagente `revisor` con exactamente los valores `base`, `tree`, `round` y `report` que indica, espera su informe y repite el mismo commit.
4. Si el revisor marca hallazgos **críticos o importantes**, arréglalos (cada uno con un test que primero falla) y repite el commit: la puerta pedirá revisión de los arreglos, sean del tamaño que sean. Tras **dos rondas** con hallazgos, para y explícaselo al colaborador humano. Decide esa persona: para aceptar los hallazgos pendientes, edita el último informe de `.claude/reviews/<rama>/` (`blocking: false` y una nota `Decisión humana: …`) y el siguiente cambio sigue el criterio normal; para revisar la rama entera desde cero, borra esa carpeta.
5. Abre el PR con la plantilla: copia el resumen de las revisiones y los hallazgos menores pendientes. La integración continua repite las comprobaciones y es la que decide. **Unir a `main` un cambio de la app la publica sola** para todos los que la tienen instalada (ADR 0017): unir lo decide siempre el colaborador humano.

**Minúsculo** (sin revisión): solo docs/comentarios, formato, erratas, versiones de dependencias sin código, o menos de ~20 líneas de código sin tocar contratos. **Siempre con revisión**: puertos o capacidades del núcleo, formatos de red, un paquete nuevo, o el propio harness aunque sea una línea o un `.md` (`tools/harness/`, `tools/layers/`, `tools/release/`, `.claude/`, `.github/`, este `CLAUDE.md`, el `package.json` de la raíz, `eslint.config.mjs`, `tsconfig.base.json`).

Nunca uses `--no-verify`, `SKIP_SIMPLE_GIT_HOOKS` ni cambies `core.hooksPath` para saltarte la puerta. Los informes se guardan por rama en `.claude/reviews/<rama>/` (cada `/` del nombre de la rama pasa a `_`: `feat/x` → `feat_x`).

## Cuándo hace falta un ADR (usa `/adr`)

- Un puerto o una capacidad nuevos o cambiados.
- Un cambio en las reglas de capas (`tools/layers/rules.mjs`).
- Una dependencia externa nueva de peso.
- Un cambio en el formato o el protocolo de red.
- Un tipo de plugin nuevo.
- Cambiar una decisión ya registrada: el ADR viejo pasa a "Sustituido por NNNN".

El ADR va en el mismo cambio que lo implementa. El revisor comprueba que no falte.

## Investigar la memoria de un juego

`tools/` tiene un arranque sin ventana con volcados de RAM (que dice qué lee el motor en cada captura), una búsqueda de valores entre volcados y un buscador de cadenas de punteros estables. Ver "Cómo encontrar direcciones" en el README.
