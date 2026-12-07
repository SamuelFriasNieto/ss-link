# ss-link

App de escritorio (y, algún día, web) para jugar a juegos de consola con amigos por internet, al estilo de LinkCable. Hoy: Pokémon SoulSilver en DS con el núcleo libretro melonDS DS. Arquitectura hexagonal con plugins.

- Diseño de la arquitectura: `docs/superpowers/specs/2026-12-07-arquitectura-hexagonal-plugins-design.md`
- Diseño de este harness: `docs/superpowers/specs/2026-12-07-harness-ia-design.md`
- Decisiones: `docs/adr/` (léelas antes de cambiar algo de arquitectura)

## Capas (ADR 0003, las comprueba `pnpm lint`)

```
core                 ← nada                 núcleo: puertos, capacidades, eventos, sesión, plugins
systems/<consola>    → core                 mapa de memoria y cabecera de ROM (nds…)
families/<familia>   → core                 lo común a juegos que hablan entre sí (pokemon…)
engines/<motor>      → core, systems, families   el código de un grupo de juegos + versions/*.json
features/<función>   → core, families       src/logic (motor), src/ui (React), src/desktop (opcional)
adapters/<adaptador> → core (+ plataforma)  libretro, almacenamiento, canal de mensajes…
apps/<app>           → todo                 raíz de composición (apps/desktop)
```

- **Plataforma** (`node:*`, `electron`, `koffi`): solo en `adapters/*`, `apps/*` y `src/desktop/` de una funcionalidad.
- **React/DOM**: solo en `apps/*` y `src/ui/` de una funcionalidad.
- Un plugin **nunca importa otro plugin**: se hablan por capacidades, eventos y puertos del núcleo.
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
3. **Haz commit.** El `pre-commit` de git ejecuta la puerta (`tools/harness/gate.mjs`, ADR 0012) con el índice real, uses Bash o PowerShell:
   - ejecuta lint, typecheck, tests y build de lo afectado; si algo falla, **el commit falla** con el error: arréglalo y vuelve a intentarlo;
   - si el cambio acumulado desde la última revisión de la rama **no es minúsculo**, el commit falla pidiendo revisión: lanza el subagente `revisor` con exactamente los valores `base`, `tree`, `round` y `report` que indica, espera su informe y repite el mismo commit.
4. Si el revisor marca hallazgos **críticos o importantes**, arréglalos (cada uno con un test que primero falla) y repite el commit: la puerta pedirá revisión de los arreglos, sean del tamaño que sean. Tras **dos rondas** con hallazgos, para y explícaselo al colaborador humano.
5. Abre el PR con la plantilla: copia el resumen de las revisiones y los hallazgos menores pendientes. La integración continua repite las comprobaciones y es la que decide.

**Minúsculo** (sin revisión): solo docs/comentarios, formato, erratas, versiones de dependencias sin código, o menos de ~20 líneas de código sin tocar contratos. **Siempre con revisión**: puertos o capacidades del núcleo, formatos de red, reglas de capas, o un paquete nuevo.

Nunca uses `--no-verify`, `SKIP_SIMPLE_GIT_HOOKS` ni cambies `core.hooksPath` para saltarte la puerta. Los informes se guardan por rama en `.claude/reviews/<rama>/`.

## Cuándo hace falta un ADR (usa `/adr`)

- Un puerto o una capacidad nuevos o cambiados.
- Un cambio en las reglas de capas (`tools/layers/rules.mjs`).
- Una dependencia externa nueva de peso.
- Un cambio en el formato o el protocolo de red.
- Un tipo de plugin nuevo.
- Cambiar una decisión ya registrada: el ADR viejo pasa a "Sustituido por NNNN".

El ADR va en el mismo cambio que lo implementa. El revisor comprueba que no falte.

## Investigar la memoria de un juego

`tools/` tiene un arranque sin ventana con volcados de RAM y un buscador de cadenas de punteros estables. Ver "Cómo encontrar direcciones" en el README.
