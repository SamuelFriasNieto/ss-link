# PR 1: movimientos en la tarjeta y qué datos se ven — plan de implementación

> **Para agentes:** SUB-SKILL OBLIGATORIA: usa superpowers:subagent-driven-development (recomendada) o superpowers:executing-plans para seguir este plan tarea a tarea. Los pasos usan casillas (`- [ ]`) para llevar la cuenta.

**Objetivo:** que cada Pokémon traiga sus movimientos (con sus PP) y que la tarjeta los enseñe. Además, una pieza reutilizable de la familia para elegir qué datos de un Pokémon se ven, que aceptan `MonSummary` y `PartyList`.

**Arquitectura:**
- `PartyMon` gana `moves`, leídos del bloque B del PK4. Es un cambio de los datos de la capacidad `PARTY`: lleva un ADR y no toca el formato de red.
- `mon-fields.ts` (sin React) define qué datos se pueden ocultar y valida lo guardado. `MonFieldsPicker` (React) son las casillas.
- `MonSummary` y `PartyList` reciben `hidden` y no saben nada de ajustes. `PartyList` recibe también `active` (en el campo) y `unseen` (se pinta como «?»).
- Nada de esto lo usa todavía ninguna funcionalidad salvo los movimientos, que salen solos en «Tu equipo» y en el salvaje.

**Tecnologías:** TypeScript estricto, React 19, Vitest con jsdom y Testing Library, pnpm workspaces.

**Diseño:** `docs/superpowers/specs/2026-12-14-rival-entrenadores-design.md` (secciones 1, 4 «Qué datos se ven de un Pokémon» y «Componentes de la familia», 5 y 6, punto 1).

## Restricciones globales

- Código e identificadores en inglés; comentarios, textos de la interfaz, ADR y mensajes de commit en español.
- TDD: escribe el test, **míralo fallar**, implementa lo mínimo y míralo pasar.
- Capas: `family-pokemon` solo depende de `@ss-link/core`. React solo en `src/ui/`. `mon-fields.ts` va fuera de `ui/` y sin React.
- Los datos se importan (JSON), nunca se leen con `fs`.
- Sin `style={…}` en los componentes (la CSP lo bloquea). Las clases van en `apps/desktop/src/renderer/style.css`, y solo con variables de color: `test/renderer/themes.test.tsx` falla si queda un color suelto fuera de los temas.
- Todo texto del juego (motes, nombres) va como texto, nunca como HTML.
- `WirePartyMon`, `WireMonDetails` y `toWirePartyMon` **no cambian**: los movimientos no viajan por la sala.
- Rama: `feat/movimientos-en-la-tarjeta` (ya existe, con el diseño). Nunca `--no-verify`.
- Cada commit termina con `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Archivos

| Archivo | Qué |
|---|---|
| `packages/families/pokemon/src/gen4/pk4.ts` | `MonMove`, `PartyMon.moves`, leerlos y escribirlos |
| `packages/families/pokemon/src/testing.ts` | `partyMon` da `moves: []` por defecto |
| `packages/families/pokemon/src/mon-fields.ts` (nuevo) | `MON_FIELDS`, `MonField`, `parseHiddenFields` |
| `packages/families/pokemon/src/ui/MonSummary.tsx` | `MonCard.moves`, sección Movimientos, `hidden` |
| `packages/families/pokemon/src/ui/StatBars.tsx` | `iv` y `ev` opcionales |
| `packages/families/pokemon/src/ui/PartyList.tsx` | `hidden`, `active`, `unseen` |
| `packages/families/pokemon/src/ui/MonFieldsPicker.tsx` (nuevo) | las casillas |
| `packages/families/pokemon/src/index.ts`, `src/ui/index.ts` | exportar lo nuevo |
| `packages/families/pokemon/CLAUDE.md` | el contrato al día |
| `apps/desktop/src/renderer/style.css` | estilos de lo nuevo |
| `docs/adr/0041-los-movimientos-en-partymon.md` (nuevo) | ADR |

---

### Tarea 1: `PartyMon.moves` (lectura, escritura y ADR)

**Archivos:**
- Modificar: `packages/families/pokemon/src/gen4/pk4.ts`
- Modificar: `packages/families/pokemon/src/testing.ts:11-13`
- Modificar: los tests que construyen un `PartyMon` a mano (los dice `pnpm typecheck`; hoy, `pk4.test.ts` con `cyndaquil`)
- Crear: `docs/adr/0041-los-movimientos-en-partymon.md`
- Modificar: `packages/families/pokemon/CLAUDE.md`
- Test: `packages/families/pokemon/src/gen4/pk4.test.ts`

**Interfaces:**
- Produce: `export interface MonMove { id: number; pp: number }` y `PartyMon.moves: MonMove[]` (en el orden del juego, sin huecos vacíos: un id 0 se salta). Lo exporta `@ss-link/family-pokemon` (ya reexporta `gen4/pk4`).

- [ ] **Paso 1: escribe los tests que fallan** (al final de `pk4.test.ts`)

```ts
test('los movimientos y sus PP están al principio del bloque B (0x28 y 0x30), sin los huecos vacíos', () => {
  const plain = new Uint8Array(PK4_PARTY_SIZE);
  const dv = new DataView(plain.buffer);
  dv.setUint16(0x08, 152, true);
  [33, 0, 75, 22].forEach((m, i) => dv.setUint16(0x28 + i * 2, m, true));
  [35, 0, 25, 9].forEach((pp, i) => dv.setUint8(0x30 + i, pp));
  dv.setUint16(0x90, 20, true);
  expect(decodePartyPk4(encryptPid0(plain))?.moves).toEqual([
    { id: 33, pp: 35 },
    { id: 75, pp: 25 },
    { id: 22, pp: 9 },
  ]);
});

test('los movimientos sobreviven a codificar y descodificar', () => {
  const moves = [{ id: 33, pp: 35 }, { id: 45, pp: 40 }];
  const mon = partyMon({ pid: 0x1641a4af, species: 152, nickname: 'CHIKORITA', level: 5, hp: 20, maxHp: 20, moves });
  expect(decodePartyPk4(encodePartyPk4(mon))?.moves).toEqual(moves);
});

test('sin movimientos, la lista está vacía', () => {
  const mon = partyMon({ pid: 7, species: 152, nickname: 'CHIKORITA', level: 5, hp: 20, maxHp: 20 });
  expect(decodePartyPk4(encodePartyPk4(mon))?.moves).toEqual([]);
});
```

Añade `moves: [{ id: 52, pp: 25 }, { id: 43, pp: 30 }]` al `cyndaquil` de arriba del archivo: así el test «ida y vuelta con PID…» comprueba también los movimientos con todos los órdenes de bloques.

- [ ] **Paso 2: comprueba que fallan**

Ejecuta: `pnpm --filter @ss-link/family-pokemon exec vitest run src/gen4/pk4.test.ts`
Esperado: FALLAN los tres nuevos y la ida y vuelta (`moves` es `undefined`), y `tsc` se quejaría de `moves` en `cyndaquil`.

- [ ] **Paso 3: implementa** (`pk4.ts`)

Tras `StatSet`:

```ts
/** Un movimiento que sabe un Pokémon, por su número (ver `moveName`), con los PP que le quedan. */
export interface MonMove {
  id: number;
  pp: number;
}
```

En `PartyMon`, detrás de `item`:

```ts
  /** Los movimientos que sabe, en su orden (hasta 4, sin huecos vacíos), con los PP que le quedan. Solo local: no viaja por la sala. */
  moves: MonMove[];
```

En `OFF`, detrás de `moves: 0x28`:

```ts
  /** Los PP que quedan de cada movimiento: cuatro u8 tras los movimientos. */
  pp: 0x30,
```

Y una constante junto a las demás: `const MOVE_SLOTS = 4;`

En `decodePartyPk4`, antes del `return`:

```ts
  const moves: MonMove[] = [];
  for (let i = 0; i < MOVE_SLOTS; i++) {
    const id = dv.getUint16(OFF.moves + i * 2, true);
    if (id !== 0) moves.push({ id, pp: dv.getUint8(OFF.pp + i) });
  }
```

y `moves,` detrás de `item: …` en el objeto devuelto.

En `encodePartyPk4`, tras `dv.setUint8(OFF.ability, mon.ability);`:

```ts
  mon.moves.slice(0, MOVE_SLOTS).forEach(({ id, pp }, i) => {
    dv.setUint16(OFF.moves + i * 2, id, true);
    dv.setUint8(OFF.pp + i, pp);
  });
