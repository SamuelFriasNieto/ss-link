import { CapabilityRegistry, EventBus, isUnavailable, MemoryView, PortRegistry, type CoreEvents, type EngineMatch, type RomInfo, type SessionContext } from '@ss-link/core';
import { encodePartyPk4, PARTY, POSITION } from '@ss-link/family-pokemon';
import { describe, expect, test } from 'vitest';
import { hgssEngine } from './index';
import { identifyHgss } from './identify';
import { loadVersions, parseVersions } from './versions';

const SS_ES_SHA1 = 'beaae88bb1dc7d09de5f393a67ef0559bde508c8';
const MAIN = { name: 'main', base: 0x02000000, size: 0x400000 };
const rom = (sha1: string, gameCode: string): RomInfo => ({ sha1, header: { title: 'POKEMON SS', gameCode }, systemId: 'nds' });

describe('versiones', () => {
  test('SoulSilver España está en los datos, con las direcciones como números', () => {
    expect(loadVersions()).toContainEqual({
      id: 'soul-silver-es',
      label: 'Pokémon Edición Plata SoulSilver (España)',
      sha1: SS_ES_SHA1,
      gameCode: 'IPGS',
      language: 'es',
      saveBlockPointer: 0x021118c0,
      saveBlock: { party: 0xa0, location: 0x1244 },
    });
  });
});

describe('parseVersions', () => {
  const ok = { id: 'v', label: 'V', sha1: 'ABC', gameCode: 'IPGS', language: 'es', saveBlockPointer: '0x021118C0', saveBlock: { party: '0xA0', location: '0x1244' } };

  test('acepta hexadecimal y decimal, y normaliza la huella', () => {
    expect(parseVersions([ok])[0]).toMatchObject({ sha1: 'abc', saveBlockPointer: 0x021118c0, saveBlock: { party: 0xa0, location: 0x1244 } });
    expect(parseVersions([{ ...ok, saveBlock: { party: '160', location: '4676' } }])[0].saveBlock).toEqual({ party: 160, location: 4676 });
  });

  test.each(['', ' ', 'abc', '-1', '1.5', '1e3'])('rechaza direcciones mal escritas o vacías: %j', (bad) => {
    expect(() => parseVersions([{ ...ok, saveBlock: { party: bad, location: '0x1244' } }])).toThrow(/v\.saveBlock\.party/);
  });

  test('rechaza un puntero al bloque de partida que sea 0 (sin rellenar)', () => {
    expect(() => parseVersions([{ ...ok, saveBlockPointer: '0x0' }])).toThrow(/saveBlockPointer/);
  });
});

describe('identifyHgss', () => {
  const v = loadVersions();

  test('exacta por la huella', () => {
    expect(identifyHgss(rom(SS_ES_SHA1, 'IPGS'), v)).toMatchObject({ engineId: 'pokemon-hgss', level: 'exact', versionId: 'soul-silver-es' });
  });

  test('por código completo con otra huella: misma versión, no verificada', () => {
    const m = identifyHgss(rom('otra', 'IPGS'), v);
    expect(m).toMatchObject({ level: 'code', versionId: 'soul-silver-es' });
    expect(m?.label).toMatch(/no verificada/);
  });

  test('por prefijo: SoulSilver o HeartGold de otra región, sin datos', () => {
    expect(identifyHgss(rom('otra', 'IPGE'), v)).toMatchObject({ level: 'prefix', versionId: null });
    expect(identifyHgss(rom('otra', 'IPKJ'), v)).toMatchObject({ level: 'prefix', versionId: null });
  });

  test('otro juego: no es de este motor', () => {
    expect(identifyHgss(rom('otra', 'CPUS'), v)).toBeNull();
  });
});

/** RAM falsa con el bloque de partida en 0x0227C2D8 (como en una sesión real) y el puntero en 0x021118C0. */
function realLikeRam(opts: { mapId?: number; x?: number; y?: number; party?: boolean; pointer?: boolean; pointerValue?: number } = {}): MemoryView {
  const buf = new Uint8Array(MAIN.size);
  const dv = new DataView(buf.buffer);
  const block = 0x0227c2d8;
  const at = (addr: number) => addr - MAIN.base;
  if (opts.pointer !== false) dv.setUint32(at(0x021118c0), opts.pointerValue ?? block, true);
  const loc = at(block + 0x1244);
  dv.setInt32(loc, opts.mapId ?? 60, true);
  dv.setInt32(loc + 4, -1, true);
  dv.setInt32(loc + 8, opts.x ?? 695, true);
  dv.setInt32(loc + 12, opts.y ?? 399, true);
  if (opts.party !== false) {
    const party = at(block + 0xa0);
    dv.setUint32(party, 6, true);
    dv.setUint32(party + 4, 1, true);
    buf.set(encodePartyPk4({ pid: 1, species: 152, nickname: 'CHIKORITA', level: 5, hp: 20, maxHp: 20 }), party + 8);
  }
  return new MemoryView(MAIN, buf);
}

