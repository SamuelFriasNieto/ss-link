# Arquitectura hexagonal con plugins y harness de IA: plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Convertir ss-link en un monorepo pnpm con arquitectura hexagonal y plugins (núcleo, sistemas, familias, motores, funcionalidades, adaptadores, apps), con el motor en un `utilityProcess` y la interfaz React aislada, y montar el harness de IA (CLAUDE.md, ADRs, puerta de comprobaciones y revisión en cada commit, CI), conservando todo lo que hace la fase 1.

**Architecture:** Paquetes solo-fuente (TypeScript sin compilar, `exports` a `src/*.ts`) que resuelven Vitest, `tsc` y esbuild; solo `apps/desktop` se empaqueta con esbuild. Las reglas de capas las comprueba un script propio (`tools/layers`) sobre los `package.json` y los `import` de cada paquete. La puerta del harness es un script Node (`tools/harness/gate.mjs`) que Claude Code ejecuta antes de cada `git commit` (gancho `PreToolUse`) y git antes de cada commit (`simple-git-hooks`).

**Tech Stack:** Node 24, pnpm 10+ (vía corepack), TypeScript 5 estricto, Vitest 5, ESLint 10 + typescript-eslint 8, esbuild 0.28, React 19, Electron 45, koffi 3.4, simple-git-hooks 2, tsx.

**Spec:** `docs/superpowers/specs/2026-12-07-arquitectura-hexagonal-plugins-design.md` y `docs/superpowers/specs/2026-12-07-harness-ia-design.md`

## Global Constraints

