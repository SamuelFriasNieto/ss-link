// El `vitest` de dentro del motor (vitest.ts) tiene que aceptar y rechazar lo mismo que el de verdad.
import { expect as real, test, vi as realVi } from 'vitest';
import { expect as ours, vi as ourVi } from './vitest';

const throws = (message: string) => () => {
  throw new Error(message);
};
class Point {
  constructor(readonly x: number) {}
}
const called = (vi: typeof ourVi, times: number) => {
  const target = { f: () => 1 };
  const spy = vi.spyOn(target, 'f').mockImplementation(() => 2);
  for (let i = 0; i < times; i++) target.f();
  return spy;
};

const CASES: [string, (expect: typeof ours, vi: typeof ourVi) => void][] = [
  ['toBe', (e) => e(1).toBe(1)],
  ['toBe NaN', (e) => e(NaN).toBe(NaN)],
  ['toBe -0', (e) => e(0).toBe(-0)],
  ['toBe otro objeto', (e) => e({}).toBe({})],
  ['not.toBe', (e) => e(1).not.toBe(1)],
  ['toEqual', (e) => e({ a: [1, { b: 2 }] }).toEqual({ a: [1, { b: 2 }] })],
  ['toEqual distinto', (e) => e({ a: [1, { b: 2 }] }).toEqual({ a: [1, { b: 3 }] })],
  ['toEqual de más', (e) => e({ a: 1, b: 2 }).toEqual({ a: 1 })],
  ['toEqual de menos', (e) => e({ a: 1 }).toEqual({ a: 1, b: 2 })],
  ['toEqual undefined', (e) => e({ a: 1, b: undefined }).toEqual({ a: 1 })],
  ['toEqual undefined al revés', (e) => e({ a: 1 }).toEqual({ a: 1, b: undefined })],
  ['toEqual null', (e) => e(null).toEqual({})],
  ['toEqual -0', (e) => e([0]).toEqual([-0])],
  ['toEqual lista y objeto', (e) => e([1]).toEqual({ 0: 1 })],
  ['toEqual largo', (e) => e([1, 2]).toEqual([1])],
  ['toEqual hueco', (e) => e([undefined]).toEqual([])],
  ['toEqual bytes', (e) => e(Uint8Array.of(1, 2)).toEqual(Uint8Array.of(1, 2))],
  ['toEqual bytes distintos', (e) => e(Uint8Array.of(1, 2)).toEqual(Uint8Array.of(1, 3))],
  ['toEqual bytes y lista', (e) => e(Uint8Array.of(1, 2)).toEqual([1, 2])],
  ['toEqual otro tipo de bytes', (e) => e(Uint8Array.of(1)).toEqual(Uint16Array.of(1))],
  ['toEqual fechas', (e) => e(new Date(1)).toEqual(new Date(2))],
  ['toEqual fechas iguales', (e) => e(new Date(1)).toEqual(new Date(1))],
  ['toEqual conjuntos', (e) => e(new Set([1, 2])).toEqual(new Set([2, 1]))],
  ['toEqual conjuntos distintos', (e) => e(new Set([1, 2])).toEqual(new Set([1, 3]))],
  ['toEqual mapas', (e) => e(new Map([[1, 'a']])).toEqual(new Map([[1, 'b']]))],
  ['toEqual clases', (e) => e(new Point(1)).toEqual({ x: 1 })],
  ['toEqual errores', (e) => e(new Error('a')).toEqual(new Error('b'))],
  ['not.toEqual', (e) => e([1]).not.toEqual([1])],
  ['toMatchObject', (e) => e({ a: 1, b: { c: 2, d: 3 } }).toMatchObject({ b: { c: 2 } })],
  ['toMatchObject distinto', (e) => e({ a: 1, b: { c: 2 } }).toMatchObject({ b: { c: 3 } })],
  ['toMatchObject falta', (e) => e({ a: 1 }).toMatchObject({ b: undefined })],
  ['toMatchObject lista', (e) => e({ a: [1, 2] }).toMatchObject({ a: [1] })],
  ['toMatchObject null', (e) => e(null).toMatchObject({ a: 1 })],
  ['toMatchObject con un error', (e) => e(Object.assign(new Error('no'), { code: 'X' })).toMatchObject({ code: 'X', message: 'no' })],
  ['toMatchObject con otro error', (e) => e(new Error('no')).toMatchObject({ message: 'sí' })],
  ['stringMatching', (e) => e({ v: 'x-1' }).toMatchObject({ v: e.stringMatching(/-\d$/) })],
  ['stringMatching no', (e) => e({ v: 'x' }).toEqual({ v: e.stringMatching(/-\d$/) })],
  ['toBeNull', (e) => e(null).toBeNull()],
  ['toBeNull undefined', (e) => e(undefined).toBeNull()],
  ['toBeGreaterThan', (e) => e(1).toBeGreaterThan(1)],
  ['toBeGreaterThanOrEqual', (e) => e(1).toBeGreaterThanOrEqual(1)],
  ['toBeLessThan', (e) => e(1).toBeLessThan(1)],
  ['toBeLessThanOrEqual', (e) => e(1).toBeLessThanOrEqual(1)],
  ['toBeLessThan NaN', (e) => e(NaN).toBeLessThan(1)],
  ['toContain', (e) => e([1, 2]).toContain(2)],
  ['toContain otro objeto', (e) => e([{}]).toContain({})],
  ['toContain texto', (e) => e('abc').toContain('bd')],
  ['toMatch', (e) => e('abc').toMatch(/B/i)],
  ['toMatch texto', (e) => e('abc').toMatch('d')],
  ['toHaveLength', (e) => e([1]).toHaveLength(1)],
  ['toHaveLength otro', (e) => e('ab').toHaveLength(1)],
  ['toThrow', (e) => e(throws('uno')).toThrow()],
  ['toThrow no', (e) => e(() => 1).toThrow()],
  ['toThrow texto', (e) => e(throws('uno dos')).toThrow('dos')],
  ['toThrow otro texto', (e) => e(throws('uno')).toThrow('dos')],
  ['toThrow patrón', (e) => e(throws('uno')).toThrow(/^dos/)],
  ['not.toThrow', (e) => e(throws('uno')).not.toThrow()],
  ['toHaveBeenCalledOnce', (e, vi) => e(called(vi, 1)).toHaveBeenCalledOnce()],
  ['toHaveBeenCalledOnce dos veces', (e, vi) => e(called(vi, 2)).toHaveBeenCalledOnce()],
];

const passes = (f: () => void) => {
  try {
    f();
    return true;
  } catch {
    return false;
  }
};

test.each(CASES)('%s', (_name, check) => {
  const wanted = passes(() => check(real as unknown as typeof ours, realVi as unknown as typeof ourVi));
  real(passes(() => check(ours, ourVi))).toBe(wanted);
});

test('una espía deja como estaba lo que espiaba', () => {
  const target = { f: () => 1 };
  const spy = ourVi.spyOn(target, 'f');
  real(target.f()).toBe(1); // sin otra cosa que hacer, llama a la de verdad
  spy.mockImplementation(() => 2);
  real(target.f()).toBe(2);
  real(spy.mock.calls).toHaveLength(2);
  spy.mockRestore();
  real(target.f()).toBe(1);
});

test('toThrow llama a la función una sola vez, también cuando no lanza lo que se espera', () => {
  let times = 0;
  const f = () => {
    times++;
    throw new Error('uno');
  };
  real(() => ours(f).toThrow('dos')).toThrow('uno');
  real(times).toBe(1); // cargar una ROM dos veces tira el proceso
});
