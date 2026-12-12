import { describe, expect, test } from 'vitest';
import { packState, unpackState } from '../../src/engine/state-file';

const META = { rom: 'a94a8fe5ccb19ba61c4c0873d391e987982fbbd3', core: 'melonDS DS 1.4.0' };
const ascii = (s: string) => [...s].map((c) => c.charCodeAt(0));
/** Un archivo escrito a mano: marca, versión, largo de la cabecera (4 bytes, el menos significativo primero), cabecera y datos. */
const file = (o: { magic?: string; version?: number; header: string; length?: number; data?: number[] }) => {
  const header = ascii(o.header);
  const length = o.length ?? header.length;
  return Uint8Array.from([...ascii(o.magic ?? 'SSLS'), o.version ?? 1, length & 0xff, length >> 8, 0, 0, ...header, ...(o.data ?? [1, 2])]);
};

describe('archivo de un estado de guardado', () => {
  test('lleva de qué ROM es y con qué núcleo se hizo, y devuelve los datos del núcleo tal cual', () => {
    const packed = packState(META, Uint8Array.of(9, 8, 7));
    expect(unpackState(packed)).toEqual({ meta: META, data: Uint8Array.of(9, 8, 7) });
  });

  test('se lee un archivo escrito a mano con el formato', () => {
    expect(unpackState(file({ header: '{"rom":"ab","core":"c"}' }))).toEqual({ meta: { rom: 'ab', core: 'c' }, data: Uint8Array.of(1, 2) });
  });

  test.each([
    ['vacío', new Uint8Array(0)],
    ['con otra marca', file({ magic: 'XXXX', header: '{"rom":"ab","core":"c"}' })],
    ['de otra versión', file({ version: 2, header: '{"rom":"ab","core":"c"}' })],
    ['con la cabecera más larga que el archivo', file({ header: '{"rom":"ab","core":"c"}', length: 300 })],
    ['con una cabecera que no es JSON', file({ header: '{x}' })],
    ['sin la ROM', file({ header: '{"core":"c"}' })],
    ['con una ROM que no es texto', file({ header: '{"rom":1,"core":"c"}' })],
    ['sin el núcleo', file({ header: '{"rom":"ab"}' })],
    ['sin datos del núcleo', file({ header: '{"rom":"ab","core":"c"}', data: [] })],
  ])('un archivo %s no se entiende', (_name, bytes) => {
    expect(unpackState(bytes)).toBeNull();
  });
});
