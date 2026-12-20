import { encodePartyPk4, ITEM_MAX, MAX_SPECIES, toWire } from '@ss-link/family-pokemon';
import { partyMon } from '@ss-link/family-pokemon/testing';
import { expect, test } from 'vitest';
import { parseChallenge } from './wire';

const route = { v: 1, source: 'abc', target: 'xyz', owner: 'abc', n: 1 };
const mon = (species: number, item: number) => toWire(encodePartyPk4(partyMon({ pid: 7, nickname: 'ANA', species, item, hp: 20, maxHp: 20, level: 5 })));
const last = mon(MAX_SPECIES, ITEM_MAX);
const accept = { ...route, t: 'accept', money: 123, options: { wager: 100, exp: false, double: false }, team: [last] };

test('equipo completo con los límites de su formato', () => {
  expect(parseChallenge(accept)).toEqual(accept);
  for (const team of [[], Array(7).fill(last), [last, null], [mon(MAX_SPECIES + 1, 0)], [mon(1, ITEM_MAX + 1)],
    [{ ...last, format: 'pk5' }], [{ ...last, protocol: 2 }], [{ ...last, data: '!!!!' }], [{ ...last, data: last.data.slice(4) }]]) {
    expect(parseChallenge({ ...accept, team })).toBeNull();
  }
});

test('descarta mensajes y rutas inválidos sin entregar partes al motor', () => {
  for (const change of [{ v: 2 }, { source: '' }, { target: 'abc' }, { owner: 'otro' }, { n: 0 }, { n: 1.5 },
    { money: -1 }, { money: 1000000 }, { t: 'offer', options: { wager: 100, double: 1, exp: false } },
    { t: 'result', result: 'win' }, { t: 'data', data: { n: 0, ack: 0, p: [[0, 1, '!!!!']] } },
    { t: 'data', data: { n: 0, ack: 0, p: Array(10).fill([0, 1, 'A'.repeat(2000)]) } }]) {
    expect(parseChallenge({ ...accept, ...change })).toBeNull();
  }
  expect(parseChallenge(null)).toBeNull();
});

test('el anuncio acepta los ids de la sala y descarta versiones y contadores inválidos', () => {
  const msg = { v: 1, t: 'ready', you: 'ana.1', revision: 1, source: 'abc',
    status: { format: 'pk4', rules: 'hgss', money: 500, fighters: 2, busy: null } };
  expect(parseChallenge(msg)).toEqual(msg);
  for (const change of [{ you: 'a'.repeat(41) }, { revision: -1 }, { v: 0 }, { status: { ...msg.status, fighters: 7 } }]) {
    expect(parseChallenge({ ...msg, ...change })).toBeNull();
  }
});
