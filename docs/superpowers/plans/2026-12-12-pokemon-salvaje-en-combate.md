# Pokémon salvaje en combate — plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Durante un combate contra un Pokémon salvaje en HeartGold/SoulSilver, un panel nuevo muestra su tarjeta (naturaleza, stats, IVs, EVs y habilidad).

**Architecture:** La familia `pokemon` gana la habilidad en `PartyMon` y una capacidad nueva `BATTLE` (ADR 0024). El motor HG/SS la implementa leyendo la estructura del combate por un puntero de los datos de versión (`battlePointer`) o, sin él, buscándola por su forma. Una funcionalidad nueva, `encounter-panel`, lee `BATTLE` y pinta `MonSummary`.

**Tech Stack:** TypeScript estricto, pnpm workspaces (paquetes solo-fuente), Vitest, React 19 + Testing Library, ESLint con reglas de capas.

**Spec:** `docs/superpowers/specs/2026-12-12-pokemon-salvaje-en-combate-design.md`

## Global Constraints

- Capas (ADR 0003): la familia solo importa `@ss-link/core`; el motor, `core` y `family-pokemon`; la funcionalidad, `core` y `family-pokemon` (nunca el motor). React solo en `src/ui/`.
- Código e identificadores en inglés; comentarios, documentación, ADR y textos de la interfaz en español.
- TDD: escribe el test, **míralo fallar**, implementa lo mínimo, míralo pasar.
- Lo específico de una versión es **dato** (`versions/*.json`), nunca código.
- Los datos de la familia se **importan** (JSON), nunca se leen con `fs`.
- Interfaz: todo el texto como texto y sin `style={…}` (CSP). Las clases van en `apps/desktop/src/renderer/style.css`.
- Nunca versiones ROMs ni partidas. Para probar con el juego real, una **copia** del `.sav`.
- Commits: `git add` de todo lo del commit y `git commit`. La puerta del pre-commit ejecuta lint, typecheck, tests y build. Si pide revisión, lanza el subagente `revisor` con exactamente los `base`, `tree`, `round` y `report` que indica y repite el commit. Nunca `--no-verify`. Cada mensaje de commit termina con `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Datos medidos (HeartGold EU Rev 10, `IPKE`, SHA-1 `eb47ab4ba0326ae842135f62c7ec68cf85c9785f`): puntero al bloque de partida `0x02111880`, puntero a la estructura del combate `0x021D1110`. Dentro de la estructura: `+0x68` es el equipo de combate del jugador y `+0x6C` el del rival. Un equipo de combate tiene la misma forma que el del jugador (`u32` 6, `u32` n, 6 PK4 de 236 bytes): se lee con `readParty`.
- SoulSilver ES **no** lleva `battlePointer` hasta confirmarlo en un combate real: usa la búsqueda de respaldo.

## Mapa de archivos

| Archivo | Qué |
|---|---|
| `packages/families/pokemon/src/gen4/pk4.ts` | `PartyMon.ability` (byte `0x15`), descodificar y codificar |
| `packages/families/pokemon/src/testing.ts` | `partyMon` con `ability: 0` por defecto |
| `packages/families/pokemon/src/ability.ts` (+ test) | `abilityName(id)` |
| `packages/families/pokemon/data/abilities-es.json` | nombres 1–123 en español (generado) |
| `packages/families/pokemon/scripts/gen-abilities.mjs` | generador desde PokeAPI |
| `packages/families/pokemon/src/capabilities.ts` | `BattleReader`, `BATTLE` |
| `packages/families/pokemon/src/ui/MonSummary.tsx` (+ test nuevo) | `MonCard.ability?`, línea "Habilidad …" |
| `packages/families/pokemon/src/ui/PartyList.tsx` | exporta `useChartKind()` (la elección estrella/barras compartida) |
| `docs/adr/0024-…md` | ADR de `BATTLE` y la habilidad |
| `packages/engines/pokemon-hgss/src/versions/index.ts` | `battlePointer` opcional |
| `packages/engines/pokemon-hgss/versions/heart-gold-en.json` | versión nueva |
| `packages/engines/pokemon-hgss/src/battle.ts` (+ `battle.test.ts`) | localizar el combate y `battleReader` |
| `packages/engines/pokemon-hgss/src/index.ts` | ofrece `BATTLE` |
| `packages/features/encounter-panel/**` | funcionalidad nueva (lógica, mensajes, interfaz) |
| `apps/desktop/src/plugins.ts`, `renderer/features.ts`, `package.json`, `renderer/style.css` | registro y estilos |
| `CLAUDE.md` de familia, motor y funcionalidad | contratos al día |

---

### Task 1: La habilidad en `PartyMon` y su nombre en español

**Files:**
- Modify: `packages/families/pokemon/src/gen4/pk4.ts`
- Modify: `packages/families/pokemon/src/testing.ts`
- Create: `packages/families/pokemon/scripts/gen-abilities.mjs`
- Create: `packages/families/pokemon/data/abilities-es.json` (generado)
- Create: `packages/families/pokemon/src/ability.ts`, `packages/families/pokemon/src/ability.test.ts`
- Modify: `packages/families/pokemon/src/index.ts`
- Test: `packages/families/pokemon/src/gen4/pk4.test.ts`

**Interfaces:**
- Produces: `PartyMon.ability: number` (0 = ninguna o desconocida); `abilityName(id: number): string | null`; `partyMon(...)` devuelve `ability: 0` si no se le pasa.

- [ ] **Step 1: Test que falla (PK4).** Añade a `pk4.test.ts`:

```ts
test('la habilidad es el byte 0x15 del PK4 (bloque A) y sobrevive a codificar y descodificar', () => {
  const mon = partyMon({ pid: 0x1641a4af, species: 152, nickname: 'CHIKORITA', level: 5, hp: 20, maxHp: 20, ability: 65 });
  expect(decodePartyPk4(encodePartyPk4(mon))?.ability).toBe(65);
});
```

(importa `partyMon` de `../testing` si el archivo aún no lo hace).

- [ ] **Step 2: Ejecútalo y míralo fallar.** `pnpm --filter @ss-link/family-pokemon test -- pk4` → FAIL. Es un error de tipos o `undefined !== 65`.

- [ ] **Step 3: Implementa.** En `pk4.ts`:
  - en `PartyMon`, tras `nature`:

```ts
  /** Habilidad (número de Gen 3-4; 0 si no tiene). Ver `abilityName`. */
  ability: number;
```

  - en `OFF`, tras `evs: 0x18,`: `ability: 0x15,` (comentario: `/** Bloque A, +0x0D. */`);
  - en `decodePartyPk4`, en el objeto devuelto, tras `nature: pid % NATURES,`: `ability: dv.getUint8(OFF.ability),`;
  - en `encodePartyPk4`, tras `dv.setUint8(OFF.level, mon.level);`: `dv.setUint8(OFF.ability, mon.ability);`.

  En `testing.ts`, en el objeto por defecto de `partyMon`, añade `ability: 0,` antes de `...m`.

- [ ] **Step 4: Míralo pasar.** `pnpm --filter @ss-link/family-pokemon test` → PASS (todos).

- [ ] **Step 5: Generador de nombres.** Crea `scripts/gen-abilities.mjs`:

```js
// Genera data/abilities-es.json (habilidades 1-123, las de Gen 3-4, en español) desde los CSV de PokeAPI.
import { writeFileSync } from 'node:fs';

