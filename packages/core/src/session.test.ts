import { describe, expect, test } from 'vitest';
import { defineKey, isUnavailable } from './keys';
import { MemoryView } from './memory';
import type { EngineMatch, EnginePlugin, FamilyPlugin, FeaturePlugin, Plugins, RomInfo, SystemPlugin } from './plugin';
import { MEMORY, PortRegistry, type Memory } from './ports';
import { identifyRom, startSession } from './session';

const CAP = defineKey<{ value: number }>('test.cap');
const MAIN = { name: 'main', base: 0x02000000, size: 16 };

const system: SystemPlugin = {
  kind: 'system',
  id: 'sys',
  name: 'Sistema',
  extensions: ['.rom'],
  screens: [],
  memoryMap: [MAIN],
  readHeader: (rom) => (rom[0] === 0x53 ? { title: 'T', gameCode: String.fromCharCode(...rom.subarray(1, 5)) } : null),
};

function engine(id: string, level: EngineMatch['level'] | null, log: string[] = []): EnginePlugin {
  return {
    kind: 'engine', games: [],
    id,
    name: id,
    systemId: 'sys',
    familyId: 'fam',
    identify: (rom: RomInfo) => (level ? { engineId: id, gameId: 'game', level, versionId: level === 'prefix' ? null : 'v1', label: `${id} ${rom.header.gameCode}` } : null),
    activate: (ctx) => {
      log.push(`engine:${id}`);
      return ctx.capabilities.provide(CAP, { value: 1 }, 'engine');
    },
  };
}

function family(log: string[] = []): FamilyPlugin {
  return {
    kind: 'family',
    id: 'fam',
    name: 'Familia',
    appliesTo: (rom) => rom.systemId === 'sys',
    activate: () => {
      log.push('family');
      return { dispose: () => log.push('family:dispose') };
    },
  };
}

function feature(id: string, requires: FeaturePlugin['requires'], log: string[] = []): FeaturePlugin {
  return {
    kind: 'feature',
    id,
    name: id.toUpperCase(),
    requires,
    activate: () => {
      log.push(`feature:${id}`);
      return { dispose: () => log.push(`feature:${id}:dispose`) };
    },
  };
}

const rom = Uint8Array.of(0x53, ...[...'ABCD'].map((c) => c.charCodeAt(0)), 0, 0, 0);
const plugins = (over: Partial<Plugins> = {}): Plugins => ({ systems: [system], families: [family()], engines: [], features: [], ...over });

describe('identifyRom', () => {
  test('el motor con la mejor coincidencia gana: exacta > código > prefijo', async () => {
    const id = await identifyRom(rom, 'C:\\juegos\\a.ROM', plugins({ engines: [engine('p', 'prefix'), engine('e', 'exact'), engine('c', 'code')] }));
    expect(id?.match).toMatchObject({ level: 'exact', engineId: 'e' });
    expect(id?.rom).toMatchObject({ systemId: 'sys', header: { gameCode: 'ABCD' } });
    expect(id?.rom.sha1).toMatch(/^[0-9a-f]{40}$/);
  });

  test('sin motor que la reconozca, la sesión sigue identificada por su sistema', async () => {
    const id = await identifyRom(rom, 'a.rom', plugins({ engines: [engine('x', null)] }));
    expect(id).toMatchObject({ match: null, rom: { systemId: 'sys' } });
  });

  test('si ningún sistema la reconoce, null', async () => {
    expect(await identifyRom(rom, 'a.gba', plugins())).toBeNull();
    expect(await identifyRom(Uint8Array.of(0, 0, 0), 'a.rom', plugins())).toBeNull();
  });
});

describe('startSession', () => {
  const identity = (match: EngineMatch | null) => ({ rom: { sha1: 'x', header: { title: 'T', gameCode: 'ABCD' }, systemId: 'sys' }, match });

  test('activa familias, luego el motor y luego las funcionalidades disponibles', () => {
    const log: string[] = [];
    const s = startSession(
      identity({ engineId: 'e', gameId: 'game', level: 'exact', versionId: 'v1', label: 'E' }),
      plugins({ families: [family(log)], engines: [engine('e', 'exact', log)], features: [feature('f', [CAP], log)] }),
      new PortRegistry(),
    );
    expect(log).toEqual(['family', 'engine:e', 'feature:f']);
    expect(s.features).toEqual([{ id: 'f', name: 'F', available: true }]);
    expect(s.ctx.capabilities.get(CAP)).toEqual({ value: 1 });
  });

  test('una funcionalidad sin la capacidad que pide queda no disponible con el motivo', () => {
    const log: string[] = [];
    const s = startSession(identity(null), plugins({ features: [feature('f', [CAP], log), feature('g', [], log)] }), new PortRegistry());
    expect(s.features).toEqual([
      { id: 'f', name: 'F', available: false, reason: 'Ningún plugin ofrece test.cap' },
      { id: 'g', name: 'G', available: true },
    ]);
    expect(log).toEqual(['feature:g']);
  });

  test('dispose desactiva todo en orden inverso', () => {
    const log: string[] = [];
    const s = startSession(identity(null), plugins({ families: [family(log)], features: [feature('g', [], log)] }), new PortRegistry());
    s.dispose();
    expect(log.slice(-2)).toEqual(['feature:g:dispose', 'family:dispose']);
  });

  test('la memoria de la sesión viene del puerto Memory', () => {
    const ports = new PortRegistry();
    const mem: Memory = { regions: () => [MAIN], read: (name) => (name === 'main' ? new MemoryView(MAIN, new Uint8Array(16)) : null), write: () => false, writeCode: () => false, checkpoint: () => null };
    ports.set(MEMORY, mem);
    const s = startSession(identity(null), plugins(), ports);
    expect(s.ctx.memory()?.region.name).toBe('main');
    expect(startSession(identity(null), plugins(), new PortRegistry()).ctx.memory()).toBeNull();
  });

  test('ctx.memory puede pedir solo un trozo de una región', () => {
    const asked: unknown[] = [];
    const ports = new PortRegistry();
    ports.set(MEMORY, { regions: () => [], write: () => false, writeCode: () => false, checkpoint: () => null, read: (...args) => (asked.push(args), null) });
    const { ctx } = startSession(identity(null), plugins(), ports);
    ctx.memory(undefined, { address: 0x02000010, length: 4 });
    ctx.memory('otra', { address: 8, length: 2 });
    expect(asked).toEqual([
      ['main', { address: 0x02000010, length: 4 }],
      ['otra', { address: 8, length: 2 }],
    ]);
  });

  test('sin puerto Memory las capacidades siguen consultables', () => {
    const s = startSession(identity(null), plugins(), new PortRegistry());
    expect(isUnavailable(s.ctx.capabilities.get(CAP))).toBe(true);
  });
});

