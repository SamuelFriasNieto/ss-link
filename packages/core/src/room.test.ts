import { describe, expect, test } from 'vitest';
import type { PeerHello, RoomPeer } from './ports';
import { cleanName, isRoomId, parsePeerHello, parseRoomPeer } from './room';

const hello: PeerHello = {
  systemId: 'nds',
  familyId: 'pokemon',
  engineId: 'pokemon-hgss',
  versionId: 'soul-silver-es',
  label: 'Pokémon Edición Plata SoulSilver (España)',
  familyWire: 1,
  features: ['status-panel', 'friend-panel'],
};
const peer: RoomPeer = { id: 'p1', name: 'Pablo', appVersion: '0.2.0', game: hello };

describe('cleanName', () => {
  test('quita espacios de los extremos y acepta hasta 24 caracteres (también acentos y emojis)', () => {
    expect(cleanName('  Ñandú  ')).toBe('Ñandú');
    expect(cleanName('😀'.repeat(24))).toBe('😀'.repeat(24));
    expect(cleanName('a'.repeat(24))).toBe('a'.repeat(24));
  });

  test('rechaza lo que no es texto, vacíos, demasiado largos o con caracteres de control', () => {
    expect(cleanName(7)).toBeNull();
    expect(cleanName('')).toBeNull();
    expect(cleanName('   ')).toBeNull();
    expect(cleanName('a'.repeat(25))).toBeNull();
    expect(cleanName('ho\u0007la')).toBeNull();
    expect(cleanName('dos\nlíneas')).toBeNull();
  });

  test('rechaza caracteres invisibles o de dirección del texto, con los que se imita otro nombre', () => {
    expect(cleanName('Pab\u200Blo')).toBeNull();
    expect(cleanName('\u202Eolbap')).toBeNull();
    expect(cleanName('Pablo\u2066')).toBeNull();
    expect(cleanName('Pa\u2028blo')).toBeNull();
  });
});

describe('isRoomId', () => {
  test('de 1 a 40 caracteres, sin caracteres ocultos', () => {
    expect(isRoomId('p1')).toBe(true);
    expect(isRoomId('x'.repeat(40))).toBe(true);
    expect(isRoomId('')).toBe(false);
    expect(isRoomId('x'.repeat(41))).toBe(false);
    expect(isRoomId('0.2.0\u202E')).toBe(false);
    expect(isRoomId(7)).toBe(false);
  });
});

describe('parsePeerHello', () => {
  test('acepta un anuncio válido y se queda solo con los campos conocidos', () => {
    expect(parsePeerHello({ ...hello, extra: 'x' })).toEqual(hello);
    expect(parsePeerHello({ ...hello, familyId: null, engineId: null, versionId: null, familyWire: null, features: [] })).toMatchObject({
      familyId: null,
      familyWire: null,
    });
  });

  test('rechaza campos que faltan o con otro tipo', () => {
    expect(parsePeerHello(null)).toBeNull();
    expect(parsePeerHello(5)).toBeNull();
    expect(parsePeerHello([])).toBeNull();
    expect(parsePeerHello({ ...hello, systemId: undefined })).toBeNull();
    expect(parsePeerHello({ ...hello, familyId: 3 })).toBeNull();
    expect(parsePeerHello({ ...hello, familyWire: '1' })).toBeNull();
    expect(parsePeerHello({ ...hello, familyWire: 1.5 })).toBeNull();
    expect(parsePeerHello({ ...hello, familyWire: -1 })).toBeNull();
    expect(parsePeerHello({ ...hello, features: null })).toBeNull();
    expect(parsePeerHello({ ...hello, features: 'friend-panel' })).toBeNull();
    expect(parsePeerHello({ ...hello, features: [1] })).toBeNull();
  });

  test('rechaza textos y listas demasiado grandes', () => {
    expect(parsePeerHello({ ...hello, label: 'x'.repeat(81) })).toBeNull();
    expect(parsePeerHello({ ...hello, label: 'dos\nlíneas' })).toBeNull();
    expect(parsePeerHello({ ...hello, label: 'Plata\u202E' })).toBeNull();
    expect(parsePeerHello({ ...hello, systemId: 'x'.repeat(41) })).toBeNull();
    expect(parsePeerHello({ ...hello, features: Array(17).fill('x') })).toBeNull();
    expect(parsePeerHello({ ...hello, features: ['x'.repeat(41)] })).toBeNull();
    expect(parsePeerHello({ ...hello, label: 'x'.repeat(80), features: Array(16).fill('x'.repeat(40)) })).not.toBeNull();
  });
});

describe('parseRoomPeer', () => {
  test('acepta un jugador válido, con o sin juego, y se queda solo con los campos conocidos', () => {
    expect(parseRoomPeer({ ...peer, extra: 1 })).toEqual(peer);
    expect(parseRoomPeer({ ...peer, game: null })).toEqual({ ...peer, game: null });
  });

  test('rechaza jugadores mal formados', () => {
    expect(parseRoomPeer(undefined)).toBeNull();
    expect(parseRoomPeer({ ...peer, id: '' })).toBeNull();
    expect(parseRoomPeer({ ...peer, id: 'x'.repeat(41) })).toBeNull();
    expect(parseRoomPeer({ ...peer, name: 7 })).toBeNull();
    expect(parseRoomPeer({ ...peer, name: 'a'.repeat(25) })).toBeNull();
    expect(parseRoomPeer({ ...peer, name: ' Pablo ' })).toBeNull();
    expect(parseRoomPeer({ ...peer, appVersion: null })).toBeNull();
    expect(parseRoomPeer({ ...peer, appVersion: '0.2.0\u202E' })).toBeNull();
    expect(parseRoomPeer({ ...peer, game: 5 })).toBeNull();
    expect(parseRoomPeer({ ...peer, game: { ...hello, features: null } })).toBeNull();
    expect(parseRoomPeer({ ...peer, game: undefined })).toBeNull();
  });
});
