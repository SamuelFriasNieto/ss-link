// oxlint-disable typescript/no-explicit-any -- hace de vitest: compara y espía lo que le den, sea lo que sea
// Lo justo de vitest para correr en el motor de Rust los mismos tests que ya pasa el de Electron (pruebas.mjs).
import { native } from './globals';

(globalThis as { __pixels?: boolean }).__pixels = true; // ver libretro.ts

type Fn = (...a: any[]) => unknown;
interface Suite {
  name: string;
  skip: boolean;
  before: Fn[];
  after: Fn[];
  beforeEach: Fn[];
  afterEach: Fn[];
  items: (Suite | Case)[];
  parent: Suite | null;
}
interface Case {
  name: string;
  skip: boolean;
  run: Fn;
}
const suite = (name: string, skip: boolean, parent: Suite | null): Suite => ({
  name,
  skip,
  before: [],
  after: [],
  beforeEach: [],
  afterEach: [],
  items: [],
  parent,
});
const root = suite('', false, null);
let current = root;

const named = (name: string, args: unknown[]) => {
  let i = 0;
  return name
    .replace(/%[sidjo]/g, () => String(args[i++]))
    .replace(/\$(\w+)/g, (all, key) => String((args[0] as Record<string, unknown> | null)?.[key] ?? all));
};
/** Una fila de `each` puede ser los argumentos o el único que hay. */
const spread = (row: unknown): unknown[] => (Array.isArray(row) ? row : [row]);
/** Lo que deja pendiente el test que corre: van de uno en uno. */
let finished: Fn[] = [];
export const onTestFinished = (f: Fn) => void finished.unshift(f);
type Test = ((name: string, run: Fn, ms?: number) => void) & {
  skipIf(skip: unknown): Test;
  each(rows: readonly unknown[]): (name: string, run: (...a: any[]) => unknown, ms?: number) => void;
};
const tester = (skip: boolean): Test =>
  Object.assign((name: string, run: Fn) => void current.items.push({ name, skip, run }), {
    skipIf: (s: unknown) => tester(skip || !!s),
    each: (rows: readonly unknown[]) => (name: string, run: (...a: any[]) => unknown) =>
      rows.forEach((row) => {
        const args = spread(row);
        current.items.push({ name: named(name, args), skip, run: () => run(...args) });
      }),
  });
export const test = tester(false);
export const it = test;
type Describe = ((name: string, body: Fn) => void) & {
  skipIf(skip: unknown): Describe;
  each(rows: readonly unknown[]): (name: string, body: (...a: any[]) => unknown) => void;
};
const describer = (skip: boolean): Describe =>
  Object.assign(
    (name: string, body: Fn) => {
      const mine = suite(name, skip || current.skip, current);
      current.items.push(mine);
      current = mine;
      try {
        body();
      } finally {
        current = mine.parent!;
      }
    },
    {
      skipIf: (s: unknown) => describer(skip || !!s),
      each: (rows: readonly unknown[]) => (name: string, body: (...a: any[]) => unknown) =>
        rows.forEach((row) => describer(skip)(named(name, spread(row)), () => body(...spread(row)))),
    },
  );
export const describe = describer(false);
export const beforeAll = (f: Fn) => void current.before.push(f);
export const afterAll = (f: Fn) => void current.after.unshift(f);
export const beforeEach = (f: Fn) => void current.beforeEach.push(f);
export const afterEach = (f: Fn) => void current.afterEach.unshift(f);

