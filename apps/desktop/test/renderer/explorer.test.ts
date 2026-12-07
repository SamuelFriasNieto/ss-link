// @vitest-environment jsdom
import { expect, test } from 'vitest';
import { fieldRefSnippet } from '../../src/renderer/explorer';
import { parseAddressTable } from '../../src/game/addresses';

test('dirección fija en hexadecimal', () => {
  expect(JSON.parse(fieldRefSnippet(0x0211186c, [], 16))).toEqual({ base: '0x0211186C', offsets: [], type: 'u16' });
});

test('cadena de punteros', () => {
  expect(JSON.parse(fieldRefSnippet(0x02101d40, [0x2c, 0x4], 32))).toEqual({ base: '0x02101D40', offsets: ['0x2C', '0x4'], type: 'u32' });
});

test('lo copiado se puede pegar tal cual en la tabla', () => {
  const ref = JSON.parse(fieldRefSnippet(0x02101d40, [0x2c], 8));
  expect(parseAddressTable({ game: 'IPGS', fields: { x: ref } }).fields.x).toEqual({ base: 0x02101d40, offsets: [0x2c], type: 'u8' });
});
