import { expect, test } from 'vitest';
import type { PartyMon } from '../mon';
import { partyMon } from '../testing';
import { fromWire, parseWirePartyMon, parseWirePokemon, toWire, toWirePartyMon } from '../wire';
import { decodePartyPk3, encodePartyPk3 } from './pk3';

const swampert: PartyMon = partyMon({
  generation: 3,
  pid: 7,
  species: 260,
  nickname: 'Ñandú',
  level: 50,
  hp: 120,
  maxHp: 160,
  item: 376,
  ability: 67,
  moves: [{ id: 354, pp: 5 }],
});
const raw = (m: Partial<PartyMon> = {}) => encodePartyPk3({ ...swampert, ...m });

test('un Pokémon de Hoenn completo va y vuelve', () => {
  const wire = toWire(raw(), 'pk3');
  const parsed = parseWirePokemon(JSON.parse(JSON.stringify(wire)));
  expect(parsed).toEqual(wire);
  expect(fromWire(parsed!)).toEqual(raw());
  expect(decodePartyPk3(fromWire(parsed!))).toEqual(swampert);
});

test('un pk3 que no cuadra no se acepta', () => {
  const wire = toWire(raw(), 'pk3');
  for (const format of ['pk4', 'pk5', 'pk6', 'pk2']) expect(parseWirePokemon({ ...wire, format })).toBeNull();
  const broken = raw();
  broken[0x30] ^= 1;
  for (const bad of [broken, raw({ item: 377 }), raw({ moves: [{ id: 355, pp: 5 }] })]) expect(parseWirePokemon(toWire(bad, 'pk3'))).toBeNull();
});

test('el resumen va y vuelve, con la especie nacional y sus propios límites', () => {
  const wire = toWirePartyMon(swampert);
  expect(parseWirePartyMon(JSON.parse(JSON.stringify(wire)))).toEqual(wire);
  expect(wire).toMatchObject({ generation: 3, species: 260, item: 376, details: { ability: 67 } });
  expect(parseWirePartyMon({ ...wire, species: 386 })?.species).toBe(386);
  expect(parseWirePartyMon({ ...wire, species: 387 })).toBeNull();
  expect(parseWirePartyMon({ ...wire, item: 377 })?.item).toBeUndefined();
  expect(parseWirePartyMon({ ...wire, details: { ...wire.details, ability: 77 } })?.details?.ability).toBeUndefined();
});

test('de un huevo no viaja ni el detalle ni el objeto', () => {
  const wire = toWirePartyMon({ ...swampert, egg: true });
  expect(wire).toMatchObject({ egg: true, species: 260 });
  expect(wire.details).toBeUndefined();
  expect(wire.item).toBeUndefined();
  expect(parseWirePartyMon(wire)).toEqual(wire);
});