const URL = 'https://raw.githubusercontent.com/PokeAPI/pokeapi/master/data/v2/csv/ability_names.csv';
const ES = '7';
const MAX = 123;

const csv = await (await fetch(URL)).text();
const names = new Array(MAX + 1).fill('');
for (const line of csv.split(/\r?\n/).slice(1)) {
  const [id, lang, name] = line.split(',');
  if (lang === ES && Number(id) >= 1 && Number(id) <= MAX) names[Number(id)] = name;
}
const missing = names.slice(1).filter((n) => !n).length;
if (missing) throw new Error(`Faltan ${missing} nombres`);
writeFileSync('data/abilities-es.json', JSON.stringify(names) + '\n');
console.log(`data/abilities-es.json: ${MAX} habilidades`);
```

  Ejecútalo desde el paquete: `cd packages/families/pokemon && node scripts/gen-abilities.mjs`. Comprueba que `names[65]` es `"Espesura"` y `names[51]` es `"Vista Lince"`.

- [ ] **Step 6: Test que falla (nombre).** `src/ability.test.ts`:

```ts
import { describe, expect, test } from 'vitest';
import { abilityName } from './ability';

describe('abilityName', () => {
  test('nombre en español de las habilidades de Gen 4', () => {
    expect(abilityName(65)).toBe('Espesura');
    expect(abilityName(51)).toBe('Vista Lince');
    expect(abilityName(123)).toBeTruthy();
  });

  test.each([0, -1, 124, 1.5])('fuera de Gen 4 (%s): null', (id) => {
    expect(abilityName(id)).toBeNull();
  });
});
```

  Ejecútalo y míralo fallar (no existe el módulo).

- [ ] **Step 7: Implementa** `src/ability.ts`:

```ts
import names from '../data/abilities-es.json';

const NAMES = names as string[];

/** Nombre en español de una habilidad de Gen 3-4 (1–123), o null si no lo es. */
export function abilityName(id: number): string | null {
  return Number.isInteger(id) && id > 0 ? NAMES[id] || null : null;
}
```

  y en `src/index.ts` añade `export * from './ability';` (orden alfabético, el primero).

- [ ] **Step 8: Míralo pasar.** `pnpm --filter @ss-link/family-pokemon test` → PASS. Después, `pnpm typecheck` en la raíz: cualquier `PartyMon` literal de otros paquetes que no use `partyMon(...)` fallará por falta de `ability`; añádele `ability: 0`.

- [ ] **Step 9: Commit.**

```bash
git add packages/families/pokemon
git commit -m "feat(family-pokemon): la habilidad del PK4 y su nombre en español

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 2: La habilidad en la tarjeta y la elección de gráfica reutilizable

**Files:**
- Modify: `packages/families/pokemon/src/ui/MonSummary.tsx`
- Create: `packages/families/pokemon/src/ui/MonSummary.test.tsx`
- Modify: `packages/families/pokemon/src/ui/PartyList.tsx`, `packages/families/pokemon/src/ui/index.ts`
- Modify: `apps/desktop/src/renderer/style.css`

**Interfaces:**
- Consumes: `abilityName` (Task 1).
- Produces: `MonCard = WireMonDetails & { species: number; ability?: number }`; `useChartKind(): [ChartKind, (k: ChartKind) => void]`, exportado desde `@ss-link/family-pokemon/ui`.

- [ ] **Step 1: Test que falla.** `src/ui/MonSummary.test.tsx`:

```tsx
// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, test } from 'vitest';
import { type MonCard, MonSummary } from './MonSummary';

afterEach(cleanup);

const card: MonCard = {
  species: 163,
  nature: 0,
  form: 0,
  stats: { hp: 14, atk: 6, def: 6, spa: 5, spd: 7, spe: 6 },
  ivs: { hp: 31, atk: 0, def: 10, spa: 20, spd: 5, spe: 31 },
  evs: { hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0 },
};
const draw = (mon: MonCard) => render(<MonSummary mon={mon} id="c" chart="star" onChart={() => {}} />);

describe('tarjeta de un Pokémon', () => {
  test('con habilidad, la nombra en español', () => {
    draw({ ...card, ability: 51 });
    expect(screen.getByText('Habilidad Vista Lince')).toBeTruthy();
  });

  test('sin habilidad (lo que llega de un amigo) no hay línea de habilidad', () => {
    draw(card);
    expect(screen.queryByText(/^Habilidad/)).toBeNull();
  });

  test('una habilidad desconocida se dice como número', () => {
    draw({ ...card, ability: 200 });
    expect(screen.getByText('Habilidad #200')).toBeTruthy();
  });
});
```

  Ejecútalo (`pnpm --filter @ss-link/family-pokemon test -- MonSummary`) y míralo fallar.

- [ ] **Step 2: Implementa.** En `MonSummary.tsx`:
  - `import { abilityName } from '../ability';`
  - el tipo: `export type MonCard = WireMonDetails & { species: number; ability?: number };` (comentario: "`ability` solo la traen los Pokémon propios y los rivales: no viaja por la sala");
  - dentro de `<div className="mon-card-body">`, antes de `<table …>`:

```tsx
        {mon.ability !== undefined && mon.ability > 0 && (
          <p className="mon-card-ability">Habilidad {abilityName(mon.ability) ?? `#${mon.ability}`}</p>
        )}
```

  En `style.css`, junto a las reglas `.mon-card-*`:

```css
.mon-card-ability {
  margin: 0 0 4px;
}
```

- [ ] **Step 3: Míralo pasar.** `pnpm --filter @ss-link/family-pokemon test` → PASS.

- [ ] **Step 4: Test que falla (`useChartKind`).** Añade a `PartyList.test.tsx`:

```tsx
test('useChartKind comparte la elección con las listas', () => {
  function Probe() {
    const [chart, setChart] = useChartKind();
    return <button onClick={() => setChart('bars')}>{chart}</button>;
  }
  render(
    <>
      <Probe />
      <PartyList items={[items[0]]} />
    </>,
  );
  fireEvent.click(screen.getByRole('button', { name: 'star' }));
  fireEvent.mouseEnter(screen.getByText('Gator (Feraligatr) Nv. 50').closest('li')!);
  expect(within(screen.getByRole('tooltip')).getByRole('button', { name: 'Barras' }).getAttribute('aria-pressed')).toBe('true');
});
```

  (importa `useChartKind` desde `./PartyList`). Míralo fallar.

- [ ] **Step 5: Implementa.** En `PartyList.tsx`, tras `chartStore`:

```ts
/** La elección de estrella o barras, compartida por todas las tarjetas de la app (listas y paneles). */
export function useChartKind(): [ChartKind, (kind: ChartKind) => void] {
  return [useSyncExternalStore(chartStore.subscribe, chartStore.get), chartStore.set];
}
```

  y en `PartyList` cambia `const chart = useSyncExternalStore(chartStore.subscribe, chartStore.get);` por `const [chart, setChart] = useChartKind();`, y `onChart={chartStore.set}` por `onChart={setChart}`. En `ui/index.ts`: `export { CHART_STORAGE_KEY, PartyList, type PartyListItem, useChartKind } from './PartyList';`.

- [ ] **Step 6: Míralo pasar.** `pnpm --filter @ss-link/family-pokemon test` y `pnpm --filter @ss-link/feature-status-panel test` → PASS. En el panel de estado, tu equipo ya enseña la habilidad, porque `PartyMon` cumple `MonCard`.

- [ ] **Step 7: Commit.**

```bash
git add packages/families/pokemon apps/desktop/src/renderer/style.css
git commit -m "feat(family-pokemon): la habilidad en la tarjeta de cada Pokémon

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 3: Capacidad `BATTLE` y ADR 0024