const ANY = Symbol('comparador');
type Special = { [ANY]: (x: unknown) => boolean };
const special = (x: unknown): x is Special => typeof x === 'object' && x !== null && ANY in x;
const keys = (o: object) => Object.keys(o).filter((k) => (o as Record<string, unknown>)[k] !== undefined);
/** `partial`: como toMatchObject, sobran claves en `a`. */
function same(a: any, b: any, partial = false): boolean {
  if (special(b)) return b[ANY](a);
  if (Object.is(a, b)) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || !a || !b) return false;
  if (a instanceof Date && b instanceof Date) return a.getTime() === b.getTime();
  if (ArrayBuffer.isView(a) !== ArrayBuffer.isView(b) || Array.isArray(a) !== Array.isArray(b)) return false;
  if ([a, b].some((x) => x instanceof Map || x instanceof Set)) return a.constructor === b.constructor && a.size === b.size && same([...a], [...b]);
  if (ArrayBuffer.isView(a) || Array.isArray(a)) {
    const [x, y] = [a as unknown as ArrayLike<unknown>, b as unknown as ArrayLike<unknown>];
    if (x.length !== y.length) return false;
    for (let i = 0; i < x.length; i++) if (x[i] !== y[i] && !same(x[i], y[i], partial)) return false;
    return true;
  }
  const wanted = keys(b);
  return (partial || keys(a).length === wanted.length) && wanted.every((k) => same(a[k], b[k], partial));
}
const show = (x: unknown): string => {
  if (typeof x === 'function') return 'una función';
  if (x instanceof Error) return `Error: ${x.message}`;
  const text = ArrayBuffer.isView(x)
    ? `${x.constructor.name}(${(x as unknown as ArrayLike<number>).length}) ${Array.from(x as unknown as ArrayLike<number>)
        .slice(0, 24)
        .join()}`
    : JSON.stringify(x);
  return (text ?? String(x)).slice(0, 400);
};
const message = (e: unknown) => (e instanceof Error ? e.message : String(e));
const thrown = (what: unknown, wanted: unknown) =>
  wanted === undefined ||
  (wanted instanceof RegExp
    ? wanted.test(message(what))
    : typeof wanted === 'function'
      ? what instanceof (wanted as any)
      : message(what).includes(String(wanted)));

