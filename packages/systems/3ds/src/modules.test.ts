import { expect, test } from 'vitest';
import { loadedModules, moduleSegment } from './modules';
import { GappyMemory, putModules } from './testing';

const [POINTER, CODE] = [0x005d0e88, 0x006a5000];
const names = (memory: GappyMemory) => [...loadedModules(memory, 'main', POINTER).keys()];

test('las piezas cargadas, por su nombre, con su código y sus datos', () => {
  const memory = new GappyMemory();
  putModules(memory, POINTER, [
    { name: 'DllField', at: CODE, code: 0x2000, data: { address: 0x081820f0, length: 0x11b8 } },
    { name: 'DllBackGround', at: 0x006c8000, code: 0x100 },
  ]);
  const found = loadedModules(memory, 'main', POINTER);
  expect([...found]).toEqual([
    ['DllField', CODE],
    ['DllBackGround', 0x006c8000],
  ]);
  expect(moduleSegment(memory, 'main', CODE, 'code')).toEqual({ address: CODE + 0x180, length: 0x2000 });
  expect(moduleSegment(memory, 'main', CODE, 'data')).toEqual({ address: 0x081820f0, length: 0x11b8 });
  expect(moduleSegment(memory, 'main', 0x006c8000, 'data')).toBeNull();
});

test('sin arrancar, o sin piezas, no hay ninguna', () => {
  const memory = new GappyMemory();
  expect(names(memory)).toEqual([]);
  putModules(memory, POINTER, []);
  expect(names(memory)).toEqual([]);
});

test('una lista que no acaba no cuelga, y una pieza que ya no está no se puede leer', () => {
  const memory = new GappyMemory();
  putModules(memory, POINTER, [{ name: 'DllField', at: CODE, code: 0x100 }]);
  memory.w32(CODE + 0x88, CODE);
  expect(names(memory)).toEqual(['DllField']);
  memory.unmap(CODE, 0x1000);
  expect([names(memory), moduleSegment(memory, 'main', CODE, 'code')]).toEqual([[], null]);
});