describe('puertos y fallos de los plugins', () => {
  const identity = { rom: { sha1: 'x', header: { title: 'T', gameCode: 'ABCD' }, systemId: 'sys' }, match: null };
  const DISCORD = defineKey<{ set(s: string): void }>('feature.discord');

  test('una funcionalidad que pide un puerto está disponible si el puerto existe', () => {
    const ports = new PortRegistry();
    ports.set(DISCORD, { set: () => {} });
    const f: FeaturePlugin = { ...feature('d', []), requiresPorts: [DISCORD] };
    expect(startSession(identity, plugins({ features: [f] }), ports).features).toEqual([{ id: 'd', name: 'D', available: true }]);
  });

  test('si el puerto no existe en esta plataforma, no está disponible y lo dice', () => {
    const f: FeaturePlugin = { ...feature('d', []), requiresPorts: [DISCORD] };
    const [status] = startSession(identity, plugins({ features: [f] }), new PortRegistry()).features;
    expect(status.available).toBe(false);
    expect(status.reason).toMatch(/feature\.discord/);
  });

  test('una funcionalidad que falla al activarse queda no disponible y no impide cargar la ROM', () => {
    const log: string[] = [];
    const broken: FeaturePlugin = { ...feature('rota', []), activate: () => { throw new Error('boom'); } };
    const s = startSession(identity, plugins({ features: [broken, feature('g', [], log)] }), new PortRegistry());
    expect(s.features[0]).toMatchObject({ id: 'rota', available: false });
    expect(s.features[0].reason).toMatch(/boom/);
    expect(s.features[1]).toMatchObject({ id: 'g', available: true });
  });

  test('un error sin mensaje también deja la funcionalidad no disponible', () => {
    const broken: FeaturePlugin = { ...feature('rota', []), activate: () => { throw new Error(); } };
    const [status] = startSession(identity, plugins({ features: [broken] }), new PortRegistry()).features;
    expect(status.available).toBe(false);
    expect(status.reason).toMatch(/Error al activarse/);
  });

  test('si falla la familia o el motor, la ROM carga igual y las funcionalidades se activan', () => {
    const log: string[] = [];
    const badFamily: FamilyPlugin = { ...family(log), activate: () => { throw new Error('familia rota'); } };
    const badEngine: EnginePlugin = { ...engine('e', 'exact', log), activate: () => { throw new Error('motor roto'); } };
    const s = startSession(
      { ...identity, match: { engineId: 'e', gameId: 'game', level: 'exact', versionId: 'v1', label: 'E' } },
      plugins({ families: [badFamily], engines: [badEngine], features: [feature('g', [], log)] }),
      new PortRegistry(),
    );
    expect(s.features).toEqual([{ id: 'g', name: 'G', available: true }]);
    expect(log).toContain('feature:g');
  });

  test('un dispose que falla no impide desactivar los demás ni avisar del final', () => {
    const log: string[] = [];
    const broken: FeaturePlugin = { ...feature('rota', []), activate: () => ({ dispose: () => { throw new Error('boom'); } }) };
    const s = startSession(identity, plugins({ families: [family(log)], features: [broken] }), new PortRegistry());
    let ended = false;
    s.ctx.events.on('session:end', () => (ended = true));
    s.dispose();
    expect(log).toContain('family:dispose');
    expect(ended).toBe(true);
  });

  test('desactivar la sesión dos veces no desactiva nada dos veces', () => {
    const log: string[] = [];
    const s = startSession(identity, plugins({ families: [family(log)] }), new PortRegistry());
    s.dispose();
    s.dispose();
    expect(log.filter((l) => l === 'family:dispose')).toHaveLength(1);
  });
});
