import { isUnavailable, MemoryView } from '@ss-link/core';
import { encodePartyPk5, type PartyMon, PK5_PARTY_SIZE } from '@ss-link/family-pokemon';
import { partyMon } from '@ss-link/family-pokemon/testing';
import { describe, expect, test } from 'vitest';
import { battleReader } from './battle';
import { loadVersions } from './versions';

const BASE = 0x02000000;
const version = loadVersions()[0];
const [MODULE, SETUP, MONS] = [0x0226972c, 0x0225971c, 0x02270000];

const mon = (species: number, over: Partial<PartyMon> = {}) =>
  partyMon({
    generation: 5,
    pid: species * 0x101,
    species,
    nickname: `P${species}`,
    level: 20,
    hp: 50,
    maxHp: 50,
    moves: [
      { id: 33, pp: 35 },
      { id: 57, pp: 15 },
    ],
    ...over,
  });
const TEAM = [mon(498), mon(504), mon(506)];
const FOES = [mon(442), mon(604), mon(350)];

/** Lo que el combate lleva de un Pokémon: quién es en su bando (`id`, el orden de su equipo) y lo que ha cambiado. */
interface Fighter {
  mon: PartyMon;
  id: number;
  hp?: number;
  level?: number;
  pp?: number;
}
const side = (mons: PartyMon[], first: number, order = mons.map((_, i) => i)): Fighter[] => order.map((i) => ({ mon: mons[i], id: first + i }));

interface Battle {
  kind?: number;
  rule?: number;
  /** Los combatientes de cada cliente: tú, el rival, tu compañero y el otro rival. */
  clients?: (Fighter[] | undefined)[];
  names?: (string | undefined)[];
}

/** La memoria con un combate: el módulo principal, sus datos de entrada y los combatientes de la copia que se ve. */
function ram({ kind = 1, rule = 0, clients = [side(TEAM, 0), side(FOES, 12)], names = [undefined, 'Zeo'] }: Battle = {}) {
  const raw = new Uint8Array(0x400000);
  const dv = new DataView(raw.buffer);
  const u32 = (at: number, v: number) => dv.setUint32(at - BASE, v, true);
  const u16 = (at: number, v: number) => dv.setUint16(at - BASE, v, true);
  const u8 = (at: number, v: number) => dv.setUint8(at - BASE, v);
  u32(version.battlePointer, MODULE);
  u32(MODULE, SETUP);
  u32(MODULE + 0xc8, MODULE);
  u32(SETUP, kind);
  u32(SETUP + 4, rule);
  let next = MONS;
  clients.forEach((fighters, client) => {
    const party = MODULE + 0xcc + client * 0x1c;
    u8(party + 0x18, fighters?.length ?? 0);
    fighters?.forEach(({ mon, id, hp = mon.hp, level = mon.level, pp }, i) => {
      const source = next;
      const param = next + 0x100;
      next += 0x400;
      u32(party + i * 4, param);
      raw.set(encodePartyPk5(mon), source - BASE);
      u32(param, source);
      u16(param + 0x0e, mon.maxHp);
      u16(param + 0x10, hp);
      u8(param + 0x18, level);
      u8(param + 0x19, id);
      mon.moves.forEach((move, m) => {
        u16(param + 0x104 + m * 14, move.id);
        u8(param + 0x106 + m * 14, m === 0 ? (pp ?? move.pp) : move.pp);
      });
    });
  });
  names.forEach((name, client) => {
    if (name === undefined) return;
    const [trainer, text] = [next, next + 0x40];
    next += 0x80;
    u32(SETUP + 0x48 + client * 4, trainer);
    u32(trainer + 0x14, text);
    u16(text, 16);
    u16(text + 2, name.length);
    [...name].forEach((c, i) => u16(text + 8 + i * 2, c.charCodeAt(0)));
    u16(text + 8 + name.length * 2, 0xffff);
  });
  return { raw, u32, u16, u8 };
}
const reader = (raw: Uint8Array | null) =>
  battleReader({ locale: 'es', memory: () => raw && new MemoryView({ name: 'main', base: BASE, size: raw.length }, raw) }, version);
function read(raw: Uint8Array) {
  const battle = reader(raw).read();
  if (isUnavailable(battle)) throw new Error(battle.reason);
  return battle;
}
const NOTHING = { unavailable: true, reason: 'No hay combate' };

