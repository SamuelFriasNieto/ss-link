import { expect, test } from 'vitest';
import { fromWire, parseWirePartyMon, parseWirePokemon, toWire, toWirePartyMon } from '../wire';
import { rawPk6 } from '../testing';
import { Party6 } from './party';
import { decodePartyPk6, editPartyPk6, emptyPk6, isEmptyPk6, monCare6 } from './pk6';

const pk6 = (species = 653, plainBattle = false, item = 17, ability = 66, move = 52) => rawPk6({ species, plainBattle, item, ability, move });

test('lee cada Pokémon sin modificar sus bytes', () => {
  const raws = [pk6(), pk6(656)];
  const before = raws.map((r) => r.slice());
  const team = new Party6().read(raws);
  expect(team.map((mon) => mon.species)).toEqual([653, 656]);
  expect(team[0]).toEqual({
    generation: 6,
    species: 653,
    pid: 123,
    item: 17,
    ability: 66,
    hiddenAbility: true,
    nickname: 'Fénix',
    level: 5,
    nature: 14,
    form: 2,
    egg: true,
    hp: 18,
    maxHp: 20,
    moves: [
      { id: 10, pp: 33 },
      { id: 52, pp: 20 },
    ],
    stats: { hp: 20, atk: 10, def: 9, spe: 13, spa: 12, spd: 10 },
    ivs: { hp: 31, atk: 0, def: 0, spe: 7, spa: 0, spd: 0 },
    evs: { hp: 1, atk: 2, def: 3, spe: 4, spa: 5, spd: 6 },
  });
  expect(raws).toEqual(before);
});

test('dice si es hembra; un macho o uno sin sexo, no', () => {
  expect([0, 1, 2].map((sex) => decodePartyPk6(rawPk6({ sex }))?.female)).toEqual([undefined, true, undefined]);
});

test('uno a medio descifrar sigue como en la lectura anterior, y si no la hay se omite', () => {
  const party = new Party6();
  const other = rawPk6({ species: 656, key: 0x12777 });
  const half = rawPk6({ species: 656, key: 0x12777, plainBattle: true });
  expect(party.read([pk6(), half])).toHaveLength(1);
  const both = party.read([pk6(), other]);
  expect(party.read([pk6(), half])).toEqual(both);
  // Al salir del equipo se olvida.
  party.read([pk6(), null]);
  expect(party.read([pk6(), half])).toHaveLength(1);
});

test('rechaza una caja sin datos de combate, especie imposible, suma incorrecta y PS imposibles', () => {
  expect(decodePartyPk6(pk6().slice(0, 232))).toBeNull();
  expect(decodePartyPk6(pk6(722))).toBeNull();
  for (const offset of [64, 0xf1, 0xf3]) {
    const bad = pk6();
    bad[offset] ^= 0x80;
    expect(decodePartyPk6(bad)).toBeNull();
  }
});

test('PK6 completo de Kalos va y vuelve en v1 con los límites de X e Y', () => {
  const raw = pk6(721, false, 717, 188, 617);
  const wire = toWire(raw, 'pk6');
  const parsed = parseWirePokemon(JSON.parse(JSON.stringify(wire)));
  expect(parsed).toEqual(wire);
  expect(fromWire(parsed!)).toEqual(raw);
  expect(parseWirePokemon({ ...wire, format: 'pk5' })).toBeNull();
  for (const bad of [pk6(722), pk6(653, true), pk6(653, false, 718), pk6(653, false, 17, 189), pk6(653, false, 17, 66, 618)]) {
    expect(parseWirePokemon(toWire(bad, 'pk6'))).toBeNull();
  }
});

test('el resumen de Kalos valida por separado el objeto y la habilidad', () => {
  const mon = { ...decodePartyPk6(pk6(721, false, 717, 188))!, egg: false };
  const wire = toWirePartyMon(mon);
  expect(parseWirePartyMon(wire)).toMatchObject({ generation: 6, species: 721, item: 717, details: { ability: 188 } });
  expect(parseWirePartyMon({ ...wire, species: 722 })).toBeNull();
  expect(parseWirePartyMon({ ...wire, item: 718 })?.item).toBeUndefined();
  expect(parseWirePartyMon({ ...wire, details: { ...wire.details, ability: 189 } })?.details?.ability).toBeUndefined();
});

test('lo que necesita curarse: los PS, el estado y los PP, con sus Más PP', () => {
  expect(monCare6(rawPk6({ egg: false, hp: 3, status: 8, pp: [33, 0, 20], ppUps: [0, 0, 2] }))).toEqual({
    egg: false,
    hp: 3,
    maxHp: 20,
    status: 8,
    moves: [
      { id: 10, pp: 33, ppUps: 0 },
      { id: 52, pp: 20, ppUps: 2 },
    ],
  });
  expect(monCare6(rawPk6())?.egg).toBe(true);
  expect(monCare6(rawPk6({ plainBattle: true }))).toBeNull();
});

test('cambiar datos sueltos deja lo demás igual, y se sigue pudiendo leer', () => {
  const raw = rawPk6();
  expect(editPartyPk6(raw, () => {})).toEqual(raw);
  expect(decodePartyPk6(editPartyPk6(raw, (data) => data.setUint8(0xec, 40))!)).toEqual({ ...decodePartyPk6(raw)!, level: 40 });
  expect(editPartyPk6(raw.slice(1), () => {})).toBeNull();
});

test('un hueco vacío va cifrado, y no es un Pokémon ni todo ceros', () => {
  const almost = emptyPk6();
  almost[250] ^= 1;
  expect([emptyPk6(), pk6(), almost, new Uint8Array(260), emptyPk6().slice(0, 232)].map(isEmptyPk6)).toEqual([true, false, false, false, false]);
  expect(decodePartyPk6(emptyPk6())).toBeNull();
});