- Reglas de dependencia entre capas (verbatim del diseño): `core` ← nada; `systems/*` → core; `families/*` → core; `engines/*` → core, systems/*, families/*; `features/*` → core, families/* (nunca engines/*, nunca otras features); `adapters/*` → core (+ bibliotecas de plataforma); `apps/*` → todo.
- APIs de plataforma (`node:*`, módulos nativos de Node, `electron`, `koffi`) solo en `adapters/*`, `apps/*` y `packages/features/*/src/desktop/**`. React/DOM solo en `apps/*` y `packages/features/*/src/ui/**`.
- El núcleo no contiene nada de Pokémon ni de una consola concreta.
- Código e identificadores en inglés; comentarios, documentación, ADRs y textos de la interfaz en español.
- Nunca se versionan ROMs, partidas, BIOS ni núcleos (`*.nds`, `*.sav`, `*.dsv`, `cores/`, `bios/`).
- El script de descarga del núcleo se llama `fetch-core` (`pnpm setup` es un comando propio de pnpm).
- Los ganchos se escriben en Node (`.mjs`), no en bash. Plataforma principal: Windows.
- La app debe funcionar y los tests pasar al final de cada tarea.
- Huella SHA-1 de SoulSilver España: `beaae88bb1dc7d09de5f393a67ef0559bde508c8`; código `IPGS`. Puntero al bloque de partida `0x021118C0`; equipo en `+0xA0`; posición en `+0x1244` (`mapId`, `warpId`, `x`, `y`, s32 cada uno).
- Criterio de revisión (verbatim): sin revisión si solo docs/comentarios, formato, erratas, subidas de versión sin código, o menos de ~20 líneas de código que no toquen ningún contrato; siempre con revisión si toca puertos o capacidades del núcleo, formatos de red, reglas de capas o crea un paquete. Máximo dos rondas.

## Review Focus

1. **El proceso del motor se cae** (fallo nativo de melonDS/koffi, como el que ya vimos con ROMs inválidas): la ventana debe mostrar un error y permitir cargar otra ROM, no quedarse congelada. → test en Task 11 (`EngineSupervisor` notifica `engine-crashed` cuando el proceso sale).
2. **Cerrar la ventana a mitad de partida**: la partida se escribe antes de que el proceso del motor termine. → test en Task 10 (`EngineHost.stop()` escribe el guardado en `Storage` antes de resolver) y en Task 11 (el supervisor espera al `stopped` con tiempo límite).
3. **Cargar una segunda ROM en la misma sesión de la app**: el núcleo no se reinicia dentro del mismo proceso; se crea un proceso nuevo por ROM. → test en Task 11 (cargar dos veces arranca dos procesos y mata el primero).
4. **La interfaz va más lenta que el motor**: los fotogramas no se acumulan; se queda el último. → test en Task 10 (`FrameMailbox` conserva solo el fotograma más reciente).
5. **La puerta del harness en un repositorio raro** (sin rama `main`, HEAD separado, rutas Windows, saltos de línea CRLF): nunca debe romperse dejando al agente sin poder hacer commit por un error del propio gancho. → tests en Task 4 (`resolveBase` sin `main`, rutas con `\`) y Task 5 (un error interno de la puerta nunca bloquea).

---

## Parte 1: base del monorepo y herramientas

### Task 1: Monorepo pnpm con la app de la fase 1 dentro

**Files:**
- Create: `pnpm-workspace.yaml`, `tsconfig.base.json`, `eslint.config.mjs`, `vitest.config.ts` (raíz, con `projects`), `.npmrc`
- Move: `src/`, `test/`, `data/`, `scripts/copy-static.mjs`, `tsconfig.json`, `vitest.config.ts` → `apps/desktop/`
- Modify: `package.json` (raíz: privado, `packageManager`, scripts recursivos), `scripts/setup.mjs` → `scripts/fetch-core.mjs`, `README.md`, `.gitignore`
- Create: `apps/desktop/package.json`

**Interfaces:**
- Produces: scripts raíz `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build`, `pnpm fetch-core`; cada paquete define los que le aplican (`lint`, `typecheck`, `test`, `build`). `tsconfig.base.json` con `strict`, `moduleResolution: "bundler"`, `module: "esnext"`, `resolveJsonModule`, `jsx: "react-jsx"`.

- [ ] **Step 1:** `corepack enable pnpm` (si falla por permisos, `npm i -g pnpm`) y `"packageManager": "pnpm@<versión instalada>"` en la raíz.
- [ ] **Step 2:** Mover la app actual tal cual a `apps/desktop` (sigue compilando con `tsc` a `dist/` y `electron .` dentro de esa carpeta). `cores/` se queda en la raíz; ajustar las rutas de la DLL y de `data/` en `apps/desktop`.
- [ ] **Step 3:** ESLint plano con `typescript-eslint` recomendado; `pnpm lint` en verde (arreglar lo que salte, sin cambiar comportamiento).
- [ ] **Step 4: Verificar**

Run: `pnpm install && pnpm fetch-core && pnpm lint && pnpm typecheck && pnpm test && pnpm build`
Expected: todo en verde; los 65 tests de la fase 1 pasan.

- [ ] **Step 5: Verificar la app**

Run: `pnpm --filter @ss-link/desktop start`, cargar la ROM.
Expected: igual que en la fase 1 (panel con mapa, X/Y y CHIKORITA).

- [ ] **Step 6: Commit**

```bash
git add -A && git commit -m "chore: monorepo pnpm con la app de la fase 1 en apps/desktop"
```

### Task 2: Comprobación de capas (`tools/layers`)

**Files:**
- Create: `tools/layers/rules.mjs`, `tools/layers/check.mjs`, `tools/layers/cli.mjs`, `tools/package.json` (`@ss-link/tools`)
- Test: `tools/layers/check.test.mjs`, fixtures en `tools/layers/fixtures/<caso>/packages/...`
- Modify: `package.json` raíz (`lint` = `eslint . && node tools/layers/cli.mjs`)

**Interfaces:**
- Produces:
  - `kindOf(pkgDir: string): 'core'|'system'|'family'|'engine'|'feature'|'adapter'|'app'|null` según la ruta (`packages/core`, `packages/systems/*`, `packages/families/*`, `packages/engines/*`, `packages/features/*`, `packages/adapters/*`, `apps/*`).
  - `ALLOWED_DEPS: Record<Kind, Kind[]>` (Global Constraints).
  - `checkRepo(root: string): Violation[]` con `Violation = { file: string; rule: 'dependency'|'platform'|'dom'|'escape'|'undeclared'; message: string }`.
  - CLI: imprime las violaciones en español y sale con código 1 si hay alguna.

Comprueba: (1) dependencias `@ss-link/*` declaradas en cada `package.json` contra `ALLOWED_DEPS`; (2) cada `import`/`require`/`import()` de los `.ts/.tsx` de `src/`: módulos de plataforma, React/DOM, importaciones relativas que salen de la carpeta del paquete, y paquetes `@ss-link/*` no declarados. Las rutas se normalizan (`\` → `/`).

- [ ] **Step 1: Tests que fallan**

```js
// fixtures: un caso por regla
expect(checkRepo(fx('ok'))).toEqual([]);
expect(rules(checkRepo(fx('feature-imports-engine')))).toEqual(['dependency']);
expect(rules(checkRepo(fx('feature-imports-feature')))).toEqual(['dependency']);
expect(rules(checkRepo(fx('core-imports-node')))).toEqual(['platform']);      // import 'node:fs'
expect(rules(checkRepo(fx('family-imports-koffi')))).toEqual(['platform']);
expect(checkRepo(fx('feature-desktop-imports-electron'))).toEqual([]);       // src/desktop/ permitido
expect(rules(checkRepo(fx('feature-logic-imports-react')))).toEqual(['dom']);
expect(checkRepo(fx('feature-ui-imports-react'))).toEqual([]);
expect(rules(checkRepo(fx('relative-escape')))).toEqual(['escape']);          // '../../other/src/x'
expect(rules(checkRepo(fx('undeclared-workspace-import')))).toEqual(['undeclared']);
expect(kindOf('packages\\engines\\pokemon-hgss')).toBe('engine');            // rutas Windows
```

- [ ] **Step 2:** Ejecutar `pnpm --filter @ss-link/tools test` → FAIL (módulo no existe).
- [ ] **Step 3:** Implementar `rules.mjs`, `check.mjs`, `cli.mjs`.
- [ ] **Step 4:** Tests en verde y `pnpm lint` en verde en el repo real.
- [ ] **Step 5: Commit** `feat(tools): comprobación de reglas de capas`

## Parte 2: harness de IA

### Task 3: CLAUDE.md, ADRs iniciales y skill `/adr`

**Files:**
- Create: `CLAUDE.md`, `docs/adr/0000-plantilla.md`, `docs/adr/0001-…` a `docs/adr/0012-…`, `.claude/skills/adr/SKILL.md`, `tools/adr/next.mjs`
- Test: `tools/adr/next.test.mjs`

**Interfaces:**
- Produces: `nextAdrPath(dir: string, title: string): string` → `docs/adr/NNNN-titulo-en-kebab.md` con el siguiente número (4 dígitos), título normalizado sin tildes.

ADRs iniciales (estado "Aceptado", fecha 2026-12-07; contexto, decisión, alternativas, consecuencias, sacados de los dos diseños): 0001 arquitectura hexagonal; 0002 plugins propios registrados al compilar; 0003 capas y reglas de dependencia; 0004 monorepo pnpm con paquetes solo-fuente y esbuild en las apps; 0005 motor en `utilityProcess` e interfaz aislada; 0006 salas multijuego con formato común de familia; 0007 web posible: plataforma solo en adaptadores, puertos opcionales y entrada `desktop`; 0008 versiones de juego como datos e identificación en tres niveles; 0009 capacidades con respaldo de familia; 0010 React; 0011 harness propio en el repositorio; 0012 puerta en el commit y criterio de revisión.

`CLAUDE.md` (≤ 120 líneas): qué es ss-link; mapa de capas y Global Constraints; dónde se permite plataforma/DOM; convenciones de idioma; TDD; nunca ROMs; flujo (rama → desarrollo → commit con puerta → PR); cuándo hace falta ADR (lista del diseño del harness); cómo funciona la puerta y qué hacer cuando pide revisión; enlaces a diseños y ADRs.

- [ ] **Step 1: Test que falla**

```js
expect(nextAdrPath(fx('con-0003'), 'Usar Zustand para el estado')).toBe('docs/adr/0004-usar-zustand-para-el-estado.md');
expect(nextAdrPath(fx('vacio'), 'Decisión ñandú')).toBe('docs/adr/0001-decision-nandu.md');
```

- [ ] **Step 2:** Ver que falla. **Step 3:** Implementar `next.mjs`. **Step 4:** Ver que pasa.
- [ ] **Step 5:** Escribir `CLAUDE.md`, plantilla, ADRs 0001–0012 y `SKILL.md` de `/adr` (pregunta título, contexto, decisión y alternativas; usa `next.mjs`; deja el ADR en "Propuesto" hasta que el humano lo acepte).
- [ ] **Step 6: Commit** `docs: CLAUDE.md, ADRs iniciales y skill /adr`

### Task 4: Lógica de la puerta: clasificar, huella y base

**Files:**
- Create: `tools/harness/git.mjs`, `tools/harness/classify.mjs`, `tools/harness/reviews.mjs`
- Test: `tools/harness/classify.test.mjs`, `tools/harness/reviews.test.mjs`, `tools/harness/git.test.mjs`

**Interfaces:**
- Produces:
  - `resolveBase(git: GitRunner): string` → `git merge-base HEAD origin/main`, si no `main`, si no el primer commit, si no el árbol vacío (`4b825dc642cb6eb9a060e54bf8d69288fbee4904`). Nunca lanza.
  - `indexTree(git): string` → `git write-tree` (huella del estado que se va a commitear).
  - `diffNumstat(git, from: string, to: string): FileChange[]` con `FileChange = { path: string; added: number; removed: number; status: 'A'|'M'|'D'|'R' }` (rutas normalizadas a `/`).
  - `classifyChange(changes: FileChange[]): { needsReview: boolean; reason: string }`.
  - `latestReport(dir: string): Report | null`, `reportFor(dir, tree): Report | null`, `consecutiveBlockingRounds(dir): number`; `Report = { tree: string; base: string; blocking: boolean; round: number; path: string }` leído del frontmatter de `.claude/reviews/<tree>.md`.
  - `GitRunner = (args: string[]) => string` (inyectable para tests).

`classifyChange`: es **contrato** cualquier cambio en `packages/core/src/**`, `packages/families/*/src/capabilities.ts`, `packages/families/*/src/wire/**`, `tools/layers/rules.mjs`, o un `package.json` nuevo (`status 'A'`) bajo `packages/`. **No cuenta como código**: `*.md`, `docs/**`, `pnpm-lock.yaml`, `**/*.test.*`, `**/test/**`, `**/fixtures/**`. Revisión si hay contrato o si las líneas de código (añadidas + borradas) son ≥ 20.

- [ ] **Step 1: Tests que fallan**

```js
expect(classifyChange([{ path: 'README.md', added: 3, removed: 0, status: 'M' }]).needsReview).toBe(false);
expect(classifyChange([{ path: 'packages/features/status-panel/src/logic/index.ts', added: 40, removed: 10, status: 'M' }]).needsReview).toBe(true);
expect(classifyChange([{ path: 'packages/core/src/ports.ts', added: 1, removed: 1, status: 'M' }]).needsReview).toBe(true);
expect(classifyChange([{ path: 'packages/x/src/a.ts', added: 15, removed: 0, status: 'M' }, { path: 'packages/x/src/a.test.ts', added: 90, removed: 0, status: 'A' }]).needsReview).toBe(false);
expect(classifyChange([{ path: 'packages/features/nueva/package.json', added: 10, removed: 0, status: 'A' }]).needsReview).toBe(true);
// git falso sin main ni origin/main → primer commit; sin commits → árbol vacío
expect(resolveBase(fakeGit({ firstCommit: 'abc' }))).toBe('abc');
expect(resolveBase(fakeGit({}))).toBe('4b825dc642cb6eb9a060e54bf8d69288fbee4904');
expect(diffNumstat(fakeGit({ numstat: '3\t1\tpackages\\x\\src\\a.ts' }), 'a', 'b')[0].path).toBe('packages/x/src/a.ts');
// informes
expect(reportFor(fx('reviews'), 'T2')).toMatchObject({ blocking: true, round: 1 });
expect(consecutiveBlockingRounds(fx('dos-rondas-bloqueantes'))).toBe(2);
```

- [ ] **Step 2:** Ver que fallan. **Step 3:** Implementar. **Step 4:** Ver que pasan.
- [ ] **Step 5: Commit** `feat(harness): clasificación de cambios, huella y base`

### Task 5: La puerta en Claude Code y en git

**Files:**
- Create: `tools/harness/gate.mjs`, `.claude/settings.json`
- Modify: `package.json` raíz (`simple-git-hooks: { "pre-commit": "node tools/harness/gate.mjs git-hook" }`, script `prepare: simple-git-hooks`), `.gitignore` (`.claude/reviews/`, `.claude/settings.local.json`)
- Test: `tools/harness/gate.test.mjs`

**Interfaces:**
- Consumes: Task 4.
- Produces: `runGate(mode: 'pre-tool' | 'stop' | 'git-hook', input: { command?: string }, deps: { git: GitRunner; run: (cmd: string) => { ok: boolean; output: string }; reviewsDir: string }): { exit: 0 | 2; message: string }`. El CLI lee el JSON de `stdin` (formato de los ganchos de Claude Code), llama a `runGate`, escribe `message` en `stderr` y sale con `exit`.

Comportamiento:
- `pre-tool`: si `command` no contiene `git commit`, `exit 0` sin hacer nada. Si lo contiene: (1) ejecuta `pnpm -r --filter "...[<base>]" run --if-present lint`, `typecheck`, `test`, `build` más `node tools/layers/cli.mjs`; si algo falla, `exit 2` con el error resumido (últimas 40 líneas); (2) si `reportFor(tree)` existe y no es bloqueante → `exit 0`; si es bloqueante → `exit 2` "arregla los hallazgos y vuelve a pedir revisión"; (3) si no hay informe, clasifica `diffNumstat(latestReport?.tree ?? base, tree)`; si necesita revisión y `consecutiveBlockingRounds ≥ 2` → `exit 2` "para y consulta al colaborador humano"; si necesita revisión → `exit 2` con la instrucción exacta: lanzar el subagente `revisor` con `base=<…> tree=<…> round=<n>`.
- `stop`: nunca bloquea; si hay cambios sin commitear y alguna comprobación falla, `exit 0` con un aviso (campo `systemMessage`).
- `git-hook`: solo las comprobaciones de (1), sin revisión.
- Cualquier excepción interna → `exit 0` con aviso "la puerta ha fallado: <error>" (nunca bloquea por un fallo propio).

`.claude/settings.json`: gancho `PreToolUse` con `matcher: "Bash"` → `node tools/harness/gate.mjs pre-tool`; gancho `Stop` → `node tools/harness/gate.mjs stop`; permisos `allow` para `pnpm lint/typecheck/test/build`, `git status/diff/log/write-tree`; `deny` para `git push --force*`, `git push -f*`, `git push * --delete*`.

- [ ] **Step 1: Tests que fallan**

```js
expect(runGate('pre-tool', { command: 'pnpm test' }, deps()).exit).toBe(0);
expect(runGate('pre-tool', { command: 'git commit -m x' }, deps({ checksFail: true })).exit).toBe(2);
expect(runGate('pre-tool', { command: 'git commit -m x' }, deps({ changes: big, reports: [] })).message).toMatch(/revisor.*base=.*tree=/s);
expect(runGate('pre-tool', { command: 'git commit -m x' }, deps({ changes: big, reports: [okReportForTree] })).exit).toBe(0);
expect(runGate('pre-tool', { command: 'git commit -m x' }, deps({ changes: big, reports: [blockingForTree] })).exit).toBe(2);
expect(runGate('pre-tool', { command: 'git commit -m x' }, deps({ changes: big, blockingRounds: 2 })).message).toMatch(/humano/);
expect(runGate('pre-tool', { command: 'git commit -m x' }, deps({ changes: readme3 })).exit).toBe(0);
expect(runGate('stop', {}, deps({ checksFail: true })).exit).toBe(0);
expect(runGate('pre-tool', { command: 'git commit -m x' }, deps({ gitThrows: true })).exit).toBe(0);
// acumulación: 3 cambios de 10 líneas desde la última revisión
expect(runGate('pre-tool', { command: 'git commit -m x' }, deps({ changesSinceLastReview: threeTimesTen })).exit).toBe(2);
```

- [ ] **Step 2:** Ver que fallan. **Step 3:** Implementar `gate.mjs` y `settings.json`. **Step 4:** Ver que pasan.
- [ ] **Step 5: Verificación real con Claude Code**: en una rama de prueba, pedir a Claude Code que haga commit de un error de tipos → bloqueado con el error; de 3 líneas en un README → pasa; de 50 líneas de código → pide el revisor. Comprobar en la documentación de ganchos de Claude Code el formato exacto de entrada/salida (`tool_input.command`, `exit 2` en `PreToolUse`, `systemMessage` en `Stop`) y ajustar.
- [ ] **Step 6: Commit** `feat(harness): puerta de comprobaciones y revisión en cada commit`

### Task 6: Revisor e integración continua

**Files:**
- Create: `.claude/agents/revisor.md`, `.github/workflows/ci.yml`, `.github/pull_request_template.md`
- Test: `tools/harness/revisor.test.mjs`

**Interfaces:**
- Consumes: formato de informe de Task 4.
- Produces: el revisor escribe `.claude/reviews/<tree>.md` con frontmatter `tree`, `base`, `round`, `blocking` (true si hay críticos o importantes) y las secciones Críticos / Importantes / Menores / ¿Hacía falta ADR?.

`revisor.md`: `tools: Read, Grep, Glob, Bash, Write`; instrucciones: revisar `git diff <base> <tree>` sin contexto previo; leer `CLAUDE.md`, los diseños y los ADRs; criterios: corrección y casos límite, capas y capacidades, lo específico de versión como dato, tests de comportamiento real, ADR necesario; escribir solo en `.claude/reviews/`. La plantilla de PR incluye "Resumen de las revisiones" y "Hallazgos menores pendientes".

`ci.yml`: en `pull_request` y `push` a `main`, `windows-latest`, Node 24, `corepack enable`, `pnpm install --frozen-lockfile`, `pnpm fetch-core`, `pnpm lint`, `pnpm typecheck`, `pnpm build`, `pnpm test`.

- [ ] **Step 1: Test que falla**: `revisor.test.mjs` comprueba que `revisor.md` tiene frontmatter válido (`name: revisor`, `tools` incluye `Write`) y que su plantilla de informe la parsea `reportFor` de Task 4.
- [ ] **Step 2:** Ver que falla. **Step 3:** Escribir los tres archivos. **Step 4:** Ver que pasa.
- [ ] **Step 5: Verificación real**: en la rama de prueba de Task 5, lanzar el revisor sobre un cambio grande; comprobar que escribe el informe y que entonces el commit pasa.
- [ ] **Step 6: Commit** `feat(harness): revisor del proyecto e integración continua`

## Parte 3: migración a la arquitectura

### Task 7: `@ss-link/core`

**Files:**
- Create: `packages/core/{package.json,CLAUDE.md,tsconfig.json}`, `packages/core/src/{index.ts,memory.ts,keys.ts,capabilities.ts,ports.ts,events.ts,plugin.ts,session.ts,sha1.ts}`
- Test: `packages/core/src/*.test.ts`

**Interfaces:**
- Produces (todo exportado desde `@ss-link/core`):
  - `Disposable = { dispose(): void }`; `Plugins = { systems: SystemPlugin[]; families: FamilyPlugin[]; engines: EnginePlugin[]; features: FeaturePlugin[] }`; `SessionIdentity = { rom: RomInfo; match: EngineMatch | null }`.
  - `MemoryRegion = { name: string; base: number; size: number }`; `class MemoryView { constructor(region: MemoryRegion, bytes: Uint8Array); contains(addr, len?); u8; u16; u32; bytes(addr, len) }` (como `Ram` de la fase 1, con la base de la región); `resolveChain(view: MemoryView, base: number, offsets: number[]): number | null`.
  - `Key<T> = { readonly id: string }`, `defineKey<T>(id: string): Key<T>`; `Unavailable = { unavailable: true; reason: string }`; `isUnavailable(x): x is Unavailable`.
  - `class CapabilityRegistry { provide<T>(key: Key<T>, impl: T, source: 'engine' | 'family'): Disposable; get<T>(key: Key<T>): T | Unavailable }` (gana `engine` sobre `family`; motivo por defecto "Ningún plugin ofrece <id>").
  - `class PortRegistry { set<T>(key: Key<T>, impl: T): void; get<T>(key: Key<T>): T | undefined }`.
  - Puertos (`ports.ts`): `EMULATOR: Key<Emulator>`, `MEMORY: Key<Memory>`, `STORAGE: Key<Storage>`, `UI_BRIDGE: Key<UiBridge>`, `NETWORK: Key<Network>` con:
    - `Emulator { load(rom: Uint8Array, path: string): AvInfo; runFrame(): void; setInput(s: InputState): void; onVideo(cb: (f: VideoFrame) => void): void; onAudio(cb: (s: Int16Array) => void): void; saveRam(): Uint8Array | null; writeSaveRam(d: Uint8Array): boolean; unload(): void }`, `AvInfo = { fps; sampleRate; width; height }`, `VideoFrame = { rgba: Uint8ClampedArray; width; height }`, `InputState = { buttons: number /* bit = id libretro */; pointer: { x: number; y: number; pressed: boolean } }`.
    - `Memory { regions(): MemoryRegion[]; read(region: string): MemoryView | null }`.
    - `Storage { get(key: string): Promise<Uint8Array | null>; put(key: string, data: Uint8Array): Promise<void> }`.
    - `UiBridge { channel<M>(pluginId: string): { post(msg: M): void; on(cb: (msg: M) => void): Disposable } }`.
    - `Network` (solo tipos, sin implementación): `join(room: string, hello: PeerHello): Promise<void>; leave(): void; send(to: string | '*', msg: unknown): void; on(cb: (from: string, msg: unknown) => void): Disposable`, `PeerHello = { protocol: number; systemId: string; familyId: string | null; engineId: string | null; versionId: string | null; capabilities: string[] }`.
  - `class EventBus<E extends Record<string, unknown>> { on<K>(name: K, cb): Disposable; emit<K>(name: K, payload: E[K]): void }`; eventos de núcleo `CoreEvents = { frame: number; 'session:start': SessionIdentity; 'session:end': void }`.
  - Plugins (`plugin.ts`): `RomHeader = { title: string; gameCode: string }`; `RomInfo = { sha1: string; header: RomHeader; systemId: string }`; `EngineMatch = { engineId: string; level: 'exact' | 'code' | 'prefix'; versionId: string | null; label: string }`; `SessionContext = { rom: RomInfo; match: EngineMatch | null; capabilities: CapabilityRegistry; ports: PortRegistry; events: EventBus<CoreEvents>; memory(region?: string): MemoryView | null }`;
    - `SystemPlugin { kind: 'system'; id; name; extensions: string[]; memoryMap: MemoryRegion[]; readHeader(rom: Uint8Array): RomHeader | null }`
    - `FamilyPlugin { kind: 'family'; id; name; appliesTo(rom: RomInfo): boolean; activate(ctx: SessionContext): Disposable }`
    - `EnginePlugin { kind: 'engine'; id; name; systemId; familyId; identify(rom: RomInfo): EngineMatch | null; activate(ctx: SessionContext, match: EngineMatch): Disposable }`
    - `FeaturePlugin { kind: 'feature'; id; name; requires: Key<unknown>[]; activate(ctx: SessionContext): Disposable }`
  - `sha1Hex(data: Uint8Array): Promise<string>` (con `globalThis.crypto.subtle`, válido en escritorio y web).
  - Sesión (`session.ts`): `identifyRom(rom: Uint8Array, path: string, plugins: Plugins): Promise<SessionIdentity | null>` (sistema por extensión y cabecera; `null` si ningún sistema la reconoce; gana el motor con mejor nivel `exact` > `code` > `prefix`); `startSession(id: SessionIdentity, plugins: Plugins, ports: PortRegistry): Session` con `Session { ctx: SessionContext; features: FeatureStatus[]; dispose(): void }`, `FeatureStatus = { id: string; name: string; available: boolean; reason?: string }`. Activa, en orden: familias que `appliesTo` → motor (si hay) → funcionalidades cuyas `requires` estén todas disponibles; las demás quedan `available: false` con el motivo de la primera que falte.

- [ ] **Step 1: Tests que fallan** (mover y adaptar `ram.test.ts` a `memory.test.ts`, y además):

```ts
// capacidades: el motor gana a la familia
reg.provide(PARTY_KEY, familyImpl, 'family'); reg.provide(PARTY_KEY, engineImpl, 'engine');
expect(reg.get(PARTY_KEY)).toBe(engineImpl);
expect(isUnavailable(reg.get(defineKey('x')))).toBe(true);
// identificación: exacta gana a prefijo
expect((await identifyRom(rom, 'a.nds', plugins))!.match).toMatchObject({ level: 'exact', engineId: 'e1' });
// sesión: funcionalidad sin su capacidad → no disponible con motivo
expect(startSession(ids, plugins, ports).features).toContainEqual({ id: 'f', name: 'F', available: false, reason: 'Ningún plugin ofrece x' });
// ROM sin motor: arrancan familias y las funcionalidades sin requisitos
expect(sha1Hex(new TextEncoder().encode('abc'))).resolves.toBe('a9993e364706816aba3e25717850c26c9cd0d89d');
```

- [ ] **Step 2:** Ver que fallan. **Step 3:** Implementar. **Step 4:** `pnpm --filter @ss-link/core test`, `pnpm lint` (capas) y `typecheck` en verde.
- [ ] **Step 5: Commit** `feat(core): núcleo con memoria, capacidades, puertos, eventos y sesión`

### Task 8: `@ss-link/system-nds` y `@ss-link/family-pokemon`

**Files:**
- Create: `packages/systems/nds/src/index.ts` (+ tests), `packages/families/pokemon/src/{index.ts,capabilities.ts,gen4/pk4.ts,gen4/text4.ts,gen4/party.ts,species.ts,wire/index.ts,fallback.ts}`, `packages/families/pokemon/data/{species-es.json,text4-int.json}`, `CLAUDE.md` de cada paquete
- Move: `apps/desktop/src/game/{pk4,text4,party,species}.ts` y sus tests, los dos JSON
- Test: tests movidos + `fallback.test.ts`, `index.test.ts` del sistema

**Interfaces:**
- Consumes: Task 7.
- Produces:
  - `ndsSystem: SystemPlugin` (`id: 'nds'`, `extensions: ['.nds']`, `memoryMap: [{ name: 'main', base: 0x02000000, size: 0x400000 }]`, `readHeader`: título en `0x00–0x0B`, código en `0x0C–0x0F`).
  - `capabilities.ts`: `PARTY: Key<PartyReader>` (`'pokemon.party'`), `POSITION: Key<PositionReader>` (`'pokemon.position'`); `PartyReader { read(): { mons: PartyMon[]; source: 'engine' | 'scan' } | Unavailable }`; `PositionReader { read(): { mapId: number; x: number; y: number } | Unavailable }`.
  - Gen 4: `decodePartyPk4`, `encodePartyPk4`, `PartyMon`, `PK4_PARTY_SIZE`, `decodeText4`, `encodeText4`, `readParty(view, addr)`, `findParties(view)`, `speciesName(id)` (mismas firmas que la fase 1, `Ram` → `MemoryView`; los JSON se importan, no se leen con `fs`).
  - `pokemonFamily: FamilyPlugin` (`id: 'pokemon'`, `appliesTo`: `systemId === 'nds'`); en `activate` ofrece `PARTY` con `source: 'scan'` (búsqueda genérica, como mucho cada 2 s mientras no encuentre; como `GameStateReader` de la fase 1).
  - `wire/index.ts`: `WIRE_PROTOCOL = 1`; `WirePokemon = { protocol: 1; format: 'pk4'; data: string /* base64 de los 236 bytes */ }`; `toWire(raw: Uint8Array): WirePokemon`, `fromWire(w: WirePokemon): Uint8Array` (rechaza protocolo o formato desconocidos); `WirePosition = { protocol: 1; world: string /* p. ej. 'johto', 'sinnoh' */; mapId: number; x: number; y: number }` y `sameWorld(a: WirePosition, b: WirePosition): boolean` (la presencia en el mapa solo se muestra si es `true`).

- [ ] **Step 1: Tests que fallan**: los movidos; `readHeader` de una cabecera con `IPGS`; `pokemonFamily` ofrece `PARTY` y lo encuentra en una RAM falsa con un equipo (`source: 'scan'`); `fromWire(toWire(raw))` es igual a `raw`; `fromWire({ protocol: 2, … })` lanza; `sameWorld` es `true` con `johto`/`johto` y `false` con `johto`/`sinnoh`.
- [ ] **Step 2–4:** fallar, implementar/mover, pasar; `pnpm lint` (ninguno importa `node:*`).
- [ ] **Step 5: Commit** `feat: sistema nds y familia pokemon (códecs gen 4, capacidades, formato de red)`

### Task 9: `@ss-link/engine-pokemon-hgss`

**Files:**
- Create: `packages/engines/pokemon-hgss/src/{index.ts,identify.ts,capabilities.ts,versions/index.ts}`, `packages/engines/pokemon-hgss/versions/soul-silver-es.json`, `CLAUDE.md`
- Delete (al final de la Task 12): `apps/desktop/data/roms/IPGS.json`, `apps/desktop/src/game/{addresses,state}.ts`
- Test: `identify.test.ts`, `capabilities.test.ts`

**Interfaces:**
- Consumes: Tasks 7 y 8.
- Produces:
  - Formato de versión: `{ "id": "soul-silver-es", "label": "Pokémon Edición Plata SoulSilver (España)", "sha1": "beaae88b…", "gameCode": "IPGS", "language": "es", "saveBlockPointer": "0x021118C0", "saveBlock": { "party": "0xA0", "location": "0x1244" } }`; `loadVersions(): HgssVersion[]` (importa los JSON de `versions/`).
  - `identifyHgss(rom: RomInfo, versions: HgssVersion[]): EngineMatch | null`: exacta por `sha1`; si no, `code` por `gameCode` igual (usa esa versión); si no, `prefix` para códigos que empiezan por `IPG` (SoulSilver) o `IPK` (HeartGold), `versionId: null`.
  - `hgssEngine: EnginePlugin` (`id: 'pokemon-hgss'`, `systemId: 'nds'`, `familyId: 'pokemon'`); `activate` ofrece `PARTY` (`source: 'engine'`) y `POSITION` solo si hay versión. Con nivel `code`, cada lectura pasa una comprobación de cordura (puntero dentro de la RAM; `mapId < 1000`, `x`, `y` en `0..65535`; equipo con cabecera válida); si falla devuelve `Unavailable` con motivo. Sin versión, `POSITION` no se ofrece, y el motivo de la sesión es "No hay datos para esta versión (<código>)".

- [ ] **Step 1: Tests que fallan**

```ts
expect(identifyHgss(rom({ sha1: 'beaae88bb1dc7d09de5f393a67ef0559bde508c8', code: 'IPGS' }), v)).toMatchObject({ level: 'exact', versionId: 'soul-silver-es' });
expect(identifyHgss(rom({ sha1: 'otro', code: 'IPGS' }), v)).toMatchObject({ level: 'code', versionId: 'soul-silver-es' });
expect(identifyHgss(rom({ sha1: 'otro', code: 'IPGE' }), v)).toMatchObject({ level: 'prefix', versionId: null });
expect(identifyHgss(rom({ sha1: 'otro', code: 'CPUS' }), v)).toBeNull();
// con los volcados de RAM reales no se puede en CI: RAM falsa con el bloque en 0x0227C2D8 y el puntero en 0x021118C0
expect(positionReader.read()).toEqual({ mapId: 60, x: 695, y: 399 });
expect(partyReader.read()).toMatchObject({ source: 'engine', mons: [{ species: 152, level: 5 }] });
// nivel 'code' con basura → no disponible, no datos falsos
expect(isUnavailable(positionReaderCode(garbageRam).read())).toBe(true);
```

- [ ] **Step 2–4:** fallar, implementar, pasar.
- [ ] **Step 5: Verificación con la ROM real** (si está disponible): `tools/headless` con una copia del `.sav` + `identifyRom` → `exact` y mapa/X/Y/equipo correctos.
- [ ] **Step 6: Commit** `feat(engine): motor pokemon-hgss con versiones como datos e identificación en tres niveles`

### Task 10: Adaptadores y anfitrión del motor

**Files:**
- Create: `packages/adapters/libretro-desktop/src/{index.ts,libretro.ts,libretro-types.ts,emulator.ts}`, `packages/adapters/storage-fs/src/index.ts`, `packages/adapters/ui-bridge-electron/src/index.ts`, `apps/desktop/src/engine/{host.ts,frame-mailbox.ts,protocol.ts}`
- Move: `apps/desktop/src/core/{libretro,libretro-types}.ts` y tests (incluido el de Electron) a `libretro-desktop`; `savefile.ts` → `storage-fs`
- Test: `emulator.test.ts`, `storage-fs` (escritura atómica, como `SaveFile`), `ui-bridge-electron/index.test.ts`, `host.test.ts`, `frame-mailbox.test.ts`

**Interfaces:**
- Consumes: Task 7 (puertos), Task 8 (`ndsSystem.memoryMap`).
- Produces:
  - `class LibretroEmulator implements Emulator, Memory { constructor(dllPath: string, dirs: { system: string; save: string }, regions: MemoryRegion[]) }` (región `main` = `retro_get_memory_size(2)`; copia siempre, sin `koffi.view`).
  - `class FsStorage implements Storage { constructor(root: string) }` (escritura atómica `.tmp` + renombrar; claves → rutas bajo `root`).
  - `createUiBridge(port: PortLike): UiBridge` y `PortLike = { postMessage(m: unknown, transfer?: Transferable[]): void; on(cb: (m: unknown) => void): Disposable }`; mensajes `{ t: 'plugin', id, msg }`.
  - `protocol.ts`: `ToEngine = { t: 'load'; romPath: string } | { t: 'input'; state: InputState } | { t: 'plugin'; id: string; msg: unknown } | { t: 'stop' }`; `FromEngine = { t: 'av'; av: AvInfo } | { t: 'frame'; rgba: ArrayBuffer; width: number; height: number } | { t: 'audio'; samples: ArrayBuffer } | { t: 'session'; label: string; level: EngineMatch['level'] | null; gameCode: string; features: FeatureStatus[] } | { t: 'plugin'; id: string; msg: unknown } | { t: 'error'; message: string } | { t: 'stopped' }`.
  - `class FrameMailbox { put(f: VideoFrame): void; take(): VideoFrame | null }` (solo el último).
  - `class EngineHost { constructor(deps: { emulator: Emulator & Memory; storage: Storage; post: (m: FromEngine, transfer?) => void; plugins: Plugins }); handle(m: ToEngine): Promise<void>; stop(): Promise<void> }`: en `load`, identifica, restaura la partida (`saves/<nombre>.sav`), arranca la sesión, emite `av` y `session`, y corre el bucle a `fps` (como mucho 3 fotogramas de recuperación; guardado cada 300 fotogramas si cambia). `stop()` escribe la partida en `Storage` y emite `stopped`.

- [ ] **Step 1: Tests que fallan** (además de los movidos):

```ts
const mb = new FrameMailbox(); mb.put(f1); mb.put(f2); expect(mb.take()).toBe(f2); expect(mb.take()).toBeNull();
// host con emulador y almacenamiento falsos
await host.handle({ t: 'load', romPath }); expect(posted.map(m => m.t)).toEqual(expect.arrayContaining(['av', 'session']));
await host.stop(); expect(storage.puts.at(-1)?.key).toBe('saves/juego.sav'); expect(posted.at(-1)).toEqual({ t: 'stopped' });
// bridge sobre un MessageChannel de node:worker_threads: lo enviado por un lado llega al canal del mismo plugin y no a otro
```

- [ ] **Step 2–4:** fallar, implementar/mover, pasar; el test del anfitrión libretro dentro de Electron sigue pasando.
- [ ] **Step 5: Commit** `feat: adaptadores libretro, almacenamiento y canal; anfitrión del motor`

### Task 11: App de escritorio con procesos separados e interfaz React

**Files:**
- Create: `apps/desktop/src/main/{main.ts,supervisor.ts}`, `apps/desktop/src/engine/entry.ts`, `apps/desktop/src/preload/preload.ts`, `apps/desktop/src/renderer/{index.html,main.tsx,App.tsx,Screen.tsx,audio.ts,audio-ring.ts,input.ts,engine-client.ts,features.ts}`, `apps/desktop/build.mjs`, `apps/desktop/src/plugins.ts`
- Delete: `apps/desktop/src/renderer/{app,loop,video,panel,explorer}.ts`, `apps/desktop/src/core/`, `apps/desktop/src/game/` (lo que quede), `scripts/copy-static.mjs`
- Test: `supervisor.test.ts`, `input.test.ts` (movido), `audio-ring.test.ts` (movido), `engine-client.test.ts`

**Interfaces:**
- Consumes: Tasks 7–10.
- Produces:
  - `plugins.ts` (raíz de composición, lista fija): sistemas `[ndsSystem]`, familias `[pokemonFamily]`, motores `[hgssEngine]`, funcionalidades `[statusPanelLogic, memoryExplorerLogic]` (estas dos llegan en la Task 12; aquí la lista se deja preparada vacía).
  - `class EngineSupervisor { constructor(spawn: () => ChildLike, onMessage: (m: FromEngine | { t: 'engine-crashed'; code: number }) => void); load(romPath: string): void; send(m: ToEngine): void; stop(timeoutMs?: number): Promise<void> }` con `ChildLike = { postMessage(m, transfer?); on('message' | 'exit', cb); kill(): void }`. Cada `load` mata el proceso anterior y crea uno nuevo; `stop` envía `stop` y espera `stopped` (por defecto 3000 ms) antes de matar.
  - Ventana: `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`; el preload expone `window.sslink = { pickRom(): Promise<string | null>; lastRom(): Promise<string | null> }` y reenvía el `MessagePort` con `window.postMessage`. Se mantiene `lockNavigation`.
  - `build.mjs`: esbuild de `main` (cjs, node, `external: ['electron']`), `engine/entry` (cjs, node, `external: ['koffi']`), `preload` (cjs, `external: ['electron']`), `renderer/main.tsx` (navegador, React) + copia de `index.html`/CSS; `pnpm --filter @ss-link/desktop start` = build + `electron .`.
  - Sonido en la ventana (`AudioRing` + Web Audio, como en la fase 1, alimentado por los mensajes `audio`); teclas y ratón igual que en la fase 1 (`Input` → mensajes `input`).

- [ ] **Step 1: Tests que fallan**

```ts
sup.load('a.nds'); sup.load('b.nds'); expect(spawned).toHaveLength(2); expect(spawned[0].killed).toBe(true);
children[0].emit('exit', 3221225477); expect(received).toContainEqual({ t: 'engine-crashed', code: 3221225477 });
// stop espera 'stopped'; sin respuesta, mata tras el tiempo límite
```

- [ ] **Step 2–4:** fallar, implementar, pasar.
- [ ] **Step 5: Verificación manual con la ROM**: la ventana no tiene Node (`typeof require === 'undefined'` en la consola); juego con imagen, sonido, teclado y táctil; guardar en el juego, cerrar, reabrir y continuar; cargar otra ROM sin cerrar la app.
- [ ] **Step 6: Commit** `feat(desktop): motor en utilityProcess e interfaz React aislada`

### Task 12: Funcionalidades `status-panel` y `memory-explorer`

**Files:**
- Create: `packages/features/status-panel/src/{logic/index.ts,ui/StatusPanel.tsx,messages.ts}`, `packages/features/memory-explorer/src/{logic/index.ts,logic/scanner.ts,ui/MemoryExplorer.tsx,messages.ts}`, `CLAUDE.md` de cada uno
- Move: `scanner.ts` (y test) a `memory-explorer/src/logic/`; lógica de `panel.ts`/`explorer.ts` a los componentes React
- Modify: `apps/desktop/src/plugins.ts`, `apps/desktop/src/renderer/features.ts`
- Test: `logic/*.test.ts`, `ui/*.test.tsx` (jsdom + React Testing Library)

**Interfaces:**
- Consumes: `PARTY`, `POSITION`, `speciesName`, `PartyMon` (Task 8); `UI_BRIDGE`, `CapabilityRegistry`, `isUnavailable` (Task 7).
- Produces:
  - `statusPanelLogic: FeaturePlugin` (`id: 'status-panel'`, `requires: []` porque muestra motivos en lugar de desactivarse): cada 6 fotogramas publica `StatusMsg = { position: { mapId; x; y } | { reason: string }; party: { mons: PartyMon[]; source: 'engine' | 'scan' } | { reason: string } }`.
  - `StatusPanel({ channel })`: mismos textos que la fase 1 (`Mapa N · X N · Y N`, `Mote (Especie) Nv. N — PS a/b`, "equipo encontrado automáticamente" si `source: 'scan'`), y el motivo cuando algo no está disponible.
  - `memoryExplorerLogic: FeaturePlugin` (`id: 'memory-explorer'`, `requires: []`): recibe `ExplorerCmd = { t: 'start'; width: Width } | { t: 'apply'; filter: Filter } | { t: 'pointers'; target: number }` y responde `ExplorerMsg = { t: 'count'; count: number; candidates: Candidate[] } | { t: 'pointers'; target: number; found: { addr: number; offset: number }[] } | { t: 'error'; message: string }`; refresca los candidatos cada 6 fotogramas. El escaneo corre en el motor, no en la ventana.
  - `MemoryExplorer({ channel })`: mismos controles que la fase 1; "Copiar JSON" usa `navigator.clipboard` y `fieldRefSnippet` (movido).
  - `features.ts` (ventana): `{ 'status-panel': StatusPanel, 'memory-explorer': MemoryExplorer }`; la ventana muestra el estado de `session.features` (disponible o motivo).

- [ ] **Step 1: Tests que fallan**

```ts
// logic con capacidades falsas
expect(lastMsg).toEqual({ position: { mapId: 60, x: 695, y: 399 }, party: { mons: [chikorita], source: 'engine' } });
expect(lastMsgWithoutPosition.position).toEqual({ reason: 'No hay datos para esta versión (IPGE)' });
// ui
render(<StatusPanel channel={fake([msg])} />); expect(screen.getByText('CHIKORITA (Chikorita) Nv. 5 — PS 20/20')).toBeTruthy();
expect(screen.queryByText(/automáticamente/)).toBeNull();
// el mote con HTML no se interpreta (como en la fase 1)
```

- [ ] **Step 2–4:** fallar, implementar/mover, pasar.
- [ ] **Step 5: Verificación manual con la ROM**: panel y explorador como en la fase 1 (andar cambia X/Y; entrar en casa cambia el mapa; CHIKORITA sin "automáticamente"; búsqueda "Ha subido en 1" reduce candidatos).
- [ ] **Step 6:** Borrar el código viejo de `apps/desktop/src/game` y `data/roms`; `grep -ri "pokemon\|pk4\|0x0200" packages/core/src` sin resultados.
- [ ] **Step 7: Commit** `feat: funcionalidades panel de estado y explorador de memoria como plugins`

### Task 13: Herramientas y documentación al día

**Files:**
- Modify: `tools/headless.js` → `tools/headless.ts` (ejecutado con `tsx`, usando `LibretroEmulator` y `identifyRom`), `tools/chains.py` (sin cambios de lógica), `README.md` (estructura, `pnpm fetch-core`, flujo de colaboración, cómo encontrar direcciones con la nueva estructura)
- Test: `tools/headless.test.ts` (solo el analizador del plan de pulsaciones: `parsePlan` rechaza pasos desconocidos)

- [ ] **Step 1–4:** test que falla, implementar, pasar; `tsx tools/headless.ts` con la ROM real (si está) vuelca RAM y capturas como antes.
- [ ] **Step 5: Commit** `chore: herramientas y README adaptados a la nueva estructura`

## Parte 4: skills de esqueleto

### Task 14: `/nueva-funcionalidad` y `/nuevo-juego`

**Files:**
- Create: `.claude/skills/nueva-funcionalidad/SKILL.md`, `.claude/skills/nuevo-juego/SKILL.md`, `tools/scaffold/feature.mjs`, `tools/scaffold/version.mjs`
- Test: `tools/scaffold/feature.test.mjs`, `tools/scaffold/version.test.mjs`

**Interfaces:**
- Consumes: estructura de `features/*` (Task 12), formato de versión (Task 9).
- Produces:
  - `scaffoldFeature(root: string, id: string, opts: { desktop: boolean }): string[]` → crea `packages/features/<id>/` (`package.json` `@ss-link/feature-<id>`, `src/logic/index.ts` con un `FeaturePlugin` vacío, `src/ui/<Nombre>.tsx`, `src/messages.ts`, `src/desktop/index.ts` si `desktop`, un test de ejemplo, `CLAUDE.md`) y lo añade a `apps/desktop/src/plugins.ts` y `renderer/features.ts`; devuelve las rutas creadas.
  - `versionFromRom(rom: Uint8Array, engineId: string, label: string): Promise<object>` → JSON de versión con `sha1`, `gameCode` y `language` (de la letra de región: `S` es, `E` en, `F` fr, `D` de, `I` it, `K` ko, `J` ja) y direcciones vacías por rellenar.

- [ ] **Step 1: Tests que fallan**: `scaffoldFeature(tmp, 'contador', { desktop: false })` crea los archivos y el resultado pasa `checkRepo` sin violaciones; `versionFromRom(romConCabecera('IPGS'), …)` → `{ gameCode: 'IPGS', language: 'es', sha1: <40 hex> }`.
- [ ] **Step 2–4:** fallar, implementar, pasar.
- [ ] **Step 5:** `SKILL.md` de ambas: cuándo usarlas, qué preguntan, qué scripts ejecutan, y para `/nuevo-juego` el procedimiento de `tools/` para encontrar direcciones.
- [ ] **Step 6: Commit** `feat(harness): skills /nueva-funcionalidad y /nuevo-juego`