```

En `monOrigin`, cambia `[0, 1, 2, 3].map(` por `Array.from({ length: MOVE_SLOTS }, (_, i) =>` solo si queda más claro; si no, déjalo (no es parte de esta tarea).

En `testing.ts`, añade `moves: []` a los valores por defecto de `partyMon`, delante de `...m`, y menciona «sin movimientos» en su comentario.

- [ ] **Paso 4: comprueba que pasan y arregla lo que construya un `PartyMon` a mano**

Ejecuta: `pnpm --filter @ss-link/family-pokemon exec vitest run src/gen4/pk4.test.ts`
Esperado: PASAN.

Ejecuta: `pnpm typecheck`
A cada objeto literal tipado `PartyMon` que falle, añádele `moves: []`, o los movimientos que tenga si el test los lee de memoria. Después ejecuta `pnpm test` entero: un `toEqual` sin tipo contra un Pokémon leído de memoria sintética puede fallar ahora por `moves`; añade `moves: []` a lo esperado. No cambies ningún `WirePartyMon`.

Ejecuta: `pnpm --filter @ss-link/family-pokemon exec vitest run src/wire`
Esperado: PASAN sin tocar nada (`toWirePartyMon` elige sus campos uno a uno y no manda `moves`).

- [ ] **Paso 5: el ADR y el contrato del paquete**

Crea `docs/adr/0041-los-movimientos-en-partymon.md`:

```markdown
# 0041. Los movimientos en PartyMon, solo locales

- Estado: Propuesto
- Fecha: 2026-12-14

## Contexto

La tarjeta de un Pokémon no enseña sus movimientos, y el panel «Rival en combate» los necesita para enseñar el equipo de un entrenador (`docs/superpowers/specs/2026-12-14-rival-entrenadores-design.md`). El PK4 los guarda al principio del bloque B: cuatro u16 en `0x28` y sus PP, cuatro u8, en `0x30`. `monOrigin` ya leía los números, pero solo para repartir experiencia.

## Decisión

- `PartyMon` gana `moves: MonMove[]` (`{ id, pp }`): los que sabe, en el orden del juego, sin los huecos vacíos (id 0). Cambia los datos de la capacidad `PARTY` y de todo lo que da `PartyMon` (también `BATTLE`).
- `encodePartyPk4` los escribe, así que la ida y vuelta los conserva.
- **Solo local:** `WirePartyMon`, `WireMonDetails` y `toWirePartyMon` no cambian. El formato de red es el mismo y los amigos no ven tus movimientos.
- `MonCard` gana `moves` opcional: la tarjeta los enseña si vienen.

## Alternativas consideradas

- **Los PP máximos:** dependen de los Más PP y de los datos de cada movimiento. Hoy no hacen falta.
- **Mandarlos por la sala:** cambiaría el formato de red (otro ADR) y nadie lo ha pedido.
- **Dejar los huecos vacíos como id 0:** cada consumidor tendría que filtrarlos.

## Consecuencias

- Quien construya un `PartyMon` a mano (tests, `testing`) debe dar `moves`; `partyMon` da `[]`.
- La tarjeta de «Tu equipo» y la del salvaje enseñan los movimientos; la de un amigo no.
```

En `packages/families/pokemon/CLAUDE.md`, en la línea de **Gen 4**, cambia «(`PartyMon` con estadísticas, IVs, EVs, naturaleza, forma, huevo, habilidad y objeto; ADR 0020, 0024 y 0035)» por «(`PartyMon` con estadísticas, IVs, EVs, naturaleza, forma, huevo, habilidad, objeto y movimientos con sus PP, solo locales; ADR 0020, 0024, 0035 y 0041)».

- [ ] **Paso 6: commit**

```bash
git add -A packages docs/adr/0041-los-movimientos-en-partymon.md
git status --short   # que no quede nada sin añadir
git commit -m "feat(pokemon): PartyMon trae sus movimientos con los PP (ADR 0041)

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

La puerta del commit ejecuta lint, tipos, tests y build. Si falla, arregla, vuelve a hacer `git add` y repite.

---

### Tarea 2: `mon-fields.ts` — qué datos se pueden ocultar

**Archivos:**
- Crear: `packages/families/pokemon/src/mon-fields.ts`
- Crear: `packages/families/pokemon/src/mon-fields.test.ts`
- Modificar: `packages/families/pokemon/src/index.ts` (añadir `export * from './mon-fields';`, en orden alfabético, tras `./item`)

**Interfaces:**
- Produce: `MON_FIELDS: readonly { id: MonField; label: string }[]`, `type MonField = 'level' | 'item' | 'hp' | 'nature' | 'ability' | 'stats' | 'ivs' | 'evs' | 'moves'` y `parseHiddenFields(v: unknown): MonField[] | null`. Las usan las tareas 3, 4 y 5 y el PR 3.

- [ ] **Paso 1: escribe el test que falla** (`mon-fields.test.ts`)

```ts
import { expect, test } from 'vitest';
import { MON_FIELDS, parseHiddenFields } from './mon-fields';

test('los datos que se pueden ocultar, en el orden de las casillas y con su nombre', () => {
  expect(MON_FIELDS.map((f) => [f.id, f.label])).toEqual([
    ['level', 'Nivel'],
    ['item', 'Objeto'],
    ['hp', 'PS'],
    ['nature', 'Naturaleza'],
    ['ability', 'Habilidad'],
    ['stats', 'Estadísticas'],
    ['ivs', 'IVs'],
    ['evs', 'EVs'],
    ['moves', 'Movimientos'],
  ]);
});

test('lo guardado vale si es una lista; se queda con los que existen, sin repetir y en el orden de las casillas', () => {
  expect(parseHiddenFields(['moves', 'ivs'])).toEqual(['ivs', 'moves']);
  expect(parseHiddenFields(['ivs', 'shiny', 3, 'ivs'])).toEqual(['ivs']);
  expect(parseHiddenFields([])).toEqual([]);
});

test('lo que no es una lista no vale', () => {
  for (const bad of [null, undefined, 'ivs', 3, { ivs: true }]) expect(parseHiddenFields(bad)).toBeNull();
});
```

- [ ] **Paso 2: comprueba que falla**

Ejecuta: `pnpm --filter @ss-link/family-pokemon exec vitest run src/mon-fields.test.ts`
Esperado: FALLA (no existe `./mon-fields`).

- [ ] **Paso 3: implementa** (`mon-fields.ts`)

```ts
// Qué datos de un Pokémon se pueden ocultar al enseñarlo. Es una pieza de la familia, sin React: la usan los componentes
// que pintan (`MonSummary`, `PartyList`), las casillas (`MonFieldsPicker`) y cualquier ajuste que guarde una elección.
// Se guarda lo oculto, no lo visible: un dato que se añada más adelante sale visible sin tocar lo guardado.

export const MON_FIELDS = [
  { id: 'level', label: 'Nivel' },
  { id: 'item', label: 'Objeto' },
  { id: 'hp', label: 'PS' },
  { id: 'nature', label: 'Naturaleza' },
  { id: 'ability', label: 'Habilidad' },
  /** Las columnas Base y Valor de la tabla. */
  { id: 'stats', label: 'Estadísticas' },
  { id: 'ivs', label: 'IVs' },
  { id: 'evs', label: 'EVs' },
  { id: 'moves', label: 'Movimientos' },
] as const;

export type MonField = (typeof MON_FIELDS)[number]['id'];

/** Lo oculto, leído de lo guardado: los que existen, sin repetir y en el orden de las casillas. Null si no es una lista. */
export function parseHiddenFields(v: unknown): MonField[] | null {
  if (!Array.isArray(v)) return null;
  return MON_FIELDS.map((f) => f.id).filter((id) => v.includes(id));
}
```

Añade `export * from './mon-fields';` a `src/index.ts`.

- [ ] **Paso 4: comprueba que pasa**

Ejecuta: `pnpm --filter @ss-link/family-pokemon exec vitest run src/mon-fields.test.ts`
Esperado: PASA.

- [ ] **Paso 5: commit**

```bash
git add packages/families/pokemon/src/mon-fields.ts packages/families/pokemon/src/mon-fields.test.ts packages/families/pokemon/src/index.ts
git commit -m "feat(pokemon): qué datos de un Pokémon se pueden ocultar (mon-fields)

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Tarea 3: `MonSummary` — Movimientos y `hidden`

**Archivos:**
- Modificar: `packages/families/pokemon/src/ui/MonSummary.tsx`
- Modificar: `packages/families/pokemon/src/ui/StatBars.tsx`
- Modificar: `apps/desktop/src/renderer/style.css` (junto a `.mon-card-ability`, hacia la línea 800)
- Test: `packages/families/pokemon/src/ui/MonSummary.test.tsx`

**Interfaces:**
- Consume: `MonMove` (tarea 1), `MonField` (tarea 2), `moveName` (`../move`).
- Produce: `MonCard = WireMonDetails & { species: number; ability?: number; moves?: readonly MonMove[] }` y la prop `hidden?: readonly MonField[]` de `MonSummary`.

**Qué oculta cada dato en la tarjeta:**
- `nature`: el texto de la naturaleza **y** el rojo y azul de las filas (delatan la naturaleza).
- `ability`: la línea de habilidad.
- `stats`: las columnas Base y Valor (y el total de Base).
- `ivs`, `evs`: su columna, su total, su estrella o su barra. Sin las dos, no salen el interruptor ni las gráficas.
- Sin `stats`, `ivs` ni `evs`, la tabla entera no sale.
- `moves`: la sección Movimientos.
- `level`, `item`, `hp`: no están en la tarjeta (son de la lista).

- [ ] **Paso 1: escribe los tests que fallan** (añádelos a `MonSummary.test.tsx`)

Cambia `draw` para aceptar `hidden`:

```ts
const draw = (mon: MonCard, hidden?: MonField[], layout?: 'beside' | 'inline') =>
  render(<MonSummary mon={mon} id="c" chart="star" onChart={() => {}} hidden={hidden} layout={layout} />);
```

(importa `type MonField` de `'../mon-fields'`).

```ts
describe('movimientos', () => {
  test('salen con su nombre en español y sus PP, en su orden', () => {
    draw({ ...card, moves: [{ id: 33, pp: 35 }, { id: 45, pp: 40 }] });
    const list = screen.getByRole('list', { name: 'Movimientos' });
    expect(within(list).getAllByRole('listitem').map((li) => li.textContent)).toEqual(['Placaje PP 35', 'Gruñido PP 40']);
  });

  test('un movimiento desconocido se dice como número', () => {
    draw({ ...card, moves: [{ id: 999, pp: 5 }] });
    expect(screen.getByRole('list', { name: 'Movimientos' }).textContent).toContain('#999');
  });

  test('sin movimientos (lo que llega de un amigo), no hay sección', () => {
    draw(card);
    expect(screen.queryByRole('list', { name: 'Movimientos' })).toBeNull();
  });
});

describe('qué datos se ocultan', () => {
  const full: MonCard = { ...card, ability: 51, nature: 1, moves: [{ id: 33, pp: 35 }] }; // 1: Huraña, sube Ataque y baja Defensa
  const headers = () => screen.queryAllByRole('columnheader').map((h) => h.textContent);

  test('sin `hidden`, todo, como hasta ahora', () => {
    draw(full);
    expect(headers()).toEqual(expect.arrayContaining(['Est.', 'Base', 'Valor', 'IV', 'EV']));
    expect(screen.getByText(/^Naturaleza/)).toBeTruthy();
    expect(screen.getByText(/^Habilidad/)).toBeTruthy();
  });

  test('sin naturaleza no se dice ni se colorea', () => {
    const { container } = draw(full, ['nature']);
    expect(screen.queryByText(/^Naturaleza/)).toBeNull();
    expect(container.querySelector('.nat-up, .nat-down')).toBeNull();
  });

  test('sin habilidad no hay línea', () => {
    draw(full, ['ability']);
    expect(screen.queryByText(/^Habilidad/)).toBeNull();
  });

  test('sin estadísticas se van Base y Valor', () => {
    draw(full, ['stats']);
    expect(headers()).not.toContain('Base');
    expect(headers()).not.toContain('Valor');
    expect(headers()).toContain('IV');
  });

  test('sin IVs se van su columna y su estrella; con la otra, el interruptor sigue', () => {
    const { container } = draw(full, ['ivs']);
    expect(headers()).not.toContain('IV');
    expect(headers()).toContain('EV');
    expect(container.querySelector('.star-ivs')).toBeNull();
    expect(container.querySelector('.star-evs')).not.toBeNull();
    expect(screen.getByRole('group', { name: 'Gráfica de IVs y EVs' })).toBeTruthy();
  });

  test('sin IVs ni EVs no hay gráficas ni interruptor', () => {
    const { container } = draw(full, ['ivs', 'evs'], 'inline');
    expect(screen.queryByRole('group', { name: 'Gráfica de IVs y EVs' })).toBeNull();
    expect(container.querySelector('.star-ivs, .star-evs, .stat-bars-svg')).toBeNull();
  });

  test('sin estadísticas, IVs ni EVs no hay tabla', () => {
    draw(full, ['stats', 'ivs', 'evs']);
    expect(screen.queryByRole('table')).toBeNull();
  });

  test('sin movimientos no hay sección', () => {
    draw(full, ['moves']);
    expect(screen.queryByRole('list', { name: 'Movimientos' })).toBeNull();
  });
});
```

Los nombres están comprobados en `data/moves-es.json`: 33 es «Placaje» y 45 «Gruñido». `StatStar` se reconoce por la clase de su polígono, `star-ivs` o `star-evs`.

Importa `within` de `@testing-library/react`.

- [ ] **Paso 2: comprueba que fallan**

Ejecuta: `pnpm --filter @ss-link/family-pokemon exec vitest run src/ui/MonSummary.test.tsx`
Esperado: FALLAN los de movimientos y los de ocultar (salvo «sin `hidden`, todo»). Los cuatro de habilidad siguen pasando.

- [ ] **Paso 3: implementa**

`StatBars.tsx`: `iv` y `ev` opcionales; sin uno, no se pinta su barra (ni su carril):

```tsx
/** Dos barras finas para una estadística: IV sobre 31 arriba y EV sobre 252 abajo, con escala absoluta. Sin uno, solo la otra. */
export function StatBars({ iv, ev }: { iv?: number; ev?: number }) {
  return (
    <svg className="stat-bars-svg" width={BAR_W} height={BAR_H * 2 + GAP} aria-hidden="true">
      {iv !== undefined && (
        <>
          <rect className="bar-track" x="0" y="0" width={BAR_W} height={BAR_H} rx="2" />
          <rect className="bar-iv" x="0" y="0" width={fill(iv, IV_MAX)} height={BAR_H} rx="2" />
        </>
      )}
      {ev !== undefined && (
        <>
          <rect className="bar-track" x="0" y={BAR_H + GAP} width={BAR_W} height={BAR_H} rx="2" />
          <rect className="bar-ev" x="0" y={BAR_H + GAP} width={fill(ev, EV_MAX_STAT)} height={BAR_H} rx="2" />
        </>
      )}
    </svg>
  );
}
```

`MonSummary.tsx`:

1. Importa `type MonMove` de `'../gen4/pk4'` (junto a `StatSet`), `type MonField` de `'../mon-fields'` y `moveName` de `'../move'`.
2. `export type MonCard = WireMonDetails & { species: number; ability?: number; moves?: readonly MonMove[] };` y amplía su comentario: «`ability` y `moves` solo los traen los Pokémon propios y los rivales: no viajan por la sala».
3. Nueva prop, documentada: `/** Lo que no se enseña (ver `MON_FIELDS`). Sin ella, todo. */ hidden?: readonly MonField[];`
4. Al principio del cuerpo:

```ts
  const shows = (f: MonField) => !hidden?.includes(f);
  const [showStats, showIvs, showEvs] = [shows('stats'), shows('ivs'), shows('evs')];
  const showNature = shows('nature');
  const nature = showNature ? natureInfo(mon.nature) : null;
  const up = nature?.up ?? null;
  const down = nature?.down ?? null;
  const natureText = !showNature ? null : !nature ? 'Naturaleza desconocida' : `Naturaleza ${nature.name}${up ? '' : ' (neutra)'}`;
  const charts = showIvs || showEvs;
  const table = showStats || charts;
  // Columnas a la izquierda del interruptor (Est., y Base y Valor si se ven) y debajo de él (IV y EV, las que se vean).
  const left = 1 + (showStats ? 2 : 0);
  const right = (showIvs ? 1 : 0) + (showEvs ? 1 : 0);
```

Los cálculos de `sideBars` y `sideStars` pasan a `const sideBars = side && bars && charts;` y `const sideStars = side && !bars && charts;`. `rowClass(stat)` sustituye a las dos expresiones `stat === up ? 'nat-up' : …` (con `up` y `down` a `null` sin naturaleza, no colorea).

5. La línea de habilidad: `{shows('ability') && mon.ability !== undefined && mon.ability > 0 && (…)}`.
6. La tabla, entera dentro de `{table && (<div className="mon-card-body">…</div>)}`:
   - La primera fila (`chart-row`): `<td colSpan={left} className="mon-card-nature">{natureText}</td>`. El `<th colSpan={right}>` con el interruptor, solo si `charts`. Las celdas de relleno de `sideBars` y `sideStars`, como están.
   - Cabecera: `Base` y `Valor` solo con `showStats`; `IV` solo con `showIvs`; `EV` solo con `showEvs`.
   - Filas: igual. Las celdas de `StatBars` reciben `iv={showIvs ? mon.ivs[stat] : undefined}` y `ev={showEvs ? mon.evs[stat] : undefined}`. Las dos `StatStar` del lado: la de EVs solo con `showEvs` y la de IVs solo con `showIvs`; el `colSpan` de sus celdas de relleno pasa a `right`.
   - Pie: igual, cada celda con su condición.
7. Las gráficas de debajo (`!side`): solo con `charts`. Las barras, con `iv`/`ev` como arriba; las estrellas, cada `figure` con su condición.
8. Detrás de todo, la sección Movimientos:

```tsx
      {shows('moves') && mon.moves && mon.moves.length > 0 && (
        <ul className="mon-card-moves" aria-label="Movimientos">
          {mon.moves.map(({ id, pp }, i) => (
            <li key={i}>
              <span>{moveName(id) ?? `#${id}`}</span> <span className="mono">{`PP ${pp}`}</span>
            </li>
          ))}
        </ul>
      )}
```

Actualiza el comentario de `MonSummary` para nombrar los movimientos y `hidden`.

`style.css`, detrás del bloque `.mon-card-ability`:

```css
/* Los movimientos de la tarjeta: dos columnas, nombre y PP (MonSummary). */
.mon-card-moves {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 2px 12px;
  margin: 6px 0 0;
  padding: 0;
  list-style: none;
}

.mon-card-moves li {
  display: flex;
  justify-content: space-between;
  gap: 6px;
}

.mon-card-moves .mono {
  color: var(--muted);
}
```

- [ ] **Paso 4: comprueba que pasan**

Ejecuta: `pnpm --filter @ss-link/family-pokemon exec vitest run src/ui`
Esperado: PASAN todos (también `PartyList.test.tsx`, que no ha cambiado).

Ejecuta: `pnpm --filter @ss-link/desktop exec vitest run test/renderer/themes.test.tsx`
Esperado: PASA (ningún color suelto).

- [ ] **Paso 5: commit**

```bash
git add packages/families/pokemon/src/ui/MonSummary.tsx packages/families/pokemon/src/ui/MonSummary.test.tsx packages/families/pokemon/src/ui/StatBars.tsx apps/desktop/src/renderer/style.css
git commit -m "feat(pokemon): la tarjeta enseña los movimientos y oculta lo que se le pida

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Tarea 4: `PartyList` — `hidden`, `active` y `unseen`

**Archivos:**
- Modificar: `packages/families/pokemon/src/ui/PartyList.tsx`
- Modificar: `apps/desktop/src/renderer/style.css` (junto a `.party-mon`, hacia la línea 667)
- Test: `packages/families/pokemon/src/ui/PartyList.test.tsx`

**Interfaces:**
- Consume: `MonField` (tarea 2) y `MonSummary` con `hidden` (tarea 3).
- Produce: las props opcionales `hidden?: readonly MonField[]`, `active?: readonly number[]` y `unseen?: readonly number[]` (por hueco). Las usará el PR 3.

**Qué hace cada una:**
- `hidden`: `level` quita «Nv. …»; `item` quita el objeto; `hp` quita la barra y el número. También salen del `title` de la fila y del título de la tarjeta, y la tarjeta recibe `hidden`.
- `active`: la fila lleva la clase `active` y `aria-current="true"` (está en el campo).
- `unseen`: la fila pinta «?» en vez del icono (`<span className="mon-unknown" aria-hidden="true">?</span>`) y «???» como nombre. No lleva objeto, `title` ni tarjeta, y no se pide su icono. El nivel y los PS salen si no están en `hidden`.

- [ ] **Paso 1: escribe los tests que fallan** (añádelos a `PartyList.test.tsx`)

Usa el `gator` (o el Pokémon de prueba) que ya hay en el archivo, con objeto; si no lleva, crea uno con `partyMon({ …, item: 249 })` y ponle `moves: [{ id: 33, pp: 35 }]`. Llama `mons` a una lista de dos, `[gator, otro]`.

```ts
describe('qué se enseña de cada uno', () => {
  test('sin nivel, objeto ni PS en `hidden`, la fila no los lleva', () => {
    const { container } = render(<PartyList mons={mons} channel={quiet} hidden={['level', 'item', 'hp']} />);
    expect(container.querySelector('.mon-level')).toBeNull();
    expect(container.querySelector('.mon-item')).toBeNull();
    expect(container.querySelector('meter')).toBeNull();
    expect(container.querySelector('.mon-hp')).toBeNull();
  });

  test('la tarjeta recibe lo oculto', () => {
    render(<PartyList mons={mons} channel={quiet} hidden={['moves']} />);
    fireEvent.mouseEnter(screen.getAllByRole('listitem')[0]);
    expect(screen.getByRole('tooltip')).toBeTruthy();
    expect(screen.queryByRole('list', { name: 'Movimientos' })).toBeNull();
  });

  test('los que están en el campo van marcados', () => {
    render(<PartyList mons={mons} channel={quiet} active={[1]} />);
    const rows = screen.getAllByRole('listitem');
    expect(rows[1].className).toContain('active');
    expect(rows[1].getAttribute('aria-current')).toBe('true');
    expect(rows[0].className).not.toContain('active');
  });

  test('uno sin desvelar es «?», sin nombre, objeto, título ni tarjeta, y no se pide su icono', () => {
    const { ch, asked } = channel();
    const { container } = render(<PartyList mons={mons} channel={ch} unseen={[0]} />);
    const row = screen.getAllByRole('listitem')[0];
    expect(within(row).getByText('???')).toBeTruthy();
    expect(row.querySelector('.mon-unknown')?.textContent).toBe('?');
    expect(row.querySelector('.mon-item')).toBeNull();
    expect(row.getAttribute('title')).toBeNull();
    expect(row.textContent).toContain(`Nv. ${mons[0].level}`);
    fireEvent.mouseEnter(row);
    expect(screen.queryByRole('tooltip')).toBeNull();
    expect(JSON.stringify(asked)).not.toContain(spriteKey(lookOf(mons[0])));
    expect(container.textContent).not.toContain(mons[0].nickname);
  });
});
```

Antes de escribir el aserto de `asked`, mira en este mismo archivo cómo comprueban los tests de sprites qué se ha pedido (forma de `SpriteRequest`) y adapta el aserto a esa forma. La idea es que la clave del Pokémon sin desvelar no esté entre las pedidas. Si el segundo Pokémon tiene la misma especie que el primero, cambia uno para que sus claves sean distintas.

- [ ] **Paso 2: comprueba que fallan**

Ejecuta: `pnpm --filter @ss-link/family-pokemon exec vitest run src/ui/PartyList.test.tsx`
Esperado: FALLAN los cuatro nuevos; los de antes siguen pasando.

- [ ] **Paso 3: implementa** (`PartyList.tsx`)

1. Importa `type MonField` de `'../mon-fields'`.
2. Firma:

```tsx
export function PartyList({
  mons,
  channel,
  hidden,
  active,
  unseen,
}: {
  mons: readonly (PartyMon | WirePartyMon)[];
  channel: SpriteChannel;
  /** Lo que no se enseña de ninguno (ver `MON_FIELDS`). Sin ella, todo. */
  hidden?: readonly MonField[];
  /** Los huecos que están ahora en el campo. */
  active?: readonly number[];
  /** Los huecos que aún no se han desvelado: se pintan como «?», sin tarjeta. */
  unseen?: readonly number[];
}) {
```

3. `const shows = (f: MonField) => !hidden?.includes(f);`
4. Los iconos, solo de los desvelados: `const spriteOf = useSprites(channel, mons.filter((_, i) => !unseen?.includes(i)).map(lookOf));`
5. En cada fila: `const masked = unseen?.includes(i) ?? false;`, `const card = masked ? null : cardOf(mon);`, y el título con lo que se ve:

```ts
        const facts = [shows('level') && `Nv. ${mon.level}`, shows('hp') && `PS ${mon.hp}/${mon.maxHp}`].filter(Boolean);
        const title = [`${mon.nickname} (${speciesName(mon.species)})`, ...facts].join(' · ');
```

6. El `<li>`: `className={active?.includes(i) ? 'party-mon active' : 'party-mon'}`, `aria-current={active?.includes(i) ? 'true' : undefined}` y `title={masked || card || mon.egg ? undefined : title}`.
7. Dentro:

```tsx
            {masked ? (
              <span className="mon-unknown" aria-hidden="true">
                ?
              </span>
            ) : (
              <MonSprite sprite={spriteOf(lookOf(mon))} />
            )}
            <span className="mon-name">{masked ? '???' : mon.egg ? 'Huevo' : mon.nickname}</span>
            {!mon.egg && (
              <>
                {shows('level') && <span className="mon-level">{`Nv. ${mon.level}`}</span>}
                {!masked && shows('item') && (
                  <span className="mon-item" title={item ?? undefined}>
                    {item}
                  </span>
                )}
                {shows('hp') && (
                  <>
                    <Hp hp={mon.hp} maxHp={mon.maxHp} />
                    <span className="mon-hp">{`${mon.hp}/${mon.maxHp}`}</span>
                  </>
                )}
              </>
            )}
            {shown && <MonSummary mon={card} title={title} id={cardId} chart={chart} onChart={setChart} hidden={hidden} />}
```

Antes de escribir `.mon-unknown`, mira en `style.css` las reglas de `.party-mon` (es una rejilla): si las columnas cuentan con el objeto o los PS, un hueco que no los lleva puede descolocarse. En ese caso, deja la celda vacía en vez de quitarla (`<span className="mon-item" />`), y cambia el aserto del test a «sin texto».

8. Amplía el comentario de `PartyList` con las tres props.

`style.css`, detrás de las reglas de `.party-mon`:

```css
/* En el campo ahora mismo (el panel del rival). */
.party-mon.active {
  box-shadow: inset 3px 0 0 var(--accent);
}

/* Un Pokémon aún sin desvelar: ocupa el sitio del icono. */
.mon-unknown {
  display: inline-grid;
  place-items: center;
  width: 32px;
  height: 32px;
  color: var(--muted);
  font-weight: 700;
}
```

Ajusta `width` y `height` al tamaño con el que `style.css` pinta el lienzo de `MonSprite` en `.party-mon`, para que la fila no cambie de alto.

- [ ] **Paso 4: comprueba que pasan**

Ejecuta: `pnpm --filter @ss-link/family-pokemon exec vitest run src/ui`
Esperado: PASAN.

Ejecuta: `pnpm --filter @ss-link/desktop exec vitest run test/renderer/themes.test.tsx`
Esperado: PASA.

- [ ] **Paso 5: commit**

```bash
git add packages/families/pokemon/src/ui/PartyList.tsx packages/families/pokemon/src/ui/PartyList.test.tsx apps/desktop/src/renderer/style.css
git commit -m "feat(pokemon): la lista del equipo oculta datos, marca los del campo y tapa los no desvelados

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Tarea 5: `MonFieldsPicker` — las casillas, y el contrato al día

**Archivos:**
- Crear: `packages/families/pokemon/src/ui/MonFieldsPicker.tsx`
- Crear: `packages/families/pokemon/src/ui/MonFieldsPicker.test.tsx`
- Modificar: `packages/families/pokemon/src/ui/index.ts`
- Modificar: `apps/desktop/src/renderer/style.css` (al final, junto a otros controles de Ajustes, p. ej. tras `.layout`)
- Modificar: `packages/families/pokemon/CLAUDE.md`

**Interfaces:**
- Consume: `MON_FIELDS`, `MonField` (tarea 2).
- Produce: `MonFieldsPicker({ hidden, onChange, disabled?, label? })`, con `onChange(hidden: MonField[])` en el orden de `MON_FIELDS`. Lo usará el PR 3 en la pestaña Juego.

- [ ] **Paso 1: escribe el test que falla** (`MonFieldsPicker.test.tsx`)

```tsx
// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { MON_FIELDS } from '../mon-fields';
import { MonFieldsPicker } from './MonFieldsPicker';

afterEach(cleanup);

test('una casilla por dato, marcada si se ve', () => {
  render(<MonFieldsPicker hidden={['ivs']} onChange={() => {}} />);
  const boxes = screen.getAllByRole('checkbox');
  expect(boxes.map((b) => b.parentElement?.textContent)).toEqual(MON_FIELDS.map((f) => f.label));
  expect((screen.getByRole('checkbox', { name: 'IVs' }) as HTMLInputElement).checked).toBe(false);
  expect((screen.getByRole('checkbox', { name: 'EVs' }) as HTMLInputElement).checked).toBe(true);
});

test('desmarcar oculta y marcar enseña, en el orden de las casillas', () => {
  const onChange = vi.fn();
  render(<MonFieldsPicker hidden={['moves']} onChange={onChange} />);
  fireEvent.click(screen.getByRole('checkbox', { name: 'Nivel' }));
  expect(onChange).toHaveBeenLastCalledWith(['level', 'moves']);
  fireEvent.click(screen.getByRole('checkbox', { name: 'Movimientos' }));
  expect(onChange).toHaveBeenLastCalledWith([]);
});

test('desactivado, no se puede tocar', () => {
  render(<MonFieldsPicker hidden={[]} onChange={() => {}} disabled />);
  for (const box of screen.getAllByRole('checkbox')) expect((box as HTMLInputElement).disabled).toBe(true);
});

test('con `label`, el grupo lleva ese nombre', () => {
  render(<MonFieldsPicker hidden={[]} onChange={() => {}} label="Qué ver de los salvajes" />);
  expect(screen.getByRole('group', { name: 'Qué ver de los salvajes' })).toBeTruthy();
});
```

- [ ] **Paso 2: comprueba que falla**

Ejecuta: `pnpm --filter @ss-link/family-pokemon exec vitest run src/ui/MonFieldsPicker.test.tsx`
Esperado: FALLA (no existe el componente).

- [ ] **Paso 3: implementa** (`MonFieldsPicker.tsx`)

```tsx
// Las casillas de qué datos de un Pokémon se ven (ver `MON_FIELDS`). Solo pinta y avisa: no guarda nada ni sabe dónde está.
import { MON_FIELDS, type MonField } from '../mon-fields';

export function MonFieldsPicker({
  hidden,
  onChange,
  disabled = false,
  label,
}: {
  /** Lo que no se ve. */
  hidden: readonly MonField[];
  /** Lo que no se ve tras el cambio, en el orden de las casillas. */
  onChange(hidden: MonField[]): void;
  disabled?: boolean;
  /** El nombre del grupo, para quien no lo ve (lectores de pantalla). */
  label?: string;
}) {
  const toggle = (id: MonField) => onChange(MON_FIELDS.map((f) => f.id).filter((f) => (f === id ? !hidden.includes(f) : hidden.includes(f))));
  return (
    <fieldset className="mon-fields" disabled={disabled} aria-label={label}>
      {MON_FIELDS.map(({ id, label: name }) => (
        <label key={id}>
          <input type="checkbox" checked={!hidden.includes(id)} onChange={() => toggle(id)} />
          {name}
        </label>
      ))}
    </fieldset>
  );
}
```

`ui/index.ts`: añade `export { MonFieldsPicker } from './MonFieldsPicker';`. En su comentario de cabecera, añade «y las casillas de qué datos se ven».

`style.css`:

```css
/* Las casillas de qué datos de un Pokémon se ven (MonFieldsPicker). */
.mon-fields {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 14px;
  margin: 0;
  padding: 0;
  border: 0;
}

.mon-fields:disabled {
  color: var(--disabled);
}
```

`CLAUDE.md` de la familia:
- En **Interfaz**, en `PartyList`, añade: «Opcionales: `hidden` (qué datos no enseñar), `active` (los huecos en el campo, con la clase `active`) y `unseen` (se pintan como «?», sin tarjeta y sin pedir su icono)».
- En `MonSummary`, añade: «Si el `MonCard` trae `moves` (solo local), los enseña con sus PP. Con `hidden`, no enseña esos datos; sin la naturaleza tampoco colorea las filas».
- Nueva viñeta de **Interfaz**: «`MonFieldsPicker`: las casillas de `MON_FIELDS`. Solo pinta y avisa; quien lo usa decide dónde se guarda».
- Nueva viñeta fuera de **Interfaz**: «`mon-fields.ts`: qué datos de un Pokémon se pueden ocultar (`MON_FIELDS`, `MonField`) y `parseHiddenFields` para validar lo guardado. Se guarda lo oculto, no lo visible: un dato nuevo sale visible sin tocar lo guardado».

- [ ] **Paso 4: comprueba que pasan**

Ejecuta: `pnpm --filter @ss-link/family-pokemon test`
Esperado: PASAN todos.

Ejecuta: `pnpm --filter @ss-link/desktop exec vitest run test/renderer/themes.test.tsx`
Esperado: PASA.

- [ ] **Paso 5: commit**

```bash
git add packages/families/pokemon apps/desktop/src/renderer/style.css
git commit -m "feat(pokemon): casillas reutilizables de qué datos de un Pokémon se ven

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Tarea 7: `gen4/msg.ts` — leer los textos de la 4.ª generación

Diseño: sección 7 de `docs/superpowers/specs/2026-12-14-rival-entrenadores-design.md`.

**Archivos:**
- Crear: `packages/families/pokemon/src/gen4/msg.ts`
- Crear: `packages/families/pokemon/src/gen4/msg.test.ts`
- Modificar: `packages/families/pokemon/src/index.ts` (`export * from './gen4/msg';`, tras `./gen4/base-stats`)

**Interfaces:**
- Consume: `decodeText4(units: Uint16Array): string` y `encodeText4(text: string): Uint16Array` (`./text4`). Comprueba sus firmas en `gen4/text4.ts`.
- Produce: `decodeMessages(bytes: Uint8Array): string[] | null`.

- [ ] **Paso 1: escribe los tests que fallan** (`msg.test.ts`)

El test cifra un archivo con el algoritmo inverso. En el repositorio no entra ningún texto de la ROM.

```ts
import { describe, expect, test } from 'vitest';
import { decodeMessages } from './msg';
import { encodeText4 } from './text4';

/** Un archivo de mensajes de la 4.ª generación con esos textos, cifrado como lo hace el juego. */
function encodeMessages(texts: string[], seed: number): Uint8Array {
  const units = texts.map((t) => [...encodeText4(t), 0xffff]);
  const tableEnd = 4 + texts.length * 8;
  const size = tableEnd + units.reduce((n, u) => n + u.length * 2, 0);
  const buf = new Uint8Array(size);
  const dv = new DataView(buf.buffer);
  dv.setUint16(0, texts.length, true);
  dv.setUint16(2, seed, true);
  let at = tableEnd;
  units.forEach((u, i) => {
    const key = (Math.imul(Math.imul(seed, 0x2fd) & 0xffff, i + 1)) & 0xffff;
    const k2 = (key | (key << 16)) >>> 0;
    dv.setUint32(4 + i * 8, (at ^ k2) >>> 0, true);
    dv.setUint32(8 + i * 8, (u.length ^ k2) >>> 0, true);
    let ck = Math.imul(0x91bd3, i + 1) & 0xffff;
    u.forEach((c, j) => {
      dv.setUint16(at + j * 2, c ^ ck, true);
      ck = (ck + 0x493d) & 0xffff;
    });
    at += u.length * 2;
  });
  return buf;
}

describe('textos de la 4.ª generación', () => {
  test('descifra cada texto, en su orden', () => {
    expect(decodeMessages(encodeMessages(['-', 'Destructor', 'Síntesis', 'Picotazo Ven'], 0x1234))).toEqual(['-', 'Destructor', 'Síntesis', 'Picotazo Ven']);
  });

  test('con otra semilla, igual', () => {
    expect(decodeMessages(encodeMessages(['Placaje', 'Gruñido'], 0xbeef))).toEqual(['Placaje', 'Gruñido']);
  });

  test('un archivo sin textos es una lista vacía', () => {
    expect(decodeMessages(encodeMessages([], 7))).toEqual([]);
  });

  test('lo que no cuadra no es un archivo de mensajes', () => {
    expect(decodeMessages(new Uint8Array(2))).toBeNull();
    const cut = encodeMessages(['Placaje', 'Gruñido'], 9);
    expect(decodeMessages(cut.subarray(0, cut.length - 4))).toBeNull(); // el último texto se sale
    expect(decodeMessages(cut.subarray(0, 12))).toBeNull(); // la tabla no cabe
  });
});
```

Comprueba antes que `encodeText4` y `decodeText4` conocen «í», «ñ» y «-». Si no, cambia los textos del test por otros que estén en la tabla (`data/text4-int.json`).

- [ ] **Paso 2: comprueba que fallan**

Ejecuta: `pnpm --filter @ss-link/family-pokemon exec vitest run src/gen4/msg.test.ts`
Esperado: FALLA (no existe `./msg`).

- [ ] **Paso 3: implementa** (`msg.ts`)

```ts
// Los archivos de mensajes de la 4.ª generación (los textos del juego: nombres de movimientos, de objetos…). Cada uno
// lleva una cabecera (número de textos y semilla), una tabla cifrada con la posición y la longitud de cada texto, y los
// textos, cifrados carácter a carácter. Es de Pokémon, no de la DS: el paquete en que viajan lo lee system-nds.
import { decodeText4 } from './text4';

const HEADER = 4;
const ENTRY = 8;

/** Los textos del archivo, en su orden; null si no lo es o no cuadra. */
export function decodeMessages(bytes: Uint8Array): string[] | null {
  if (bytes.length < HEADER) return null;
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const count = dv.getUint16(0, true);
  const seed = dv.getUint16(2, true);
  if (HEADER + count * ENTRY > bytes.length) return null;
  const texts: string[] = [];
  for (let i = 0; i < count; i++) {
    const key = Math.imul(Math.imul(seed, 0x2fd) & 0xffff, i + 1) & 0xffff;
    const both = (key | (key << 16)) >>> 0;
    const at = (dv.getUint32(HEADER + i * ENTRY, true) ^ both) >>> 0;
    const length = (dv.getUint32(HEADER + i * ENTRY + 4, true) ^ both) >>> 0;
    if (at + length * 2 > bytes.length) return null;
    const units = new Uint16Array(length);
    let charKey = Math.imul(0x91bd3, i + 1) & 0xffff;
    for (let j = 0; j < length; j++) {
      units[j] = dv.getUint16(at + j * 2, true) ^ charKey;
      charKey = (charKey + 0x493d) & 0xffff;
    }
    texts.push(decodeText4(units));
  }
  return texts;
}
```

- [ ] **Paso 4: comprueba que pasan.** Mismo comando. Esperado: PASAN.

- [ ] **Paso 5: commit**

```bash
git add packages/families/pokemon/src/gen4/msg.ts packages/families/pokemon/src/gen4/msg.test.ts packages/families/pokemon/src/index.ts
git commit -m "feat(pokemon): leer los archivos de mensajes de la 4.ª generación

Co-Authored-By: <tu modelo> <noreply@anthropic.com>"
```

---

### Tarea 8: la capacidad `GAME_TEXT`, el motor que la ofrece, `tools/names` y el ADR 0042

**Archivos:**
- Modificar: `packages/families/pokemon/src/capabilities.ts` (tipos y clave)
- Crear: `packages/engines/pokemon-hgss/src/text/names.ts` y `names.test.ts`
- Modificar: `packages/engines/pokemon-hgss/src/index.ts` (ofrecerla junto a `SPRITES`)
- Crear: `tools/names/cli.ts`; modificar `tools/package.json` (script `"names": "tsx names/cli.ts"`)
- Crear: `docs/adr/0042-los-nombres-del-juego-salen-de-la-rom-de-cada-jugador.md`
- Modificar: `packages/families/pokemon/CLAUDE.md` (contratos: `GAME_TEXT`; Gen 4: `msg.ts`), `packages/engines/pokemon-hgss/CLAUDE.md` (una viñeta como la de los iconos), README (en «Cómo encontrar direcciones» o junto a `tools/sprites`, una línea sobre `tools/names`)

**Interfaces:**
- Consume: `decodeMessages` (tarea 7); `romFiles` y `openNarc` (`@ss-link/system-nds`); el puerto `ROM` (`RomReader`).
- Produce:
  ```ts
  // capabilities.ts
  export type NameKind = 'move' | 'ability' | 'item';
  export interface GameText {
    /** Los nombres del juego, por número, tal como los escribe la ROM (ADR 0042). Null si no se pueden leer. */
    names(kind: NameKind): Promise<readonly string[] | null>;
  }
  export const GAME_TEXT = defineKey<GameText>('pokemon.game-text');
  // engines/pokemon-hgss/src/text/names.ts
  export function gameText(rom: RomReader): GameText;
  ```

- [ ] **Paso 1: tests que fallan** (`names.test.ts`)

Construye una ROM de mentira con `a/0/2/7`. Copia del `sprites.test.ts` del motor (función `rom(...)`) la forma de montar el NitroFS y el NARC, y mete en él archivos de mensajes. Para cifrarlos, copia `encodeMessages` del test de la tarea 7: es un ayudante de test, no lo exportes desde `src`. Pon 751 archivos, casi todos vacíos, y en el 750, 720 y 222 textos conocidos. Casos:
- `names('move')`, `names('ability')` y `names('item')` devuelven los textos de su archivo (750, 720 y 222);
- el texto 0 se devuelve tal cual («-»): quien los usa sabe que el 0 no es un nombre;
- se lee una vez: la segunda llamada no vuelve a leer la ROM (cuenta las lecturas del `RomReader`);
- sin `a/0/2/7`, o con el archivo que no cuadra, null; y tras un fallo de lectura (un `read` que rechaza) se vuelve a intentar la siguiente vez.

Si montar la ROM de mentira del test de sprites no es reutilizable tal cual, extrae su ayudante a un archivo de test compartido del motor (`src/test/`), sin cambiar lo que comprueba el de sprites.

- [ ] **Paso 2: míralos fallar.** `pnpm --filter @ss-link/engine-pokemon-hgss exec vitest run src/text`

- [ ] **Paso 3: implementa**

`names.ts`:

```ts
// Los nombres del juego (movimientos, habilidades, objetos), sacados de los textos de la ROM (ADR 0042): salen como en la
// partida de cada uno, con sus abreviaturas y en su idioma.
import type { RomReader } from '@ss-link/core';
import { decodeMessages, type GameText, type NameKind } from '@ss-link/family-pokemon';
import { openNarc, romFiles } from '@ss-link/system-nds';

/** El paquete de textos del juego, en el mismo sitio en HeartGold EU (inglés) y SoulSilver ES. */
const ARCHIVE = 'a/0/2/7';
/** Dónde está cada lista dentro del paquete. Iguales en las versiones comprobadas; si una cambia, pasa a sus datos. */
const FILES: Record<NameKind, number> = { move: 750, ability: 720, item: 222 };

export function gameText(rom: RomReader): GameText {
  const known = new Map<NameKind, Promise<readonly string[] | null>>();
  const load = async (kind: NameKind) => {
    const file = (await romFiles(rom)).open(ARCHIVE);
    const narc = file && (await openNarc(file));
    const bytes = await narc?.file(FILES[kind]);
    return bytes ? decodeMessages(bytes) : null;
  };
  return {
    names(kind) {
      const before = known.get(kind);
      if (before) return before;
      const value = load(kind);
      known.set(kind, value);
      value.catch(() => known.delete(kind));
      return value;
    },
  };
}
```

Si los tests de la tarea piden que un `null` por archivo ausente no se recuerde, no hace falta: un `null` es definitivo para esa ROM. Solo se olvida un fallo de lectura (promesa rechazada).

En `index.ts`, justo tras ofrecer `SPRITES`:

```ts
    // Los nombres, del texto de la ROM: tampoco dependen de la versión (ADR 0042).
    if (romFile) provided.push(ctx.capabilities.provide(GAME_TEXT, gameText(romFile), 'engine'));
```

Si el motor tiene un test que comprueba qué capacidades ofrece con y sin `ROM` (busca `SPRITES` en `engine.test.ts`), añade `GAME_TEXT` al mismo test.

`tools/names/cli.ts`: abre la ROM que se le pasa y lee las tres listas con `gameText` (con un `RomReader` sobre el archivo, como `tools/sprites/cli.ts`). Por cada una, imprime:
- cuántos nombres hay;
- cuántos difieren de la lista de la app (`moveName`, `abilityName`, `itemName`);
- y los diez primeros que difieren («235 «Fotosíntesis» → «Síntesis»»).

Uso: `pnpm --filter @ss-link/tools names -- <rom>`. Mira cómo `tools/sprites/cli.ts` resuelve las rutas con `INIT_CWD` y haz lo mismo. Un test de la lógica de comparación (función pura en `tools/names/compare.ts`, con su `compare.test.ts`), como hacen las otras herramientas.

ADR 0042:

```markdown
# 0042. Los nombres del juego salen de la ROM de cada jugador

- Estado: Propuesto
- Fecha: 2026-12-14

## Contexto

La tarjeta de un Pokémon enseña sus movimientos (ADR 0041), su habilidad y su objeto con las listas de la app (`moves-es.json`, `abilities-es.json`, `items-es.json`), que son las de los juegos actuales. SoulSilver español dice otra cosa en 70 movimientos, 14 habilidades y 130 objetos: nombres distintos («Síntesis» y no «Fotosíntesis») y abreviaturas del juego, que solo deja 12 letras. Quien juega en inglés ve los nombres en español.

## Decisión

- Capacidad nueva `GAME_TEXT` (`pokemon.game-text`) en la familia: `names(kind)` da los nombres de movimientos, habilidades u objetos tal como los escribe la ROM, o null. La ofrece cada motor.
- La familia sabe leer los archivos de mensajes de la 4.ª generación (`gen4/msg.ts`); el motor de HG/SS sabe dónde están (`a/0/2/7`: 750, 720 y 222, iguales en HeartGold EU y SoulSilver ES).
- Los nombres llegan a la interfaz por el canal de cada funcionalidad, como los iconos (ADR 0035): la interfaz los pide una vez (`useGameNames`) y la lógica los contesta (`serveNames`).
- Respaldo: mientras no llegan, o si falta uno, las listas de la app; si tampoco, el número.
- Los equipos de los amigos se ven con los nombres de tu ROM: por la sala solo viajan números. El formato de red no cambia.

## Alternativas consideradas

- **Corregir las listas de la app con los nombres de SoulSilver español:** siempre en español, aunque la ROM sea inglesa, y otro juego traería otros nombres.
- **Corregir a mano solo los nombres distintos, sin abreviar:** más legible, pero no es lo que dice el juego.

## Consecuencias

- Cada motor que quiera nombres propios ofrece `GAME_TEXT`; otra generación trae su propio lector de textos.
- Los números de archivo son constantes del motor mientras sean iguales en todas sus versiones.
- Las listas de la app se quedan como respaldo, y para lo que no tiene ROM delante (el código de los combates en pareja las sigue usando).
- Los números de objeto cambian entre generaciones: juntar generaciones en una sala (hoy imposible, ADR 0013) necesitará su propio diseño.
```

- [ ] **Paso 4: comprueba que pasan,** y ejecuta `tools/names` con la ROM real:

`pnpm --filter @ss-link/tools names -- "D:/JUEGOS/roms/4833 - Pokemon - Edicion Plata SoulSilver (Spain).nds"`
Esperado: 468 movimientos, 124 habilidades y 537 objetos, y entre los distintos «235 «Fotosíntesis» → «Síntesis»». Con `4839 - Pokemon - HeartGold Version (Europe) (Rev 10).nds`, nombres en inglés («Synthesis»). Pega la salida en el informe. Las ROMs son del colaborador: no las copies ni pongas nada de ellas en el repositorio.

- [ ] **Paso 5: commit**

```bash
git add packages/families/pokemon packages/engines/pokemon-hgss tools/names tools/package.json docs/adr/0042-los-nombres-del-juego-salen-de-la-rom-de-cada-jugador.md README.md
git commit -m "feat(hgss): los nombres del juego, sacados de la ROM (ADR 0042)

Co-Authored-By: <tu modelo> <noreply@anthropic.com>"
```

---

### Tarea 9: los nombres llegan a la tarjeta y a la lista (`serveNames`, `useGameNames`)

**Archivos:**
- Crear: `packages/families/pokemon/src/names.ts` y `names.test.ts`
- Crear: `packages/families/pokemon/src/ui/useGameNames.ts` y `useGameNames.test.tsx`
- Modificar: `packages/families/pokemon/src/ui/MonSprite.tsx` (el tipo `SpriteChannel`), `MonSummary.tsx`, `PartyList.tsx`, `ui/index.ts`, `src/index.ts`
- Tests: `MonSummary.test.tsx`, `PartyList.test.tsx`
- Modificar: `packages/families/pokemon/CLAUDE.md`

**Interfaces:**
- Consume: `GameText` y `NameKind` (tarea 8); `moveName`, `abilityName` e `itemName` (las listas de la app).
- Produce:
  ```ts
  // names.ts (sin React)
  export interface NamesRequest { t: 'names' }
  export interface NamesMsg { t: 'names'; moves: readonly string[] | null; abilities: readonly string[] | null; items: readonly string[] | null }
  /** Contesta la petición de nombres con lo que dé el juego; lo que falle va como null. Nadie se queda esperando. */
  export function serveNames(text: GameText | Unavailable, post: (m: NamesMsg) => void): Promise<void>;
  /** Cómo se llama cada cosa: los de la ROM, o las listas de la app, o `#número`. */
  export interface GameNames { move(id: number): string; ability(id: number): string; item(id: number): string | null }
  /** Los nombres con esas listas de la ROM (o sin ellas: las de la app). */
  export function gameNames(rom?: Partial<Omit<NamesMsg, 't'>>): GameNames;
  // ui/useGameNames.ts
  export function useGameNames(channel: SpriteChannel): GameNames;
  ```

**Reglas:**
- `gameNames`:
  - `move(id)`: el de la ROM si existe y no está vacío; si no, `moveName(id)`; si no, `#id`.
  - `ability(id)`: igual con `abilityName`.
  - `item(id)`: igual con `itemName`, pero el 0 (ninguno) es `null`, y un número desconocido también es `null`, como hoy `itemName`. Comprueba qué hace hoy `itemName` con el 0 y respétalo.
  - **El texto 0 de la ROM nunca se usa como nombre.**
- `useGameNames(channel)`:
  - pide `{ t: 'names' }` al montarse (una vez por canal);
  - escucha `NamesMsg` (`t === 'names'` con `moves`, `abilities` o `items` como claves, para no confundirlo con su propia petición);
  - devuelve `gameNames(lo recibido)`; hasta que llega, `gameNames()`.
  - Valida lo que llega: cada lista es un array de strings o se toma como null.
- `SpriteChannel.post` acepta `SpriteRequest | NamesRequest`. Mantén el nombre `SpriteChannel` para no tocar a quien ya lo usa; amplía su comentario.
- `MonSummary`:
  - recibe `names?: GameNames` (sin ella, `gameNames()`);
  - la línea de habilidad y la sección Movimientos usan `names.ability` y `names.move`;
  - el respaldo `#id` lo da ya `gameNames`.
- `PartyList`:
  - llama a `useGameNames(channel)`;
  - lo usa para el objeto (`names.item(mon.item ?? 0)`);
  - y se lo pasa a `MonSummary`.

- [ ] **Paso 1: tests que fallan.**
  - `names.test.ts`:
    - `gameNames()` da los de la app («Placaje» para el 33, «Fotosíntesis» para el 235);
    - `gameNames({ moves })` con una lista en la que el 235 es «Síntesis» da «Síntesis»;
    - un nombre vacío o fuera de la lista cae al de la app;
    - un número desconocido en los dos sitios da `#999`;
    - el objeto 0 es null;
    - el texto 0 de la ROM no se usa.
  - `serveNames`:
    - con un `GameText` de mentira, contesta las tres listas;
    - con uno que rechaza o da null, contesta null en esa;
    - con `Unavailable`, contesta las tres a null.
  - `useGameNames.test.tsx`:
    - pide una vez;
    - antes de la respuesta, los de la app;
    - tras ella, los de la ROM;
    - un mensaje mal formado no rompe nada (sigue con los de la app).
  - `MonSummary.test.tsx`: con `names` de mentira, la habilidad y los movimientos salen con esos nombres.
  - `PartyList.test.tsx`:
    - al montarse pide los nombres por el canal;
    - tras contestar con una lista de objetos, el objeto sale con el nombre de la ROM;
    - la tarjeta usa el nombre de movimiento de la ROM.

    Mira cómo los tests de sprites de este archivo contestan por el canal (`answer`) y haz igual. Ojo: los asertos de lo que se ha pedido (`asked`) del test de `unseen` deben seguir siendo exactos; ahora también habrá una petición `{ t: 'names' }`. Adáptalos para que comprueben solo las peticiones de sprites.

- [ ] **Paso 2: míralos fallar.** `pnpm --filter @ss-link/family-pokemon exec vitest run src/names.test.ts src/ui`

- [ ] **Paso 3: implementa** según las reglas. `names.ts` va fuera de `ui/` y sin React. Exporta `serveNames`, `gameNames` y los tipos desde `src/index.ts`, y `useGameNames` desde `ui/index.ts`.

- [ ] **Paso 4: comprueba que pasan.** La suite de la familia entera y `themes.test.tsx`.

- [ ] **Paso 5: `CLAUDE.md` de la familia:**
  - `names.ts` (la petición, `serveNames` y `gameNames` con su respaldo);
  - `useGameNames`;
  - y que `MonSummary` y `PartyList` usan los nombres de la ROM.

- [ ] **Paso 6: commit**

```bash
git add packages/families/pokemon
git commit -m "feat(pokemon): la tarjeta y la lista usan los nombres de la ROM

Co-Authored-By: <tu modelo> <noreply@anthropic.com>"
```

---

### Tarea 10: las funcionalidades contestan los nombres

**Archivos:**
- Modificar:
  - `packages/features/status-panel/src/logic/index.ts` y `src/messages.ts`;
  - `packages/features/friend-panel/src/logic/index.ts` y `src/messages.ts`;
  - `packages/features/encounter-panel/src/logic/index.ts`, `src/messages.ts` y `src/ui/EncounterPanel.tsx`.
- Tests: los de lógica e interfaz de esas tres.
- Modificar: el `CLAUDE.md` de cada una (una línea).

**Interfaces:**
- Consume: `GAME_TEXT`, `serveNames`, `NamesRequest`, `NamesMsg` (`@ss-link/family-pokemon`) y `useGameNames` (`@ss-link/family-pokemon/ui`).

**Qué hace cada una:**
- **«Tu equipo» (status-panel):**
  - `StatusPanelMessage` gana `NamesMsg | NamesRequest`;
  - la lógica, al recibir `{ t: 'names' }`, llama `void serveNames(ctx.capabilities.get(GAME_TEXT), (m) => channel.post(m))`, junto a lo de los sprites.
- **Amigos (friend-panel):**
  - `FriendPanelRequest` gana `{ t: 'names' }`;
  - `FriendPanelMessage` gana `NamesMsg`;
  - en el manejador de peticiones, igual que `sprites`, con un comentario: los nombres del equipo de un amigo salen de tu ROM (ADR 0042).
- **«Rival en combate» (encounter-panel):**
  - su canal pasa a llevar `EncounterMsg | NamesMsg | NamesRequest` (añade `EncounterPanelMessage` en `messages.ts`, como `StatusPanelMessage`);
  - la lógica contesta la petición;
  - la interfaz llama `useGameNames(channel)` y pasa `names` a `MonSummary`;
  - ojo: la interfaz hoy hace `channel.on(setMsg)` con todo; ahora debe quedarse solo con los `EncounterMsg` (`'reason' in m || 'opponents' in m`).
  - Mira cómo lo hace status-panel.

- [ ] **Paso 1: tests que fallan.**
  - En la lógica de cada una: al recibir `{ t: 'names' }` con un `GAME_TEXT` de mentira registrado, contesta un `NamesMsg` con sus listas; sin `GAME_TEXT`, contesta las tres a null.
  - Mira cómo los tests de lógica de status-panel prueban la petición de sprites y haz lo mismo.
  - En la interfaz de encounter-panel: pide los nombres; tras contestar, la tarjeta del salvaje usa el nombre de movimiento de la ROM; un `NamesMsg` no rompe el estado del panel.

- [ ] **Paso 2: míralos fallar,** con `vitest run` de cada paquete.

- [ ] **Paso 3: implementa.**

- [ ] **Paso 4: comprueba que pasan,** y después `pnpm typecheck` y `pnpm test` enteros.

- [ ] **Paso 5: commit**

```bash
git add packages/features
git commit -m "feat: Tu equipo, Amigos y Rival en combate contestan los nombres del juego

Co-Authored-By: <tu modelo> <noreply@anthropic.com>"
```

---

### Tarea 6 (al final, tras la 10): comprobar en la app, publicar la rama y abrir el PR

**Archivos:** ninguno del repositorio (las capturas van fuera, ver `CLAUDE.md` → «Capturas en el PR»).

- [ ] **Paso 1: todo en verde**

Ejecuta: `pnpm lint && pnpm typecheck && pnpm test && pnpm build`
Esperado: todo pasa.

- [ ] **Paso 2: verlo en la app**

Pide al colaborador humano la ruta de su ROM y de una **copia** de su partida. Abre la app (`pnpm --filter @ss-link/desktop start`, o con `--screenshot=<ruta fuera del repo>` como explica el README) y comprueba:
- En «Tu equipo», al pasar el ratón, la tarjeta enseña los movimientos con sus PP.
- En un combate contra un salvaje, su tarjeta enseña los movimientos.
- La tarjeta de un amigo (`pnpm --filter @ss-link/tools coop`) no enseña movimientos.
- Con el tema Papel (claro) se lee todo.

Haz pocas capturas en una carpeta temporal fuera del repositorio.

- [ ] **Paso 3: publicar la rama** (pídele confirmación al colaborador antes)

```bash
git push -u origin feat/movimientos-en-la-tarjeta
```

El `pre-push` pedirá revisión **completa**, porque cambia los datos de `PARTY`. Lanza el subagente que nombre con exactamente los valores `base`, `tree`, `round` y `report` que indique, espera su informe y repite el push. Si hay hallazgos críticos o importantes, arréglalos con un test que falle primero, haz commit y repite. Tras dos rondas con hallazgos, para y explícaselo al colaborador.

- [ ] **Paso 4: el PR**

Sube las capturas a un gist secreto, como dice `CLAUDE.md`, y borra la carpeta temporal. Abre el PR con la plantilla (`gh pr create`):
- **Qué cambia y por qué:** los movimientos en la tarjeta; la pieza de qué datos se ven, que aún no usa ninguna funcionalidad (la usará el PR 3); el diseño completo en `docs/superpowers/specs/2026-12-14-rival-entrenadores-design.md`. No cambia el protocolo de sala. **Unirlo publica la app** (ADR 0017).
- **Resumen de las revisiones** y **hallazgos menores pendientes**, copiados de los informes.
- **ADRs:** 0041.
- **Cómo se ha probado:** los tests y las capturas.
- Al final: `🤖 Generated with [Claude Code](https://claude.com/claude-code)`.

Unir a `main` lo decide el colaborador humano.
