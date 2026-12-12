import { describe, expect, test } from 'vitest';
import type { PartyMon } from '../gen4/pk4';
import { partyMon } from '../testing';
import { parseWirePartyMon, parseWirePosition, toWirePartyMon, WIRE_PROTOCOL, type WirePartyMon, type WirePosition } from './index';

const chikorita: PartyMon = partyMon({ pid: 0xdeadbeef, species: 152, nickname: 'CHIKORITA', level: 5, hp: 20, maxHp: 20 });

describe('resumen de un Pokémon del equipo (WirePartyMon)', () => {
  test('lleva solo lo que muestra el panel y vuelve igual', () => {
    const w = toWirePartyMon({ ...chikorita, extra: 'no viaja' } as PartyMon);
    expect(w).toEqual({ pid: 0xdeadbeef, species: 152, nickname: 'CHIKORITA', level: 5, hp: 20, maxHp: 20 });
    expect(parseWirePartyMon(JSON.parse(JSON.stringify(w)))).toEqual(w);
  });

  test('no reparte por la sala los IVs, los EVs, las estadísticas ni la naturaleza (ADR 0015)', () => {
    const trained = { ...chikorita, ivs: { ...chikorita.ivs, atk: 31 }, evs: { ...chikorita.evs, spe: 252 } };
    const w = toWirePartyMon(trained) as unknown as Record<string, unknown>;
    for (const key of ['ivs', 'evs', 'stats', 'nature', 'egg', 'form']) expect(w).not.toHaveProperty(key);
  });

  test('acepta los extremos válidos', () => {
    const ok: WirePartyMon[] = [
      { pid: 0, species: 1, nickname: 'A', level: 1, hp: 0, maxHp: 1 },
      { pid: 0xffffffff, species: 493, nickname: 'Ñ'.repeat(12), level: 100, hp: 999, maxHp: 999 },
    ];
    for (const w of ok) expect(parseWirePartyMon(w)).toEqual(w);
  });

  test.each([
    ['no es un objeto', 'basura'],
    ['pid negativo', { ...chikorita, pid: -1 }],
    ['pid de más de 32 bits', { ...chikorita, pid: 2 ** 32 }],
    ['especie 0', { ...chikorita, species: 0 }],
    ['especie que no existe en Gen 4', { ...chikorita, species: 494 }],
    ['nivel 0', { ...chikorita, level: 0 }],
    ['nivel 101', { ...chikorita, level: 101 }],
    ['nivel con decimales', { ...chikorita, level: 5.5 }],
    ['PS por encima del máximo', { ...chikorita, hp: 21 }],
    ['PS máximos 0', { ...chikorita, hp: 0, maxHp: 0 }],
    ['PS máximos desmesurados', { ...chikorita, hp: 1000, maxHp: 1000 }],
    ['mote vacío', { ...chikorita, nickname: '' }],
    ['mote demasiado largo', { ...chikorita, nickname: 'x'.repeat(13) }],
    ['mote con caracteres ocultos', { ...chikorita, nickname: 'CHIKO‮RITA' }],
    ['mote que no es texto', { ...chikorita, nickname: 7 }],
  ])('rechaza %s', (_why, x) => {
    expect(parseWirePartyMon(x)).toBeNull();
  });
});

describe('posición en la red (WirePosition)', () => {
  const at: WirePosition = { protocol: WIRE_PROTOCOL, world: 'johto', mapId: 61, x: 4, y: 8 };

  test('una posición válida vuelve igual, solo con los campos conocidos', () => {
    expect(parseWirePosition({ ...at, extra: 1 })).toEqual(at);
    expect(parseWirePosition({ ...at, mapId: 65535, x: 65535, y: 0 })).toEqual({ ...at, mapId: 65535, x: 65535, y: 0 });
  });

  test.each([
    ['otro protocolo', { ...at, protocol: 2 }],
    ['sin mundo', { ...at, world: '' }],
    ['mundo con caracteres ocultos', { ...at, world: 'jo‮hto' }],
    ['mapa negativo', { ...at, mapId: -1 }],
    ['coordenada desmesurada', { ...at, x: 65536 }],
    ['coordenada con decimales', { ...at, y: 1.5 }],
    ['no es un objeto', null],
  ])('rechaza %s', (_why, x) => {
    expect(parseWirePosition(x)).toBeNull();
  });
});