**Files:**
- Modify: `packages/families/pokemon/src/capabilities.ts`
- Create: `docs/adr/0024-capacidad-battle-los-rivales-en-combate-y-la-habilidad-en-partymon.md` (con la skill `/adr`, que da el número)
- Modify: `packages/families/pokemon/CLAUDE.md`
- Test: `packages/families/pokemon/src/family.test.ts`

**Interfaces:**
- Produces:

```ts
export interface BattleReader {
  read(): { opponents: PartyMon[]; source: 'engine' | 'scan' } | Unavailable;
}
export const BATTLE = defineKey<BattleReader>('pokemon.battle');
```

- [ ] **Step 1: Test que falla.** En `family.test.ts`:

```ts
test('la capacidad de los rivales en combate se llama pokemon.battle', () => {
  expect(BATTLE.id).toBe('pokemon.battle');
});
```

  Antes, mira en `packages/core/src` cómo se llama la propiedad del nombre en lo que devuelve `defineKey` (`grep -n "export function defineKey" -A5 packages/core/src/*.ts`) y usa esa. Míralo fallar.

- [ ] **Step 2: Implementa.** En `capabilities.ts`:

```ts
export interface BattleReader {
  /**
   * Los rivales que están en el campo en este momento (1 en un combate individual, 2 en uno doble). Sin combate,
   * no disponible con motivo. `engine`: leído con los datos de la versión; `scan`: estructura encontrada buscando.
   * Dónde está el combate depende de cada juego: no hay respaldo genérico de familia.
   */
  read(): { opponents: PartyMon[]; source: 'engine' | 'scan' } | Unavailable;
}

export const BATTLE = defineKey<BattleReader>('pokemon.battle');
```

- [ ] **Step 3: Míralo pasar.**

- [ ] **Step 4: ADR.** Usa la skill `/adr` con el título "Capacidad BATTLE: los rivales en combate, y la habilidad en PartyMon". Contenido:
  - **Contexto:** se quiere ver la tarjeta del salvaje en combate. Se ha investigado HG EU (ver el spec): la estructura del combate, la copia vieja que queda al huir y el byte `0x15`.
  - **Decisión:**
    - `BATTLE` (`pokemon.battle`) devuelve una lista de rivales en el campo, para admitir más adelante los dobles y los entrenadores;
    - sin respaldo de familia (ADR 0009): lo ofrece cada motor;
    - en la fase 1, el motor de HG/SS solo da el rival si el equipo rival tiene un Pokémon;
    - `PartyMon.ability`, y `MonCard.ability` opcional y solo local: no cambia el formato de red (ADR 0015/0021);
    - `battlePointer`, dato de versión opcional del motor de HG/SS.
  - **Alternativas:**
    - buscar cualquier PK4 válido que no sea del equipo: enseña la copia vieja tras huir;
    - meter el rival en `PARTY`: mezcla dos cosas que cambian a ritmos distintos;
    - un `kind` ya ahora: aún no se sabe leer, y un dato inventado es peor que ninguno.
  - **Consecuencias:**
    - la fase 2 (entrenadores) ampliará `BATTLE` con `kind` y otro ADR;
    - otros juegos solo necesitan un motor que ofrezca `BATTLE`.

  Estado: "Propuesto".

- [ ] **Step 5: `CLAUDE.md` de la familia.** En "Contratos", añade `BATTLE` (rivales en el campo, sin respaldo de familia, ADR 0024). En "Gen 4", añade la habilidad a la lista de `PartyMon`. Añade `abilityName` (`data/abilities-es.json`, generado con `scripts/gen-abilities.mjs`). En la interfaz: `MonSummary` muestra la habilidad si el `MonCard` la trae, y `useChartKind` comparte la elección estrella/barras.

- [ ] **Step 6: Commit** (contrato del núcleo de la familia: la puerta pedirá revisión).

```bash
git add packages/families/pokemon docs/adr
git commit -m "feat(family-pokemon): capacidad BATTLE con los rivales en combate (ADR 0024)

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 4: `battlePointer` en los datos de versión y HeartGold EU

**Files:**
- Modify: `packages/engines/pokemon-hgss/src/versions/index.ts`
- Create: `packages/engines/pokemon-hgss/versions/heart-gold-en.json`
- Test: `packages/engines/pokemon-hgss/src/engine.test.ts`

**Interfaces:**
- Produces: `HgssVersion.battlePointer: number | null`; `VersionJson.battlePointer?: string`.

- [ ] **Step 1: Tests que fallan.** En `engine.test.ts`:
  - en el test "SoulSilver España está en los datos…", añade `battlePointer: null,` al objeto esperado;
  - en `describe('versiones')`:

```ts
  test('HeartGold Europa (inglés) está en los datos, con el puntero al combate', () => {
    expect(loadVersions()).toContainEqual({
      id: 'heart-gold-en',
      label: 'Pokémon HeartGold (Europa, inglés)',
      sha1: 'eb47ab4ba0326ae842135f62c7ec68cf85c9785f',
      gameCode: 'IPKE',
      language: 'en',
      saveBlockPointer: 0x02111880,
      saveBlock: { party: 0xa0, location: 0x1244 },
      battlePointer: 0x021d1110,
    });
  });
```

  - en `describe('parseVersions')`:

```ts
  test('battlePointer es opcional; si está, no puede ser 0 ni estar mal escrito', () => {
    expect(parseVersions([ok])[0].battlePointer).toBeNull();
    expect(parseVersions([{ ...ok, battlePointer: '0x021D1110' }])[0].battlePointer).toBe(0x021d1110);
    expect(() => parseVersions([{ ...ok, battlePointer: '0x0' }])).toThrow(/battlePointer/);
    expect(() => parseVersions([{ ...ok, battlePointer: 'x' }])).toThrow(/battlePointer/);
  });
```

  - en `describe('identifyHgss')`:

```ts
  test('HeartGold Europa, exacta por la huella', () => {
    expect(identifyHgss(rom('eb47ab4ba0326ae842135f62c7ec68cf85c9785f', 'IPKE'), v)).toMatchObject({ level: 'exact', versionId: 'heart-gold-en' });
  });