const MATCHERS: Record<string, (got: any, ...want: any[]) => boolean> = {
  toBe: (a, b) => Object.is(a, b),
  toEqual: (a, b) => same(a, b),
  toStrictEqual: (a, b) => same(a, b),
  toMatchObject: (a, b) => same(a, b, true),
  toBeNull: (a) => a === null,
  toBeUndefined: (a) => a === undefined,
  toBeDefined: (a) => a !== undefined,
  toBeTruthy: (a) => !!a,
  toBeFalsy: (a) => !a,
  toContain: (a, b) => (typeof a === 'string' ? a.includes(b) : [...a].includes(b)),
  toContainEqual: (a, b) => [...a].some((x) => same(x, b)),
  toHaveLength: (a, n) => a.length === n,
  toMatch: (a, b) => (b instanceof RegExp ? b.test(a) : a.includes(b)),
  toBeInstanceOf: (a, b) => a instanceof b,
  toBeGreaterThan: (a, b) => a > b,
  toBeGreaterThanOrEqual: (a, b) => a >= b,
  toBeLessThan: (a, b) => a < b,
  toBeLessThanOrEqual: (a, b) => a <= b,
  toBeCloseTo: (a, b, digits = 2) => a === b || Math.abs(a - b) < 10 ** -digits / 2,
  toHaveBeenCalled: (f) => f.mock.calls.length > 0,
  toHaveBeenCalledOnce: (f) => f.mock.calls.length === 1,
  toHaveBeenCalledTimes: (f, n) => f.mock.calls.length === n,
  toHaveBeenCalledExactlyOnceWith: (f, ...args) => f.mock.calls.length === 1 && same(f.mock.calls[0], args),
  toHaveProperty: (a, path, ...want) => {
    let at = a;
    for (const k of Array.isArray(path) ? path : String(path).split('.')) {
      if (at === null || at === undefined || !(k in Object(at))) return false;
      at = at[k];
    }
    return !want.length || same(at, want[0]);
  },
  toHaveBeenCalledWith: (f, ...args) => f.mock.calls.some((c: unknown[]) => same(c, args)),
  toHaveBeenLastCalledWith: (f, ...args) => same(f.mock.calls.at(-1), args),
};
function matchers(got: unknown, note: string | undefined, not: boolean): any {
  const say = (name: string, want: unknown[], ok: boolean) => {
    if (ok === not) throw new Error(`${note ? `${note}: ` : ''}${not ? 'not.' : ''}${name}: se esperaba ${want.map(show).join(', ')} y hay ${show(got)}`);
  };
  const all: Record<string, unknown> = Object.fromEntries(
    Object.entries(MATCHERS).map(([name, ok]) => [name, (...want: unknown[]) => say(name, want, ok(got, ...want))]),
  );
  all.toThrow = (want?: unknown) => {
    let what: unknown;
    let failed = false;
    try {
      (got as Fn)();
    } catch (e) {
      [what, failed] = [e, true];
    }
    say(`toThrow (${failed ? message(what) : 'no falla'})`, [want], failed && thrown(what, want));
  };
  return all;
}
export const expect = Object.assign(
  (got: any, note?: string) =>
    Object.assign(matchers(got, note, false), {
      not: matchers(got, note, true),
      get resolves() {
        return new Proxy(
          {},
          {
            get:
              (_t, name: string) =>
              async (...want: unknown[]) =>
                matchers(await got, note, false)[name](...want),
          },
        );
      },
      rejects: {
        toThrow: async (want?: unknown) => {
          const [failed, what] = await (typeof got === 'function' ? got() : got).then(
            () => [false, null],
            (e: unknown) => [true, e],
          );
          if (!failed || !thrown(what, want)) throw new Error(`rejects.toThrow: se esperaba ${show(want)} y ${failed ? `dice ${message(what)}` : 'no falla'}`);
        },
      },
    }),
  {
    /** Repite hasta que se cumpla. */
    poll: (f: () => unknown): any =>
      new Proxy(
        {},
        {
          get:
            (_t, name: string) =>
            (...want: unknown[]) =>
              vi.waitFor(async () => matchers(await f(), undefined, false)[name](...want)),
        },
      ),
    closeTo: (b: number, digits = 2): any => ({ [ANY]: (a: unknown) => typeof a === 'number' && Math.abs(a - b) < 10 ** -digits / 2 }),
    stringMatching: (b: string | RegExp): any => ({ [ANY]: (a: unknown) => typeof a === 'string' && new RegExp(b).test(a) }),
    stringContaining: (b: string): any => ({ [ANY]: (a: unknown) => typeof a === 'string' && a.includes(b) }),
    objectContaining: (b: object): any => ({ [ANY]: (a: unknown) => same(a, b, true) }),
    arrayContaining: (b: unknown[]): any => ({ [ANY]: (a: unknown) => Array.isArray(a) && b.every((x) => a.some((y) => same(y, x))) }),
    any: (type: any): any => ({ [ANY]: (a: unknown) => a !== null && a !== undefined && Object(a) instanceof type }),
  },
);

