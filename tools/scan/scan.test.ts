import { describe, expect, test } from 'vitest';
import { parseScanArgs, scan } from './scan';

/** Un volcado de 16 bytes con estos valores de 16 bits en esas posiciones (el resto, 0). */
function dump(values: Record<number, number>, size = 16): Uint8Array {
  const bytes = new Uint8Array(size);
  const view = new DataView(bytes.buffer);
  for (const [at, v] of Object.entries(values)) view.setUint16(Number(at), v, true);
  return bytes;
}

describe('scan', () => {
  test('lo que ha subido entre dos volcados', () => {
    const a = dump({ 0: 10, 4: 10, 8: 10 });
    const b = dump({ 0: 11, 4: 9, 8: 10 });
    expect(scan([a, b], { width: 16, steps: ['sube'], values: [null, null] })).toEqual([0]);
  });

  test('bajado, igual y cambiado', () => {
    const a = dump({ 0: 10, 4: 10, 8: 10 });
    const b = dump({ 0: 11, 4: 9, 8: 10 });
    expect(scan([a, b], { width: 16, steps: ['baja'], values: [null, null] })).toEqual([4]);
    expect(scan([a, b], { width: 16, steps: ['cambia'], values: [null, null] })).toEqual([0, 4]);
    // Las posiciones a 0 en los dos volcados también son «iguales».
    expect(scan([a, b], { width: 16, steps: ['igual'], values: [null, null] })).toEqual([2, 6, 8, 10, 12, 14]);
  });

  test('cambiado en una cantidad exacta, hacia arriba o hacia abajo', () => {
    const a = dump({ 0: 10, 4: 10 });
    const b = dump({ 0: 11, 4: 12 });
    expect(scan([a, b], { width: 16, steps: ['+1'], values: [null, null] })).toEqual([0]);
    expect(scan([b, a], { width: 16, steps: ['-2'], values: [null, null] })).toEqual([4]);
  });

  test('con un valor conocido en un volcado', () => {
    const a = dump({ 0: 695, 4: 3 });
    const b = dump({ 0: 696, 4: 4 });
    expect(scan([a, b], { width: 16, steps: ['sube'], values: [695, null] })).toEqual([0]);
  });

  test('tiene que cumplirse en todos los pasos: dos a la derecha y uno abajo', () => {
    // En 0, la X: 5, 6, 7, 7. En 2, la Y: no sube al ir a la derecha. En 6, otro valor que sube dos veces y luego cambia.
    const dumps = [dump({ 0: 5, 2: 7, 6: 5 }), dump({ 0: 6, 2: 7, 6: 6 }), dump({ 0: 7, 2: 7, 6: 7 }), dump({ 0: 7, 2: 8, 6: 9 })];
    expect(scan(dumps, { width: 16, steps: ['sube', 'sube', 'igual'], values: [null, null, null, null] })).toEqual([0]);
  });

  test('alinea cada ancho a su tamaño: 8 bits en cualquier byte, 32 bits cada 4', () => {
    const a = new Uint8Array([1, 1, 1, 1, 1, 1, 1, 1]);
    const b = new Uint8Array([1, 2, 1, 1, 1, 1, 1, 1]);
    expect(scan([a, b], { width: 8, steps: ['sube'], values: [null, null] })).toEqual([1]);
    expect(scan([a, b], { width: 32, steps: ['sube'], values: [null, null] })).toEqual([0]);
  });

  test('los volcados tienen que ser del mismo tamaño', () => {
    expect(() => scan([new Uint8Array(8), new Uint8Array(16)], { width: 16, steps: ['igual'], values: [null, null] })).toThrow(/tamaño/);
  });
});

describe('parseScanArgs', () => {
  test('volcados con una relación entre cada dos, y valores conocidos con =', () => {
    expect(parseScanArgs(['16', 'runA-a=695', 'sube', 'runA-b', '+1', 'runA-c=0x2B9'])).toEqual({
      width: 16,
      dumps: ['runA-a', 'runA-b', 'runA-c'],
      steps: ['sube', '+1'],
      values: [695, null, 0x2b9],
    });
  });

  test('un solo volcado con su valor: buscar ese valor', () => {
    expect(parseScanArgs(['32', 'a=7'])).toEqual({ width: 32, dumps: ['a'], steps: [], values: [7] });
  });

  test('el mayor valor que cabe en el ancho', () => {
    expect(parseScanArgs(['8', 'a=255']).values).toEqual([255]);
    expect(parseScanArgs(['32', 'a=0xFFFFFFFF']).values).toEqual([0xffffffff]);
  });

  test.each([
    [['12', 'a'], /ancho/],
    [['16'], /volcado/],
    [['16', 'a', 'sube'], /después de «sube»/],
    [['16', 'a', 'arriba', 'b'], /«arriba»/],
    [['16', 'a', 'b'], /«b»/],
    [['16', 'a=diez'], /valor/],
    [['16', '../fuera'], /nombre/],
    [['16', 'a='], /valor/],
    [['16', 'a=1=2'], /valor/],
    [['16', 'a=-1'], /cabe/],
    [['8', 'a=256'], /cabe/],
    [['16', 'a=65536'], /cabe/],
  ])('rechaza %j diciendo por qué', (args, why) => {
    expect(() => parseScanArgs(args)).toThrow(why);
  });
});