```

  Ejecuta `pnpm --filter @ss-link/engine-pokemon-hgss test` y míralo fallar.

- [ ] **Step 2: Implementa.**
  - `versions/heart-gold-en.json`:

```json
{
  "id": "heart-gold-en",
  "label": "Pokémon HeartGold (Europa, inglés)",
  "sha1": "eb47ab4ba0326ae842135f62c7ec68cf85c9785f",
  "gameCode": "IPKE",
  "language": "en",
  "saveBlockPointer": "0x02111880",
  "saveBlock": {
    "party": "0xA0",
    "location": "0x1244"
  },
  "battlePointer": "0x021D1110"
}
```

  - en `src/versions/index.ts`: `import heartGoldEn from '../../versions/heart-gold-en.json';` y `const RAW: VersionJson[] = [soulSilverEs, heartGoldEn];`;
  - en `HgssVersion`: `/** Dirección fija con el puntero a la estructura del combate; null si aún no se conoce (se busca). */ battlePointer: number | null;`;
  - en `VersionJson`: `battlePointer?: string;`;
  - en `parseVersions`, en el objeto: `battlePointer: v.battlePointer === undefined ? null : num(v.battlePointer, `${v.id}.battlePointer`, { nonZero: true }),`.

- [ ] **Step 3: Míralo pasar.** `pnpm --filter @ss-link/engine-pokemon-hgss test` → PASS.

- [ ] **Step 4: Commit.**

```bash
git add packages/engines/pokemon-hgss
git commit -m "feat(engine-hgss): HeartGold Europa y el puntero al combate como dato de versión

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 5: Leer el combate en el motor (`battle.ts`) y ofrecer `BATTLE`

**Files:**
- Create: `packages/engines/pokemon-hgss/src/battle.ts`, `packages/engines/pokemon-hgss/src/battle.test.ts`
- Modify: `packages/engines/pokemon-hgss/src/index.ts`, `packages/engines/pokemon-hgss/CLAUDE.md`

**Interfaces:**
- Consumes: `BATTLE`, `BattleReader`, `PartyReader`, `readParty`, `PARTY_CAPACITY`, `PartyMon` (familia); `HgssVersion.battlePointer` (Task 4).
- Produces:

```ts
export const BATTLE_LAYOUT: { player: 0x68; opponent: 0x6c };
export const NO_BATTLE = 'No hay combate';
export const NOT_WILD = 'No hay un salvaje en combate';
export interface BattleSides { player: PartyMon[]; opponent: PartyMon[] }
export function readBattle(view: MemoryView, root: number, playerPids: ReadonlySet<number>): BattleSides | null;
export type LocateBattle = (view: MemoryView, playerPids: ReadonlySet<number>) => BattleSides | null;
export function battleVia(pointer: number): LocateBattle;
export function findBattlePointer(view: MemoryView, playerPids: ReadonlySet<number>): number | null;
export function searchBattle(): LocateBattle;
export function battleReader(ctx: SessionContext, party: PartyReader, locate: LocateBattle, source: 'engine' | 'scan'): BattleReader;
```

- [ ] **Step 1: Tests que fallan.** `src/battle.test.ts`:

```ts
import { isUnavailable, MemoryView } from '@ss-link/core';
import { encodePartyPk4, type PartyReader } from '@ss-link/family-pokemon';
import { partyMon } from '@ss-link/family-pokemon/testing';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { battleReader, battleVia, findBattlePointer, NO_BATTLE, NOT_WILD, readBattle, searchBattle } from './battle';

const MAIN = { name: 'main', base: 0x02000000, size: 0x400000 };
const at = (addr: number) => addr - MAIN.base;
/** Direcciones de una sesión real de HeartGold EU. */
const POINTER = 0x021d1110;
const ROOT = 0x022c0284;
const PLAYER_PARTY = 0x022cad0c;
const ENEMY_PARTY = 0x022cb2dc;
/** La copia vieja del salvaje que queda al huir: un PK4 suelto, sin equipo ni puntero. */
const STALE = 0x022a77dc;

const chikorita = partyMon({ pid: 0x1641a4af, species: 152, nickname: 'CHIKORITA', level: 5, hp: 19, maxHp: 20, ability: 65 });
const hoothoot = partyMon({ pid: 0x80c7a1df, species: 163, nickname: 'HOOTHOOT', level: 2, hp: 14, maxHp: 14, ability: 51 });
const sentret = partyMon({ pid: 0x1234, species: 161, nickname: 'SENTRET', level: 3, hp: 15, maxHp: 15 });
const pids = new Set([chikorita.pid]);

function writeParty(dv: DataView, buf: Uint8Array, addr: number, mons: ReturnType<typeof partyMon>[]) {
  dv.setUint32(at(addr), 6, true);
  dv.setUint32(at(addr) + 4, mons.length, true);
  mons.forEach((m, i) => buf.set(encodePartyPk4(m), at(addr) + 8 + i * 236));
}

/** RAM en combate (o, con `inBattle: false`, como fuera de combate: en +0x6C hay un 1, no un puntero). */
function ram({ inBattle = true, enemies = [hoothoot], pointer = true, stale = false } = {}) {
  const buf = new Uint8Array(MAIN.size);
  const dv = new DataView(buf.buffer);
  if (pointer) dv.setUint32(at(POINTER), ROOT, true);
  if (inBattle) {
    dv.setUint32(at(ROOT + 0x68), PLAYER_PARTY, true);
    dv.setUint32(at(ROOT + 0x6c), ENEMY_PARTY, true);
    writeParty(dv, buf, PLAYER_PARTY, [chikorita]);
    writeParty(dv, buf, ENEMY_PARTY, enemies);
  } else {
    dv.setUint32(at(ROOT + 0x68), 0x02353250, true);
    dv.setUint32(at(ROOT + 0x6c), 1, true);
  }
  if (stale) buf.set(encodePartyPk4({ ...hoothoot, hp: 2 }), at(STALE));
  return new MemoryView(MAIN, buf);
}

describe('readBattle', () => {
  test('en combate: los dos equipos', () => {
    expect(readBattle(ram(), ROOT, pids)).toMatchObject({ player: [{ species: 152 }], opponent: [{ species: 163, ability: 51 }] });
  });

  test('fuera de combate: null', () => {
    expect(readBattle(ram({ inBattle: false }), ROOT, pids)).toBeNull();
  });

  test('si tu equipo no está en el primer lado, no es tu combate: null', () => {
    expect(readBattle(ram(), ROOT, new Set([0xdead]))).toBeNull();
  });

  test('un equipo con un Pokémon que no se descifra no vale', () => {
    const view = ram();
    view.raw.fill(0x5a, at(ENEMY_PARTY) + 8, at(ENEMY_PARTY) + 8 + 236);
    expect(readBattle(view, ROOT, pids)).toBeNull();
  });

  test('punteros fuera de la RAM: null', () => {
    const view = ram();
    new DataView(view.raw.buffer).setUint32(at(ROOT + 0x6c), 0x41414141, true);
    expect(readBattle(view, ROOT, pids)).toBeNull();
  });
});

describe('localizar el combate', () => {
  test('con el puntero de la versión', () => {
    expect(battleVia(POINTER)(ram(), pids)?.opponent).toHaveLength(1);
    expect(battleVia(POINTER)(ram({ inBattle: false }), pids)).toBeNull();
  });

  test('sin datos, encuentra el puntero fijo a la estructura', () => {
    expect(findBattlePointer(ram(), pids)).toBe(POINTER);
  });

  test('sin combate no encuentra nada, aunque quede la copia vieja del salvaje', () => {
    expect(findBattlePointer(ram({ inBattle: false, stale: true }), pids)).toBeNull();
  });

  describe('búsqueda recordada', () => {
    beforeEach(() => vi.useFakeTimers());
    afterEach(() => vi.useRealTimers());

    test('encuentra el combate y no vuelve a recorrer la RAM antes de tiempo', () => {
      const search = searchBattle();
      const out = ram({ inBattle: false });
      expect(search(out, pids)).toBeNull(); // busca y no hay
      expect(search(ram(), pids)).toBeNull(); // aún no toca volver a buscar
      vi.advanceTimersByTime(5000);
      expect(search(ram(), pids)?.opponent).toHaveLength(1);
    });
  });
});

describe('battleReader', () => {
  const party = (ok = true): PartyReader => ({ read: () => (ok ? { mons: [chikorita], source: 'engine' } : { unavailable: true, reason: 'x' }) });
  const ctx = (view: MemoryView | null) => ({ memory: () => view }) as never;

  test('un salvaje: su tarjeta completa', () => {
    const r = battleReader(ctx(ram()), party(), battleVia(POINTER), 'engine').read();
    expect(r).toMatchObject({ source: 'engine', opponents: [{ species: 163, level: 2, ability: 51, nickname: 'HOOTHOOT' }] });
  });

  test('sin combate, con motivo (y nunca la copia vieja)', () => {
    const r = battleReader(ctx(ram({ inBattle: false, stale: true })), party(), battleVia(POINTER), 'engine').read();
    expect(r).toEqual({ unavailable: true, reason: NO_BATTLE });
  });

  test('un equipo rival de varios (un entrenador): aún no, con motivo', () => {
    const r = battleReader(ctx(ram({ enemies: [hoothoot, sentret] })), party(), battleVia(POINTER), 'engine').read();
    expect(r).toEqual({ unavailable: true, reason: NOT_WILD });
  });

  test('sin memoria o sin equipo propio, no disponible', () => {
    expect(isUnavailable(battleReader(ctx(null), party(), battleVia(POINTER), 'engine').read())).toBe(true);
    expect(isUnavailable(battleReader(ctx(ram()), party(false), battleVia(POINTER), 'engine').read())).toBe(true);
  });
});
```

  Antes, comprueba que `unavailable(reason)` de `@ss-link/core` devuelve exactamente `{ unavailable: true, reason }` (`grep -n "export function unavailable" -A3 packages/core/src/*.ts`) y que `isUnavailable` se exporta desde `@ss-link/core`. Ejecuta `pnpm --filter @ss-link/engine-pokemon-hgss test -- battle` y míralo fallar.