type Mock = ((...a: any[]) => any) & {
  mock: { calls: any[][] };
  mockImplementation(f: (...a: any[]) => any): Mock;
  mockReturnValue(x: unknown): Mock;
  mockImplementationOnce(f: (...a: any[]) => any): Mock;
  mockReturnValueOnce(x: unknown): Mock;
  mockRejectedValueOnce(e: unknown): Mock;
  mockClear(): Mock;
  mockRestore(): void;
};
const mocked = (first: (...a: any[]) => any, restore = () => {}): Mock => {
  let does = first;
  const calls: any[][] = [];
  const once: ((...a: any[]) => any)[] = [];
  const f = function (this: unknown, ...a: any[]) {
    calls.push(a);
    return (once.shift() ?? does).apply(this, a);
  } as Mock;
  return Object.assign(f, {
    mock: { calls },
    mockImplementation: (g: (...a: any[]) => any) => ((does = g), f),
    mockImplementationOnce: (g: (...a: any[]) => any) => (once.push(g), f),
    mockReturnValue: (x: unknown) => ((does = () => x), f),
    mockReturnValueOnce: (x: unknown) => (once.push(() => x), f),
    mockRejectedValueOnce: (e: unknown) => (once.push(() => Promise.reject(e)), f),
    mockClear: () => ((calls.length = 0), f),
    mockRestore: restore,
  });
};
/** Un test que aquí no se puede pasar, con el motivo. */
class Skipped extends Error {}
/** Lo que recibe cada test, y lo que va antes y después de él. */
const context = {
  onTestFinished,
  skip(yes: unknown = true, why = '') {
    if (yes) throw new Skipped(why);
  },
};
const spies = new Set<Mock>();
const globals = globalThis as any;
const real = Object.fromEntries(
  ['setTimeout', 'setInterval', 'setImmediate', 'clearTimeout', 'clearInterval', 'clearImmediate', 'Date', 'performance'].map((k) => [k, globals[k]]),
);
/** El reloj de mentira de `useFakeTimers`. */
const fake = { now: 0, start: 0, next: 0, list: new Map<number, { at: number; every: number | null; cb: () => void }>() };
const later = (cb: (...a: any[]) => void, ms: number | undefined, repeat: boolean, args: unknown[]) => {
  fake.list.set(++fake.next, { at: fake.now + Math.max(0, ms ?? 0), every: repeat ? Math.max(1, ms ?? 0) : null, cb: () => cb(...args) });
  return fake.next;
};
class FakeDate extends (real.Date as DateConstructor) {
  constructor(...a: any[]) {
    super(...((a.length ? a : [fake.now]) as [number]));
  }
  static override now() {
    return fake.now;
  }
}
const forget = (id: number) => void fake.list.delete(id);
const fakes: Record<string, unknown> = {
  setTimeout: (cb: () => void, ms?: number, ...a: unknown[]) => later(cb, ms, false, a),
  setInterval: (cb: () => void, ms?: number, ...a: unknown[]) => later(cb, ms, true, a),
  setImmediate: (cb: () => void, ...a: unknown[]) => later(cb, 0, false, a),
  clearTimeout: forget,
  clearInterval: forget,
  clearImmediate: forget,
  Date: FakeDate,
  performance: { ...real.performance, now: () => fake.now - fake.start },
};
/** Llama al primero que toque hasta `until`. False si no queda ninguno. */
const fire = (until: number): boolean => {
  const first = [...fake.list].filter(([, t]) => t.at <= until).sort((a, b) => a[1].at - b[1].at || a[0] - b[0])[0];
  if (!first) return false;
  const [id, t] = first;
  fake.now = Math.max(fake.now, t.at);
  if (t.every === null) fake.list.delete(id);
  else t.at += t.every;
  t.cb();
  return true;
};
const wait = (ms: number) => new Promise<void>((r) => real.setTimeout(r, ms));
export const vi = {
  fn: (f: (...a: any[]) => any = () => undefined) => mocked(f),
  spyOn(on: any, name: string) {
    const [before, mine] = [on[name], Object.hasOwn(on, name)];
    if (mine && Object.getOwnPropertyDescriptor(on, name)!.get) throw new Skipped(`espía «${name}» de un módulo, y aquí van todos juntos`);
    const spy = mocked(before, () => {
      spies.delete(spy);
      if (mine) on[name] = before;
      else delete on[name];
    });
    spies.add(spy);
    return (on[name] = spy);
  },
  restoreAllMocks: () => [...spies].forEach((s) => s.mockRestore()),
  useFakeTimers({ toFake = Object.keys(fakes), now = real.Date.now() }: { toFake?: string[]; now?: number | Date } = {}) {
    fake.list.clear();
    fake.now = fake.start = Number(now);
    for (const k of toFake) globals[k] = fakes[k];
    return vi;
  },
  useRealTimers: () => (Object.assign(globals, real), vi),
  setSystemTime: (t: number | Date) => {
    fake.now = Number(t);
  },
  advanceTimersByTime(ms: number) {
    const end = fake.now + ms;
    while (fire(end));
    fake.now = end;
  },
  async advanceTimersByTimeAsync(ms: number) {
    const end = fake.now + ms;
    do await wait(0);
    while (fire(end));
    fake.now = end;
  },
  advanceTimersToNextTimer() {
    const next = Math.min(...[...fake.list.values()].map((t) => t.at));
    if (Number.isFinite(next)) fire(next);
  },
  async waitFor(f: () => unknown, { timeout = 1000, interval = 20 } = {}) {
    for (const end = native.now() + timeout; ; await wait(interval))
      try {
        return await f();
      } catch (e) {
        if (native.now() > end) throw e;
      }
  },
};
/** Lo que haría cruzar un mensaje de un proceso a otro: lo que no puede, falla. */
globals.structuredClone ??= (x: unknown): unknown => {
  if (typeof x === 'function' || typeof x === 'symbol') throw new Error('No se puede clonar');
  if (typeof x !== 'object' || x === null) return x;
  if (ArrayBuffer.isView(x) || x instanceof ArrayBuffer) return (x as Uint8Array).slice();
  if (x instanceof Map) return new Map([...x].map(([k, v]) => [globals.structuredClone(k), globals.structuredClone(v)]));
  if (Array.isArray(x)) return x.map(globals.structuredClone);
  return Object.fromEntries(Object.entries(x).map(([k, v]) => [k, globals.structuredClone(v)]));
};