function activate(match: EngineMatch, view: MemoryView | null, gameCode = 'IPGS') {
  const ctx: SessionContext = {
    rom: rom(SS_ES_SHA1, gameCode),
    match,
    capabilities: new CapabilityRegistry(),
    ports: new PortRegistry(),
    events: new EventBus<CoreEvents>(),
    memory: () => view,
  };
  hgssEngine.activate(ctx, match);
  return ctx.capabilities;
}

const exact: EngineMatch = { engineId: 'pokemon-hgss', level: 'exact', versionId: 'soul-silver-es', label: 'SS ES' };
const code: EngineMatch = { ...exact, level: 'code' };
const prefix: EngineMatch = { engineId: 'pokemon-hgss', level: 'prefix', versionId: null, label: 'SoulSilver (IPGE)' };

describe('capacidades del motor', () => {
  test('con la versión exacta lee posición y equipo por el puntero al bloque de partida', () => {
    const caps = activate(exact, realLikeRam());
    const pos = caps.get(POSITION);
    const party = caps.get(PARTY);
    expect(!isUnavailable(pos) && pos.read()).toEqual({ world: 'johto', mapId: 60, x: 695, y: 399 });
    expect(!isUnavailable(party) && party.read()).toMatchObject({ source: 'engine', mons: [{ species: 152, level: 5 }] });
  });

  test('sin bloque de partida (pantalla de título) no hay datos, con motivo', () => {
    const caps = activate(exact, realLikeRam({ pointer: false }));
    const pos = caps.get(POSITION);
    expect(!isUnavailable(pos) && pos.read()).toMatchObject({ unavailable: true });
  });

  test('antes de tener Pokémon, el equipo no está disponible con motivo', () => {
    const party = activate(exact, realLikeRam({ party: false })).get(PARTY);
    expect(!isUnavailable(party) && party.read()).toMatchObject({ unavailable: true });
  });

  test.each([
    ['puntero fuera de la RAM', { pointerValue: 0x41414141 }],
    ['mapa 1000', { mapId: 1000 }],
    ['x negativa', { x: -1 }],
    ['y mayor que 65535', { y: 0x10000 }],
  ])('posición no plausible (%s): no se da', (_name, opts) => {
    const pos = activate(code, realLikeRam(opts)).get(POSITION);
    expect(!isUnavailable(pos) && isUnavailable(pos.read())).toBe(true);
  });

  test('el mapa 999 sí es plausible', () => {
    const pos = activate(code, realLikeRam({ mapId: 999 })).get(POSITION);
    expect(!isUnavailable(pos) && pos.read()).toEqual({ world: 'johto', mapId: 999, x: 695, y: 399 });
  });

  test('sin memoria del juego, no hay datos (sin lanzar)', () => {
    const caps = activate(exact, null);
    const pos = caps.get(POSITION);
    const party = caps.get(PARTY);
    expect(!isUnavailable(pos) && isUnavailable(pos.read())).toBe(true);
    expect(!isUnavailable(party) && isUnavailable(party.read())).toBe(true);
  });

  test('un equipo con basura no se da como equipo', () => {
    const view = realLikeRam();
    view.raw.fill(0x5a, 0x0227c2d8 + 0xa0 + 8 - 0x02000000, 0x0227c2d8 + 0xa0 + 8 + 236 - 0x02000000);
    const party = activate(code, view).get(PARTY);
    expect(!isUnavailable(party) && isUnavailable(party.read())).toBe(true);
  });

  test('una versión no verificada con basura en memoria no da datos falsos', () => {
    const pos = activate(code, realLikeRam({ mapId: 0x41414141, x: 0x7fffffff })).get(POSITION);
    expect(!isUnavailable(pos) && isUnavailable(pos.read())).toBe(true);
  });

  test('sin datos de la versión: la posición no está, con el motivo; el equipo queda para la familia', () => {
    const caps = activate(prefix, realLikeRam(), 'IPGE');
    expect(caps.get(POSITION)).toEqual({ unavailable: true, reason: 'No hay datos para esta versión (IPGE)' });
    expect(isUnavailable(caps.get(PARTY))).toBe(true);
  });
});