- [ ] **Step 2: Implementa** `src/battle.ts`:

```ts
// El combate de HG/SS: una estructura en memoria dinámica, con un puntero fijo en cada versión (`battlePointer`).
// Dentro, cuatro punteros a equipos de combate: +0x68 el jugador, +0x6C el rival, +0x70 y +0x74 los otros dos de un
// combate doble (fase 2). Cada equipo de combate tiene la forma del equipo del jugador: se lee con `readParty`.
// Al huir, el juego deja una copia suelta y vieja del salvaje: aquí nunca vale un PK4 suelto, solo la estructura entera.
import { isUnavailable, type MemoryView, type SessionContext, unavailable } from '@ss-link/core';
import { type BattleReader, PARTY_CAPACITY, type PartyMon, type PartyReader, readParty } from '@ss-link/family-pokemon';

export const BATTLE_LAYOUT = { player: 0x68, opponent: 0x6c } as const;
export const NO_BATTLE = 'No hay combate';
export const NOT_WILD = 'No hay un salvaje en combate';

/** Recorrer los 4 MiB de memoria cuesta varios milisegundos: no se repite en cada lectura (como en save-block.ts). */
const RETRY_MS = 5000;

export interface BattleSides {
  player: PartyMon[];
  opponent: PartyMon[];
}

/** El puntero guardado en `addr`, si apunta dentro de la RAM. */
const pointerAt = (view: MemoryView, addr: number): number | null => {
  const p = view.u32(addr);
  return p !== null && p !== 0 && view.contains(p) ? p : null;
};

/** Un equipo de combate entero: todos sus Pokémon se descifran. */
const fullParty = (view: MemoryView, addr: number | null): PartyMon[] | null => {
  if (addr === null) return null;
  const mons = readParty(view, addr);
  return mons && mons.length === view.u32(addr + 4) ? mons : null;
};

/** Los dos lados del combate en `root`, si es un combate válido en el que está tu equipo; si no, null. */
export function readBattle(view: MemoryView, root: number, playerPids: ReadonlySet<number>): BattleSides | null {
  const player = fullParty(view, pointerAt(view, root + BATTLE_LAYOUT.player));
  const opponent = fullParty(view, pointerAt(view, root + BATTLE_LAYOUT.opponent));
  if (!player || !opponent || !player.some((m) => playerPids.has(m.pid))) return null;
  return { player, opponent };
}

/** Dónde está el combate ahora mismo (o null si no hay). */
export type LocateBattle = (view: MemoryView, playerPids: ReadonlySet<number>) => BattleSides | null;

/** Versión con datos: el puntero fijo está en su JSON. */
export const battleVia =
  (pointer: number): LocateBattle =>
  (view, pids) => {
    const root = pointerAt(view, pointer);
    return root === null ? null : readBattle(view, root, pids);
  };

/**
 * Versión sin datos: busca la estructura por su forma (dos punteros seguidos a equipos de combate, con tu equipo en el
 * primero) y después el primer puntero que la señala: los fijos van en memoria antes que los que se crean jugando.
 */
export function findBattlePointer(view: MemoryView, playerPids: ReadonlySet<number>): number | null {
  const { raw, region } = view;
  const dv = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
  const inRam = (p: number) => p >= region.base && p - region.base + 4 <= raw.byteLength;
  const isPartyHeader = (p: number) => inRam(p) && dv.getUint32(p - region.base, true) === PARTY_CAPACITY;
  let root: number | null = null;
  for (let off = 0; off + 8 <= raw.byteLength && root === null; off += 4) {
    // Filtro rápido: los dos punteros apuntan a algo que empieza como un equipo, antes de descifrar nada.
    if (!isPartyHeader(dv.getUint32(off, true)) || !isPartyHeader(dv.getUint32(off + 4, true))) continue;
    const candidate = region.base + off - BATTLE_LAYOUT.player;
    if (readBattle(view, candidate, playerPids)) root = candidate;
  }
  if (root === null) return null;
  for (let off = 0; off + 4 <= raw.byteLength; off += 4) if (dv.getUint32(off, true) === root) return region.base + off;
  return null;
}

/** Busca el puntero una vez y lo sigue como si fuera conocido; sin combate, vuelve a buscar como mucho cada RETRY_MS. */
export function searchBattle(): LocateBattle {
  let pointer: number | null = null;
  let lastSearch = -Infinity;
  return (view, pids) => {
    const known = pointer === null ? null : battleVia(pointer)(view, pids);
    if (known) return known;
    const now = Date.now();
    if (now - lastSearch < RETRY_MS) return null;
    lastSearch = now;
    pointer = findBattlePointer(view, pids) ?? pointer;
    return pointer === null ? null : battleVia(pointer)(view, pids);
  };
}

/** Fase 1: solo el rival de un combate contra un salvaje (el equipo rival tiene un único Pokémon). */
export function battleReader(ctx: Pick<SessionContext, 'memory'>, party: PartyReader, locate: LocateBattle, source: 'engine' | 'scan'): BattleReader {
  return {
    read() {
      const view = ctx.memory();
      if (!view) return unavailable('No hay memoria del juego');
      const own = party.read();
      if (isUnavailable(own)) return unavailable(NO_BATTLE);
      const battle = locate(view, new Set(own.mons.map((m) => m.pid)));
      if (!battle) return unavailable(NO_BATTLE);
      if (battle.opponent.length !== 1) return unavailable(NOT_WILD);
      return { opponents: battle.opponent, source };
    },
  };
}
```

  Nota: el puntero se recuerda aunque un combate termine (`?? pointer`). Fuera de combate apunta a otra cosa, `readBattle` lo descarta, y en el siguiente combate vuelve a valer sin buscar.

