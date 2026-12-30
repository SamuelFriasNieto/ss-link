import { expect, test } from 'vitest';
import { openScript, scriptRoutes } from './script';
import { call, native, scriptFile } from './test/fake-script';

test('un guion: sus celdas, también las negativas y las que ocupan cinco trozos', () => {
  const data = [0, 1, 63, 64, -1, -64, -65, 0x7fffffff, -0x80000000, 7000];
  expect([...openScript(scriptFile({ data }))!.data]).toEqual(data);
});

test('cada llamada, con su función y con los datos que se le dan, en su orden', () => {
  const script = openScript(scriptFile({ functions: { one: [native(0x1234, 5, 40000, 7)], two: [call('one', 9, 8)] } }))!;
  const calls = script.functions.flatMap((f) => f.calls);
  expect(calls.find((c) => c.native === 0x1234)?.args).toEqual([5, 40000, 7]);
  const inner = calls.find((c) => c.args[0] === 9)!;
  expect(inner.args).toEqual([9, 8]);
  expect(script.functions.find((f) => f.start === inner.target)?.calls[0].native).toBe(0x1234);
});

test('qué funciones alcanza cada guion, también a través de otras', () => {
  const script = openScript(
    scriptFile({ functions: { deep: [native(1)], middle: [call('deep')], other: [native(2)] }, scripts: { 1: 'middle', 5: 'other' } }),
  )!;
  const natives = [...scriptRoutes(script)].map(([id, starts]) => [
    id,
    script.functions
      .filter((f) => starts.has(f.start))
      .flatMap((f) => f.calls.map((c) => c.native))
      .filter(Boolean),
  ]);
  expect(natives).toEqual([
    [1, [1]],
    [5, [2]],
  ]);
});

test('lo que no es un guion, o está cortado, no se abre', () => {
  const file = scriptFile({ data: [1, 2, 3] });
  expect(openScript(file)).not.toBeNull();
  expect(openScript(file.subarray(0, file.length - 2))).toBeNull();
  expect(openScript(new Uint8Array(200))).toBeNull();
  expect(openScript(new Uint8Array(4))).toBeNull();
});
