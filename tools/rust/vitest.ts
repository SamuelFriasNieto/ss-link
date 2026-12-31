// El `vitest` que se encuentra un archivo de tests dentro del motor de Rust (QuickJS): vitest no corre ahí. Solo está lo que
// usan los tests del emulador; lo demás no existe, y el test falla al llamarlo. vitest.test.ts lo compara con el de verdad.
// `tsx rust/launch.ts <archivo>.test.ts` los corre todos en orden, escribe una línea por cada uno (`MARKS`) y acaba con 1 si falla alguno.

type Awaitable = unknown;
type Body = (...a: unknown[]) => Awaitable;
type Hook = 'beforeAll' | 'beforeEach' | 'afterEach' | 'afterAll';
interface Suite {
  name: string;
  skip: boolean;
  parent: Suite | null;
  items: (Suite | Case)[];
  hooks: Record<Hook, Body[]>;
}
interface Case {
  name: string;
  skip: boolean;
  body: Body;
}
export const MARKS = { ok: '✓', skipped: '↓', failed: '✗' } as const;

const suite = (name: string, skip: boolean, parent: Suite | null): Suite => ({
  name,
  skip,
  parent,
  items: [],
  hooks: { beforeAll: [], beforeEach: [], afterEach: [], afterAll: [] },
});
const file = suite('', false, null);
let current = file;
let scheduled = false;

/** El nombre de cada caso de `test.each`: `%s` y `%i` son sus valores, en orden. */
const named = (name: string, values: unknown[]) => {
  let at = 0;
  return name.replace(/%[sidfj]/g, () => String(values[at++]));
};

/** `test` y `describe` se usan igual: (nombre, [opciones], función, [límite]), con `skipIf`, `runIf` y `each`. El límite lo pone quien lanza el archivo. */
type Declare = (name: string, ...rest: unknown[]) => void;
type Declarer = Declare & {
  skipIf(no: unknown): Declarer;
  runIf(yes: unknown): Declarer;
  skip: Declare;
  each(cases: readonly unknown[]): Declare;
};
function declarer(add: (name: string, body: Body, skip: boolean) => void): Declarer {
  const make = (skip: boolean): Declarer => {
    const bodyOf = (rest: unknown[]) => {
      const body = rest.find((x) => typeof x === 'function');
      if (!body) throw new Error('Un test sin función');
      return body as Body;
    };
    const declare: Declare = (name, ...rest) => {
      if (!scheduled) setTimeout(() => void run(), 0);
      scheduled = true;
      add(name, bodyOf(rest), skip);
    };
    return Object.assign(declare, {
      skipIf: (no: unknown) => make(skip || !!no),
      runIf: (yes: unknown) => make(skip || !yes),
      skip: ((name, ...rest) => make(true)(name, ...rest)) as Declare,
      each:
        (cases: readonly unknown[]): Declare =>
        (name, ...rest) => {
          for (const one of cases) {
            const values = Array.isArray(one) ? one : [one];
            declare(named(name, values), () => bodyOf(rest)(...values));
          }
        },
    });
  };
  return make(false);
}

export const test = declarer((name, body, skip) => void current.items.push({ name, body, skip }));
export const it = test;
export const describe = declarer((name, body, skip) => {
  const inner = suite(name, skip, current);
  current.items.push(inner);
  current = inner;
  try {
    body();
  } finally {
    current = inner.parent!;
  }
});
const hook = (which: Hook) => (body: Body) => void current.hooks[which].push(body);
export const beforeAll = hook('beforeAll');
export const beforeEach = hook('beforeEach');
export const afterEach = hook('afterEach');
export const afterAll = hook('afterAll');

/** Lo que lanza `t.skip`: el test se deja ahí, y no cuenta como fallo. */
class Skipped extends Error {}
const context = {
  skip(yes: unknown = true, why = '') {
    if (typeof yes === 'string') throw new Skipped(yes);
    if (yes) throw new Skipped(why);
  },
};