- [ ] **Step 3: Míralo pasar.** `pnpm --filter @ss-link/engine-pokemon-hgss test -- battle` → PASS. Si `findBattlePointer` encuentra un puntero distinto de `POINTER`, comprueba que el test no deja otro valor igual a `ROOT` antes en la RAM.

- [ ] **Step 4: Test de integración que falla.** En `engine.test.ts`, nuevo `describe`:

```ts
describe('BATTLE', () => {
  const HG = 'eb47ab4ba0326ae842135f62c7ec68cf85c9785f';
  const hg: EngineMatch = { engineId: 'pokemon-hgss', level: 'exact', versionId: 'heart-gold-en', label: 'HG EU' };
  const at = (addr: number) => addr - MAIN.base;

  /** HeartGold EU en combate contra un Hoothoot: bloque de partida y estructura del combate como en una sesión real. */
  function hgInBattle(): MemoryView {
    const buf = new Uint8Array(MAIN.size);
    const dv = new DataView(buf.buffer);
    const block = 0x0227c27c;
    const chikorita = partyMon({ pid: 1, species: 152, nickname: 'CHIKORITA', level: 5, hp: 20, maxHp: 20 });
    const party = (addr: number, mon: ReturnType<typeof partyMon>) => {
      dv.setUint32(at(addr), 6, true);
      dv.setUint32(at(addr) + 4, 1, true);
      buf.set(encodePartyPk4(mon), at(addr) + 8);
    };
    dv.setUint32(at(0x02111880), block, true);
    party(block + 0xa0, chikorita);
    dv.setUint32(at(0x021d1110), 0x022c0284, true);
    dv.setUint32(at(0x022c0284 + 0x68), 0x022cad0c, true);
    dv.setUint32(at(0x022c0284 + 0x6c), 0x022cb2dc, true);
    party(0x022cad0c, chikorita);
    party(0x022cb2dc, partyMon({ pid: 2, species: 163, nickname: 'HOOTHOOT', level: 2, hp: 14, maxHp: 14, ability: 51 }));
    return new MemoryView(MAIN, buf);
  }

  test('HeartGold Europa: el salvaje en combate, por el puntero de la versión', () => {
    const ctx: SessionContext = { rom: rom(HG, 'IPKE'), match: hg, capabilities: new CapabilityRegistry(), ports: new PortRegistry(), events: new EventBus<CoreEvents>(), memory: () => hgInBattle() };
    hgssEngine.activate(ctx, hg);
    const battle = ctx.capabilities.get(BATTLE);
    expect(!isUnavailable(battle) && battle.read()).toMatchObject({ source: 'engine', opponents: [{ species: 163, ability: 51 }] });
  });

  test('una versión sin battlePointer (SoulSilver ES) también ofrece BATTLE, buscando', () => {
    const battle = activate(exact, realLikeRam()).get(BATTLE);
    expect(isUnavailable(battle)).toBe(false);
  });
});
```

  (añade `BATTLE` al `import` de `@ss-link/family-pokemon`). Míralo fallar.

- [ ] **Step 5: Implementa** en `src/index.ts`:

```ts
import type { Disposable, EnginePlugin } from '@ss-link/core';
import { BATTLE, PARTY, POSITION, scanParty } from '@ss-link/family-pokemon';
import { battleReader, battleVia, searchBattle } from './battle';
import { partyReader, positionReader } from './capabilities';
// …
  activate(ctx, match) {
    const version = versions.find((v) => v.id === match.versionId);
    // Sin datos de esta versión (otro idioma o región) se busca el bloque de la partida (ADR 0018); si no aparece, el
    // equipo se busca como en cualquier otro juego de la familia.
    const locate = version ? blockAt(version.saveBlockPointer) : searchBlock(SAVE_LAYOUT);
    const layout = version?.saveBlock ?? SAVE_LAYOUT;
    const party = version ? partyReader(ctx, locate, layout) : partyReader(ctx, locate, layout, scanParty(ctx));
    // El combate: por su puntero si la versión lo trae; si no, buscando su estructura (ADR 0024).
    const battle = version?.battlePointer
      ? battleReader(ctx, party, battleVia(version.battlePointer), 'engine')
      : battleReader(ctx, party, searchBattle(), 'scan');
    const provided: Disposable[] = [
      ctx.capabilities.provide(PARTY, party, 'engine'),
      ctx.capabilities.provide(POSITION, positionReader(ctx, locate, layout), 'engine'),
      ctx.capabilities.provide(BATTLE, battle, 'engine'),
    ];
    return { dispose: () => provided.forEach((d) => d.dispose()) };
  },
```

- [ ] **Step 6: Míralo pasar.** `pnpm --filter @ss-link/engine-pokemon-hgss test` → PASS (también los tests de siempre).

- [ ] **Step 7: `CLAUDE.md` del motor.**
  - `hgssEngine` ofrece también `BATTLE` (`battle.ts`). Explica la estructura (`+0x68` y `+0x6C`; `+0x70` y `+0x74` para los dobles) y que con `battlePointer` en los datos se lee directo, y sin él se busca su forma y se recuerda el puntero (cada 5 s como mucho).
  - Nunca vale un PK4 suelto: al huir queda una copia vieja del salvaje.
  - Fase 1: solo cuando el equipo rival tiene un Pokémon.
  - Versiones: `heart-gold-en.json`. SS ES sin `battlePointer` (por confirmar: probablemente `0x021D1150`).