const count = { bien: 0, mal: 0, saltados: 0 };
const line = (what: string, name: string, more = '') => native.log(`${what} ${name}${more}`);
/** Un archivo lento se reparte entre varios procesos: cada uno pasa uno de cada tantos tests (lo pone pruebas.mjs). */
declare const __PART__: [number, number];
/** Tests sueltos que no se pasan, y por qué (pruebas.mjs). */
declare const __SKIPPED__: Record<string, string>;
let seen = 0;
async function runSuite(s: Suite, path: string[], each: { before: Fn[]; after: Fn[] }): Promise<void> {
  const here = s.name ? [...path, s.name] : path;
  const failAll = (why: string) => {
    count.mal++;
    line('MAL', here.join(' > '), `\n     ${why}`);
  };
  const inside = { before: [...each.before, ...s.beforeEach], after: [...s.afterEach, ...each.after] };
  if (!s.skip)
    try {
      for (const f of s.before) await f();
    } catch (e) {
      return failAll(`beforeAll: ${message(e)}`);
    }
  for (const item of s.items) {
    if ('items' in item) {
      await runSuite(item, here, inside);
      continue;
    }
    if (seen++ % __PART__[1] !== __PART__[0]) continue;
    const name = [...here, item.name].join(' > ');
    const why = __SKIPPED__[item.name];
    if (why) {
      count.saltados++;
      line('---', name, `  (${why})`);
      continue;
    }
    if (s.skip || item.skip) {
      count.saltados++;
      line('---', name);
      continue;
    }
    const from = native.now();
    finished = [];
    try {
      try {
        for (const f of inside.before) await f(context);
        await item.run(context);
      } finally {
        for (const f of [...inside.after, ...finished]) await f(context);
      }
      count.bien++;
      line('bien', name, `  (${Math.round(native.now() - from)} ms)`);
    } catch (e) {
      if (e instanceof Skipped) {
        count.saltados++;
        line('---', name, `  (${e.message})`);
        continue;
      }
      count.mal++;
      line('MAL', name, `\n     ${message(e)}\n${e instanceof Error ? e.stack?.split('\n').slice(0, 6).join('\n') : ''}`);
    }
  }
  if (!s.skip)
    try {
      for (const f of s.after) await f();
    } catch (e) {
      failAll(`afterAll: ${message(e)}`);
    }
}
let over = false;
Object.assign(globalThis, { __done: () => over, __open() {}, __message() {}, __closed() {}, __host() {}, __stop() {} });
// Cuando el archivo haya declarado los suyos.
setTimeout(
  () =>
    void runSuite(root, [], { before: [], after: [] }).then(() => {
      native.log(`RESULTADO ${JSON.stringify(count)}`);
      over = true;
    }),
  0,
);