async function run(): Promise<void> {
  let failures = 0;
  const say = (how: keyof typeof MARKS, name: string, why = '') => console.log(`${MARKS[how]} ${name}${why && `\n${why.replace(/^/gm, '    ')}`}`);
  const fail = (name: string, err: unknown) => {
    failures++;
    say('failed', name, err instanceof Error ? `${err.name}: ${err.message}\n${err.stack ?? ''}`.trimEnd() : String(err));
  };
  const path = (s: Suite | null): Suite[] => (s ? [...path(s.parent), s] : []);
  const full = (s: Suite, name = '') => [...path(s).map((x) => x.name), name].filter(Boolean).join(' > ');

  async function one(s: Suite, { name, body }: Case) {
    const around = path(s);
    let how = 'ok' as keyof typeof MARKS;
    let why = '';
    const attempt = async (f: () => Awaitable) => {
      try {
        await f();
      } catch (err) {
        if (err instanceof Skipped) [how, why] = ['skipped', err.message];
        else {
          how = 'failed';
          fail(full(s, name), err);
        }
      }
    };
    await attempt(async () => {
      for (const x of around) for (const before of x.hooks.beforeEach) await before(context);
      await body(context);
    });
    for (const x of around.toReversed()) for (const after of x.hooks.afterEach.toReversed()) await attempt(() => after(context));
    if (how !== 'failed') say(how, full(s, name), why);
  }
  async function all(s: Suite, skip: boolean) {
    const off = skip || s.skip;
    const works = (x: Suite | Case): boolean => !x.skip && ('body' in x || x.items.some(works));
    const used = !off && s.items.some(works); // sin nada que correr, no se prepara nada
    let ready = true;
    try {
      if (used) for (const before of s.hooks.beforeAll) await before();
    } catch (err) {
      ready = false;
      fail(full(s, 'beforeAll'), err);
    }
    if (ready) {
      for (const x of s.items) {
        if ('items' in x) await all(x, off);
        else if (off || x.skip) say('skipped', full(s, x.name));
        else await one(s, x);
      }
    }
    if (!used) return;
    for (const after of s.hooks.afterAll.toReversed()) {
      try {
        await after();
      } catch (err) {
        fail(full(s, 'afterAll'), err);
      }
    }
  }
  await all(file, false);
  process.exitCode = failures ? 1 : 0;
}

/** Algo que se compara con una condición y no con un valor. */
class Matching {
  constructor(readonly accepts: (x: unknown) => boolean) {}
}
const kind = (x: object) => Object.prototype.toString.call(x);
const has = (x: object, key: PropertyKey) => Object.prototype.hasOwnProperty.call(x, key);
/** `part`: el objeto puede tener más cosas de las que se piden (toMatchObject). Las listas, no. */
function same(a: unknown, b: unknown, part = false): boolean {
  if (b instanceof Matching) return b.accepts(a);
  if (Object.is(a, b)) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || !a || !b) return false;
  // De un error también se pueden pedir solo unas propiedades.
  if (kind(a) !== kind(b) && !(part && a instanceof Error && kind(b) === kind({}))) return false;
  if (a instanceof Date) return Object.is(a.getTime(), (b as Date).getTime());
  if (a instanceof RegExp) return String(a) === String(b);
  if (a instanceof Error && b instanceof Error) return a.name === b.name && a.message === b.message;
  if (a instanceof Set) return a.size === (b as Set<unknown>).size && [...a].every((x) => [...(b as Set<unknown>)].some((y) => same(x, y)));
  if (a instanceof Map) {
    const other = b as Map<unknown, unknown>;
    return a.size === other.size && [...a].every(([k, v]) => other.has(k) && same(v, other.get(k)));
  }
  if (a instanceof ArrayBuffer) return same(new Uint8Array(a), new Uint8Array(b as ArrayBuffer));
  if (Array.isArray(a) || ArrayBuffer.isView(a)) {
    const [x, y] = [a, b] as unknown as [ArrayLike<unknown>, ArrayLike<unknown>];
    if (x.length !== y.length) return false;
    for (let i = 0; i < x.length; i++) if (!same(x[i], y[i], part)) return false;
    return true;
  }
  const [x, y] = [a, b] as Record<string, unknown>[];
  if (part) return Object.keys(y).every((k) => k in x && same(x[k], y[k], true));
  // Una propiedad sin valor es como si no estuviera.
  return [...new Set([...Object.keys(x), ...Object.keys(y)])].every((k) => same(has(x, k) ? x[k] : undefined, has(y, k) ? y[k] : undefined));
}