- [ ] **Step 8: Commit.**

```bash
git add packages/engines/pokemon-hgss
git commit -m "feat(engine-hgss): el rival salvaje en combate (BATTLE)

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 6: Funcionalidad `encounter-panel`

**Files:**
- Create (con el andamiaje): `packages/features/encounter-panel/{package.json,tsconfig.json,CLAUDE.md,src/messages.ts,src/logic/index.ts,src/logic/index.test.ts,src/ui/EncounterPanel.tsx}`
- Create: `packages/features/encounter-panel/src/ui/EncounterPanel.test.tsx`
- Modify (lo hace el andamiaje): `apps/desktop/src/plugins.ts`, `apps/desktop/src/renderer/features.ts`, `apps/desktop/package.json`

**Interfaces:**
- Consumes: `BATTLE`, `PartyMon`, `speciesName` (familia); `MonSummary`, `useChartKind` (`@ss-link/family-pokemon/ui`).
- Produces:

```ts
export type EncounterMsg = { opponents: PartyMon[] } | { reason: string };
export const ENCOUNTER_PANEL_ID = 'encounter-panel';
export const encounterPanelLogic: FeaturePlugin;
export function EncounterPanel(props: { channel: UiChannel<EncounterMsg> }): JSX.Element | null;
```

  (Cambio respecto al spec: el mensaje lleva `PartyMon`, que ya incluye mote, nivel y todo lo de `MonCard`, igual que `StatusMsg`. Así la lógica no importa nada de la interfaz.)

- [ ] **Step 1: Andamiaje.** `node tools/scaffold/feature.mjs encounter-panel` y `pnpm install`. Añade `"@ss-link/family-pokemon": "workspace:*"` a `dependencies` del `package.json` nuevo y pon de `description` "Panel del rival en combate: la tarjeta del Pokémon salvaje (naturaleza, stats, IVs, EVs y habilidad).". Vuelve a ejecutar `pnpm install`.

- [ ] **Step 2: Mensajes.** `src/messages.ts`:

```ts
import type { PartyMon } from '@ss-link/family-pokemon';

/** Lo que la lógica (motor) envía a la interfaz: los rivales en el campo, o por qué no hay. */
export type EncounterMsg = { opponents: PartyMon[] } | { reason: string };
```

- [ ] **Step 3: Test de la lógica que falla.** Sustituye `src/logic/index.test.ts`:

```ts
import { CapabilityRegistry, EventBus, PortRegistry, UI_BRIDGE, unavailable, type CoreEvents, type SessionContext, type UiBridge } from '@ss-link/core';
import { BATTLE } from '@ss-link/family-pokemon';
import { partyMon } from '@ss-link/family-pokemon/testing';
import { describe, expect, test } from 'vitest';
import type { EncounterMsg } from '../messages';
import { encounterPanelLogic } from './index';

const hoothoot = partyMon({ pid: 2, species: 163, nickname: 'HOOTHOOT', level: 2, hp: 14, maxHp: 14, ability: 51 });

function ctx() {
  const posted: EncounterMsg[] = [];
  const bridge: UiBridge = { channel: <M>() => ({ post: (m: M) => void posted.push(m as EncounterMsg), on: () => ({ dispose() {} }) }) };
  const ports = new PortRegistry();
  ports.set(UI_BRIDGE, bridge);
  const events = new EventBus<CoreEvents>();
  const c: SessionContext = { rom: { sha1: 'x', header: { title: 'T', gameCode: 'IPKE' }, systemId: 'nds' }, match: null, capabilities: new CapabilityRegistry(), ports, events, memory: () => null };
  let count = 0;
  const frames = (n: number) => {
    for (let i = 0; i < n; i++) events.emit('frame', ++count);
  };
  return { c, posted, frames };
}

describe('encounterPanelLogic', () => {
  test('cada 6 fotogramas envía el rival salvaje', () => {
    const { c, posted, frames } = ctx();
    c.capabilities.provide(BATTLE, { read: () => ({ opponents: [hoothoot], source: 'engine' }) }, 'engine');
    encounterPanelLogic.activate(c);
    frames(5);
    expect(posted).toEqual([]);
    frames(1);
    expect(posted).toEqual([{ opponents: [hoothoot] }]);
  });

  test('sin combate, envía el motivo', () => {
    const { c, posted, frames } = ctx();
    c.capabilities.provide(BATTLE, { read: () => unavailable('No hay combate') }, 'engine');
    encounterPanelLogic.activate(c);
    frames(6);
    expect(posted).toEqual([{ reason: 'No hay combate' }]);
  });

  test('si el juego no ofrece BATTLE, envía el motivo sin romperse', () => {
    const { c, posted, frames } = ctx();
    encounterPanelLogic.activate(c);
    frames(6);
    expect(posted).toHaveLength(1);
    expect('reason' in posted[0]).toBe(true);
  });
});
```

  Míralo fallar.

- [ ] **Step 4: Implementa** `src/logic/index.ts`:

```ts
import { type FeaturePlugin, isUnavailable, UI_BRIDGE } from '@ss-link/core';
import { BATTLE } from '@ss-link/family-pokemon';
import type { EncounterMsg } from '../messages';

export const ENCOUNTER_PANEL_ID = 'encounter-panel';
const REFRESH_EVERY_FRAMES = 6;

/** Rival en combate: cada 6 fotogramas lee BATTLE y envía los rivales a su interfaz, o el motivo si no hay. */
export const encounterPanelLogic: FeaturePlugin = {
  kind: 'feature',
  id: ENCOUNTER_PANEL_ID,
  name: 'Rival en combate',
  requires: [], // sin BATTLE manda el motivo en vez de desactivarse
  requiresPorts: [UI_BRIDGE],
  activate(ctx) {
    const channel = ctx.ports.get(UI_BRIDGE)!.channel<EncounterMsg>(ENCOUNTER_PANEL_ID);
    const read = (): EncounterMsg => {
      const cap = ctx.capabilities.get(BATTLE);
      const battle = isUnavailable(cap) ? cap : cap.read();
      return isUnavailable(battle) ? { reason: battle.reason } : { opponents: battle.opponents };
    };
    return ctx.events.on('frame', (n) => {
      if (n % REFRESH_EVERY_FRAMES === 0) channel.post(read());
    });
  },
};
```

  Míralo pasar: `pnpm --filter @ss-link/feature-encounter-panel test -- logic`.

- [ ] **Step 5: Test de la interfaz que falla.** `src/ui/EncounterPanel.test.tsx`:

```tsx
// @vitest-environment jsdom
import type { UiChannel } from '@ss-link/core';
import { partyMon } from '@ss-link/family-pokemon/testing';
import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, test } from 'vitest';
import type { EncounterMsg } from '../messages';
import { EncounterPanel } from './EncounterPanel';

afterEach(cleanup);

function channel() {
  let cb: (m: EncounterMsg) => void = () => {};
  const ch: UiChannel<EncounterMsg> = { post: () => {}, on: (f) => ((cb = f), { dispose: () => (cb = () => {}) }) };
  return { ch, send: (m: EncounterMsg) => act(() => cb(m)) };
}