describe('los bandos', () => {
  test('un entrenador: su nombre, su equipo y el tuyo, con el primero en el campo', () => {
    expect(read(ram().raw)).toEqual({
      kind: 'trainer',
      player: { trainer: null, mons: TEAM, active: [0] },
      foes: [{ trainer: 'Zeo', mons: FOES, active: [0] }],
      source: 'engine',
    });
  });

  test('un salvaje no tiene nombre', () => {
    expect(read(ram({ kind: 0, clients: [side(TEAM, 0), side([FOES[0]], 12)], names: [] }).raw)).toMatchObject({
      kind: 'wild',
      foes: [{ trainer: null, mons: [FOES[0]], active: [0] }],
    });
  });

  // El juego cambia de sitio a quien sale: el equipo se enseña siempre en su orden, y quién está en el campo sale de ahí.
  test('un cambio fuera de orden no descoloca el equipo', () => {
    const { foes, player } = read(ram({ clients: [side(TEAM, 0, [1, 0, 2]), side(FOES, 12, [2, 1, 0])] }).raw);
    expect(foes[0]).toMatchObject({ mons: FOES, active: [2] });
    expect(player).toMatchObject({ mons: TEAM, active: [1] });
  });

  test.each([
    ['doble', 1, [1, 0]],
    ['triple', 2, [1, 0, 2]],
    ['rotatorio, con el que lucha el primero', 3, [1, 0, 2]],
  ])('%s', (_, rule, active) => {
    expect(read(ram({ rule, clients: [side(TEAM, 0), side(FOES, 12, [1, 0, 2])] }).raw).foes[0].active).toEqual(active);
  });

  test('un debilitado al que no sustituye nadie ya no está en el campo', () => {
    const down = side(FOES, 12).map((f, i) => ({ ...f, hp: i === 1 ? 0 : f.hp }));
    expect(read(ram({ rule: 1, clients: [side(TEAM, 0), down] }).raw).foes[0].active).toEqual([0]);
  });

  test('con un compañero y dos rivales, cada uno lleva uno al campo, y tu bando es solo el tuyo', () => {
    const raw = ram({
      rule: 1,
      clients: [side(TEAM, 0), side(FOES, 12), side([mon(1)], 6), side([mon(2), mon(3)], 18, [1, 0])],
      names: [undefined, 'Ana', 'Bel', 'Leo'],
    }).raw;
    expect(read(raw)).toMatchObject({
      player: { mons: TEAM, active: [0] },
      foes: [
        { trainer: 'Ana', active: [0] },
        { trainer: 'Leo', mons: [mon(2), mon(3)], active: [1] },
      ],
    });
  });
});

/** En pareja (ADR 0038) cada juego tiene al retado en el primer puesto, y al compañero en el suyo. */
describe('en pareja', () => {
  const MATE = [mon(16), mon(20)];
  const clients = [side(TEAM, 0), side(FOES.slice(0, 2), 12), side(MATE, 6), side(FOES.slice(2), 18)];
  /** Deja un equipo en la copia de la partida. */
  const withSave = (made: ReturnType<typeof ram>, team: PartyMon[]) => {
    const [control, save] = [0x02300000, 0x02310000];
    made.u32(version.savePointer, control);
    made.u32(control + 0x98, save);
    made.u32(save + 0x18e00, 6);
    made.u32(save + 0x18e04, team.length);
    team.forEach((m, i) => made.raw.set(encodePartyPk5(m), save + 0x18e08 + i * PK5_PARTY_SIZE - BASE));
    return made;
  };

  test.each([
    ['el retado', TEAM],
    ['el compañero', MATE],
  ])('tu bando es el de tu partida: %s', (_, team) => {
    const names = [undefined, 'Ana', undefined, 'Leo'];
    expect(read(withSave(ram({ rule: 1, clients, names }), team).raw).player).toEqual({ trainer: null, mons: team, active: [0] });
  });

  test('un entrenador solo lleva los dos puestos de enfrente', () => {
    const alone = withSave(ram({ rule: 1, clients: [clients[0], side(FOES, 12), clients[2]], names: [undefined, 'Ana'] }), TEAM);
    expect(read(alone.raw)).toMatchObject({ player: { active: [0] }, foes: [{ trainer: 'Ana', mons: FOES, active: [0, 1] }] });
  });
});

describe('lo que cambia en el combate', () => {
  test('los PS, el nivel y los PP son los del combate', () => {
    const [first, ...rest] = side(TEAM, 0);
    const { player } = read(ram({ clients: [[{ ...first, hp: 12, level: 21, pp: 30 }, ...rest], side(FOES, 12)] }).raw);
    expect(player!.mons[0]).toEqual({
      ...TEAM[0],
      hp: 12,
      level: 21,
      moves: [
        { id: 33, pp: 30 },
        { id: 57, pp: 15 },
      ],
    });
  });

  test('un Pokémon a medio descifrar sigue como en la lectura anterior', () => {
    const { raw } = ram();
    const battle = reader(raw);
    battle.read();
    raw[MONS + 0x20 - BASE] ^= 0xff;
    expect(battle.read()).toMatchObject({ player: { mons: TEAM } });
    expect(reader(raw).read()).toEqual(NOTHING);
  });
});

describe('lo que no se sabe no se enseña', () => {
  test('sin combate, o con lo que queda de uno acabado', () => {
    expect(reader(new Uint8Array(0x400000)).read()).toEqual(NOTHING);
    const { raw, u32 } = ram();
    u32(MODULE + 0xc8, 0);
    expect(reader(raw).read()).toEqual(NOTHING);
    expect(reader(null).read()).toMatchObject({ unavailable: true });
  });

  test('mientras se prepara, con un bando aún vacío', () => {
    expect(reader(ram({ clients: [side(TEAM, 0)] }).raw).read()).toEqual(NOTHING);
    const { raw, u32 } = ram();
    u32(MODULE + 0xcc + 4, 0);
    expect(reader(raw).read()).toEqual(NOTHING);
  });

  // Contra otra persona y en el Metro Batalla no se ha comprobado quién es quién.
  test.each([2, 3])('un combate de otra clase (%i)', (kind) => {
    expect(reader(ram({ kind }).raw).read()).toMatchObject({ unavailable: true, reason: expect.stringContaining('clase') });
  });

  test('un nombre que no se lee se queda sin saber, sin tirar el combate', () => {
    const { raw, u32 } = ram();
    u32(SETUP + 0x4c, 0);
    expect(read(raw).foes[0]).toMatchObject({ trainer: null, mons: FOES });
  });
});

test('cada versión dice dónde está: los dos juegos, en el mismo sitio en cada idioma', () => {
  for (const v of loadVersions()) expect(v.battlePointer, v.id).toBe(v.language === 'es' ? 0x021f6358 : 0x021f63b8);
  expect(PK5_PARTY_SIZE).toBe(220);
});