function show(x: unknown): string {
  if (typeof x === 'function') return 'una función';
  if (x instanceof RegExp || x instanceof Error) return String(x);
  if (ArrayBuffer.isView(x)) return `${kind(x)} ${show([...(x as Uint8Array)].slice(0, 32))}`;
  const text = JSON.stringify(x, (_, v) => (typeof v === 'bigint' ? `${v}n` : v)) ?? String(x);
  return text.length > 500 ? `${text.slice(0, 500)}…` : text;
}
const thrown = (f: unknown): { err: unknown } | null => {
  try {
    (f as () => unknown)();
    return null;
  } catch (err) {
    return { err };
  }
};
/** Cada comprobación: lo que hay, lo que se pide, y si vale. */
const MATCHERS = {
  toBe: (a: unknown, b: unknown) => Object.is(a, b),
  toEqual: (a: unknown, b: unknown) => same(a, b),
  toMatchObject: (a: unknown, b: object) => same(a, b, true),
  toBeNull: (a: unknown) => a === null,
  toBeGreaterThan: (a: unknown, b: number) => (a as number) > b,
  toBeGreaterThanOrEqual: (a: unknown, b: number) => (a as number) >= b,
  toBeLessThan: (a: unknown, b: number) => (a as number) < b,
  toBeLessThanOrEqual: (a: unknown, b: number) => (a as number) <= b,
  toContain: (a: unknown, b: unknown) => (typeof a === 'string' ? a.includes(b as string) : [...(a as Iterable<unknown>)].includes(b)),
  toMatch: (a: unknown, b: string | RegExp) => (typeof b === 'string' ? (a as string).includes(b) : b.test(a as string)),
  toHaveLength: (a: unknown, b: number) => (a as ArrayLike<unknown>).length === b,
  /** Aquí llega lo que ha lanzado la función, que se llama una sola vez. */
  toThrow(a: unknown, b?: string | RegExp) {
    const got = a as ReturnType<typeof thrown>;
    if (!got || b === undefined) return !!got;
    return MATCHERS.toMatch(got.err instanceof Error ? got.err.message : String(got.err), b);
  },
  toHaveBeenCalledOnce: (a: unknown) => (a as Spy).mock.calls.length === 1,
};
type Matchers = { [K in keyof typeof MATCHERS]: (typeof MATCHERS)[K] extends (a: unknown, ...b: infer B) => boolean ? (...b: B) => void : never };

const matchers = (value: unknown, said: string, not: boolean) =>
  Object.fromEntries(
    Object.entries(MATCHERS).map(([name, check]) => [
      name,
      (...wanted: unknown[]) => {
        const got = name === 'toThrow' ? thrown(value) : value;
        if ((check as (...a: unknown[]) => boolean)(got, ...wanted) !== not) return;
        const seen = name === 'toThrow' ? ((got as ReturnType<typeof thrown>)?.err ?? 'no lanza nada') : got;
        throw new Error(`${said && `${said}: `}${not ? 'not.' : ''}${name}(${wanted.map(show).join(', ')}), y es ${show(seen)}`);
      },
    ]),
  ) as Matchers;

export const expect = Object.assign(
  (value: unknown, said = ''): Matchers & { not: Matchers } => ({ ...matchers(value, said, false), not: matchers(value, said, true) }),
  { stringMatching: (pattern: RegExp): unknown => new Matching((x) => typeof x === 'string' && pattern.test(x)) },
);

interface Spy {
  mock: { calls: unknown[][] };
  mockImplementation(f: Body): Spy;
  mockRestore(): void;
}
export const vi = {
  spyOn(object: object, name: string): Spy {
    const target = object as Record<string, Body>;
    const own = Object.getOwnPropertyDescriptor(target, name);
    let does: Body = target[name];
    const spy = Object.assign(
      function (this: unknown, ...a: unknown[]) {
        spy.mock.calls.push(a);
        return does.apply(this, a);
      },
      {
        mock: { calls: [] as unknown[][] },
        mockImplementation: (f: Body) => ((does = f), spy as Spy),
        mockRestore: () => void (own ? Object.defineProperty(target, name, own) : delete target[name]),
      },
    );
    target[name] = spy;
    return spy;
  },
};