const hoothoot = partyMon({ pid: 2, species: 163, nickname: 'HOOTHOOT', level: 2, hp: 14, maxHp: 14, ability: 51 });

describe('panel del rival en combate', () => {
  test('sin combate no enseña nada', () => {
    const { ch, send } = channel();
    const { container } = render(<EncounterPanel channel={ch} />);
    expect(container.textContent).toBe('');
    send({ reason: 'No hay combate' });
    expect(container.textContent).toBe('');
  });

  test('con un salvaje, su nombre, nivel y tarjeta con la habilidad', () => {
    const { ch, send } = channel();
    render(<EncounterPanel channel={ch} />);
    send({ opponents: [hoothoot] });
    expect(screen.getByRole('heading', { name: 'Hoothoot salvaje' })).toBeTruthy();
    expect(screen.getByText('Nv. 2 · PS 14/14')).toBeTruthy();
    expect(screen.getByText('Habilidad Vista Lince')).toBeTruthy();
  });

  test('al terminar el combate, desaparece', () => {
    const { ch, send } = channel();
    const { container } = render(<EncounterPanel channel={ch} />);
    send({ opponents: [hoothoot] });
    send({ reason: 'No hay combate' });
    expect(container.textContent).toBe('');
  });
});
```

  Antes, comprueba que `speciesName(163)` es `"Hoothoot"` (`data/species-es.json`) y ajusta el texto esperado si no. Míralo fallar.

- [ ] **Step 6: Implementa** `src/ui/EncounterPanel.tsx`:

```tsx
import type { UiChannel } from '@ss-link/core';
import { speciesName } from '@ss-link/family-pokemon';
import { MonSummary, useChartKind } from '@ss-link/family-pokemon/ui';
import { useEffect, useId, useState } from 'react';
import type { EncounterMsg } from '../messages';

/**
 * El rival salvaje del combate, con su tarjeta abierta: naturaleza, stats, IVs, EVs y habilidad. Fuera de combate no
 * enseña nada. Todo el texto va como texto.
 */
export function EncounterPanel({ channel }: { channel: UiChannel<EncounterMsg> }) {
  const [msg, setMsg] = useState<EncounterMsg | null>(null);
  const [chart, setChart] = useChartKind();
  const baseId = useId();
  useEffect(() => {
    const sub = channel.on(setMsg);
    return () => sub.dispose();
  }, [channel]);

  if (!msg || 'reason' in msg) return null;
  return (
    <>
      {msg.opponents.map((mon, i) => (
        <div key={`${mon.pid}-${i}`} className="encounter">
          <h2>{speciesName(mon.species)} salvaje</h2>
          <p className="mono">
            Nv. {mon.level} · PS {mon.hp}/{mon.maxHp}
          </p>
          <MonSummary mon={mon} id={`${baseId}-${i}`} chart={chart} onChart={setChart} />
        </div>
      ))}
    </>
  );
}
```

  Ten en cuenta que JSX junta `Nv. {mon.level} · PS …` en un solo nodo de texto con `getByText`. Si el test no lo encuentra, construye la cadena con una plantilla: `{`Nv. ${mon.level} · PS ${mon.hp}/${mon.maxHp}`}`.

- [ ] **Step 7: Míralo pasar.** `pnpm --filter @ss-link/feature-encounter-panel test` → PASS.

- [ ] **Step 8: Estilos.** `MonSummary` sale como `.mon-card`, pensado para flotar sobre la lista. Dentro de `.encounter` tiene que ir en su sitio. En `style.css`:

```css
.encounter .mon-card {
  position: static;
}
```

  Mira primero cómo están definidos `.party-mon` y `.mon-card` en `style.css` y anula solo lo que haga flotar la tarjeta (`position`, `top`, `left`, `z-index`, sombra si estorba).

- [ ] **Step 9: `CLAUDE.md` del paquete.** Sustituye el texto del andamiaje:

```md
# @ss-link/feature-encounter-panel

Funcionalidad "Rival en combate" (capa `feature`: depende de `core` y `family-pokemon`).

- `src/logic` (`./logic`, corre en el motor): `encounterPanelLogic`. Cada 6 fotogramas lee `BATTLE` (ADR 0024) y envía los rivales o el motivo. Sin `BATTLE` manda el motivo, no se desactiva. Nunca DOM ni React.
- `src/ui` (`./ui`, corre en la ventana): `EncounterPanel`. Fuera de combate no enseña nada; en combate, el nombre, el nivel y el `MonSummary` de cada rival, con la elección estrella/barras común (`useChartKind`).
- `src/messages.ts`: `EncounterMsg`, el contrato entre ambas partes. Solo local: no viaja por la sala.
- Fase 1: solo salvajes (lo decide el motor). Los entrenadores, con su casilla, llegarán en la fase 2.
```

- [ ] **Step 10: Comprueba todo.** `pnpm lint && pnpm typecheck && pnpm test && pnpm build` → todo verde.

- [ ] **Step 11: Commit** (paquete nuevo: la puerta pedirá revisión).

```bash
git add packages/features/encounter-panel apps/desktop pnpm-lock.yaml
git commit -m "feat(encounter-panel): la tarjeta del Pokémon salvaje en combate

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 7: Prueba con el juego real

**Files:** ninguno, salvo que la prueba destape algo. En ese caso, primero un test que lo reproduzca.

- [ ] **Step 1: Sin ventana (HeartGold EU).** Con una copia del `.sav` y un plan que entre en la hierba (el de la investigación: arrancar, caminar izquierda/derecha 10 veces, esperar 600 fotogramas), vuelca la RAM en combate. Después escribe un script desechable en el scratchpad que cree un `MemoryView` con el volcado y llame a `battleReader(…, battleVia(0x021D1110), 'engine')` y a `findBattlePointer`. Esperado: el salvaje con especie, nivel y habilidad correctos, y `findBattlePointer` = `0x021D1110`. Con el volcado tras huir: `No hay combate`.
- [ ] **Step 2: La app.** `pnpm --filter @ss-link/desktop start` con la ROM de HeartGold EU. Entra en la hierba hasta que salga un salvaje: el panel muestra su nombre, su nivel y la tarjeta con la habilidad. Huye: el panel desaparece. Tu equipo, en el panel de estado, muestra también la habilidad.
- [ ] **Step 3: SoulSilver ES** (si ya tienes un Pokémon en esa partida): igual. El panel debe aparecer gracias a la búsqueda. Si es así, mira con el script del paso 1 qué puntero encontró `findBattlePointer`. Si es `0x021D1150`, añade `"battlePointer": "0x021D1150"` a `soul-silver-es.json` con su test (en "SoulSilver España está en los datos…", `battlePointer: 0x021d1150`) y haz commit.
- [ ] **Step 4: PR.** Con la plantilla, copiando el resumen de las revisiones y los menores pendientes. Recuerda que esta rama va encima de `feat/resumen-de-amigos` (PR #10): rebasa sobre `main` cuando el #10 esté unido. La unión la decide el colaborador humano.
