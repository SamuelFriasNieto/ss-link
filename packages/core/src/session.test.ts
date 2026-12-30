import { describe, expect, test } from 'vitest';
import { defineKey, isUnavailable } from './keys';
import { MemoryView } from './memory';
import type { EngineMatch, EnginePlugin, FamilyPlugin, FeaturePlugin, Plugins, RomInfo, SystemPlugin } from './plugin';
import { MEMORY, PortRegistry, type Memory, type RomFile } from './ports';
import { romBytes } from './rom-bytes';
import { identifyRom, startSession, systemFor } from './session';

const CAP = defineKey<{ value: number }>('test.cap');
const MAIN = { name: 'main', base: 0x02000000, size: 16 };

const system: SystemPlugin = {
  kind: 'system',
  id: 'sys',
  name: 'Sistema',
  extensions: ['.rom'],
  screens: [],
  memoryMap: [MAIN],
  readHeader: async (rom) => {
    const head = await rom.read(0, 5);
    return head[0] === 0x53 ? { title: 'T', gameCode: String.fromCharCode(...head.subarray(1, 5)) } : null;
  },
};

function engine(id: string, level: EngineMatch['level'] | null, log: string[] = []): EnginePlugin {
  return {
    kind: 'engine',
    games: [],
    id,
    name: id,
    systemId: 'sys',
    familyId: 'fam',
    identify: (rom: RomInfo) =>
      level ? { engineId: id, gameId: 'game', level, versionId: level === 'prefix' ? null : 'v1', label: `${id} ${rom.header.gameCode}` } : null,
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

describe('systemFor', () => {
  test('la consola de un archivo, por su extensión', () => {
    const other = { ...system, id: 'otro', extensions: ['.uno', '.dos'] };
    const all = plugins({ systems: [system, other] });
    expect(systemFor('C:\\roms\\Juego.DOS', all)).toBe(other);
    expect(systemFor('/roms/juego.rom', all)).toBe(system);
    expect(systemFor('/roms/juego.zip', all)).toBeNull();
    expect(systemFor('/roms.rom/juego', all)).toBeNull();
  });
});

describe('identifyRom', () => {
  test('si la ROM es de la consola pero no sirve, se sabe por qué', async () => {
    const strict = { ...system, readHeader: () => Promise.reject(new Error('Esta ROM está cifrada')) };
    await expect(identifyRom(romBytes(rom), 'a.rom', plugins({ systems: [strict] }))).rejects.toThrow('Esta ROM está cifrada');
  });

  test('la consola escribe el motivo en el idioma pedido; si no, en español', async () => {
    const strict: SystemPlugin = { ...system, readHeader: (_rom, locale) => Promise.reject(new Error(locale)) };
    const all = plugins({ systems: [strict] });
    await expect(identifyRom(romBytes(rom), 'a.rom', all, 'en')).rejects.toThrow('en');
    await expect(identifyRom(romBytes(rom), 'a.rom', all)).rejects.toThrow('es');
  });

  test('el motor con la mejor coincidencia gana: exacta > código > prefijo', async () => {
    const id = await identifyRom(romBytes(rom), 'C:\\juegos\\a.ROM', plugins({ engines: [engine('p', 'prefix'), engine('e', 'exact'), engine('c', 'code')] }));
    expect(id?.match).toMatchObject({ level: 'exact', engineId: 'e' });
    expect(id?.rom).toMatchObject({ systemId: 'sys', header: { gameCode: 'ABCD' } });
    expect(id?.rom.sha1).toMatch(/^[0-9a-f]{40}$/);
  });

  describe('lo que no se reconoce por la huella, el motor puede confirmarlo mirando la ROM', () => {
    /** Solo da por suya la ROM que lleva `third` en el tercer byte. */
    const strict = (id: string, level: EngineMatch['level'], third: number) => {
      const asked: string[] = [];
      const confirm: EnginePlugin['confirm'] = async (match, file) => (asked.push(match.engineId), (await file.read(2, 1))[0] === third);
      return { plugin: { ...engine(id, level), confirm }, asked };
    };
    const matchOf = async (...engines: EnginePlugin[]) => (await identifyRom(romBytes(rom), 'a.rom', plugins({ engines })))?.match ?? null;

    test('si no es su programa, ese motor no cuenta', async () => {
      expect(await matchOf(strict('c', 'code', 0).plugin)).toBeNull();
      expect(await matchOf(strict('c', 'code', 0).plugin, engine('p', 'prefix'))).toMatchObject({ engineId: 'p' });
    });

    test('si lo es, sí', async () => {
      expect(await matchOf(strict('c', 'code', rom[2]).plugin, engine('p', 'prefix'))).toMatchObject({ engineId: 'c', level: 'code' });
    });

    test('con la huella exacta no se le pregunta', async () => {
      const { plugin, asked } = strict('e', 'exact', 0);
      expect(await matchOf(plugin)).toMatchObject({ engineId: 'e' });
      expect(asked).toEqual([]);
    });
  });

  test('sin motor que la reconozca, la sesión sigue identificada por su sistema', async () => {
    const id = await identifyRom(romBytes(rom), 'a.rom', plugins({ engines: [engine('x', null)] }));
    expect(id).toMatchObject({ match: null, rom: { systemId: 'sys' } });
  });

  test('si ningún sistema la reconoce, null', async () => {
    expect(await identifyRom(romBytes(rom), 'a.gba', plugins())).toBeNull();
    expect(await identifyRom(romBytes(Uint8Array.of(0, 0, 0)), 'a.rom', plugins())).toBeNull();
  });

  /** Un archivo de 3 GB que no cabe en memoria: falla si alguien lo pide de una vez. */
  const huge = (first: number) => {
    const asked = { hashes: 0 };
    const file: RomFile = {
      read: async (offset, length) => {
        if (length > 1 << 20) throw new Error('no cabe en memoria');
        return offset === 0 ? Uint8Array.of(first, ...rom.subarray(1, length)) : new Uint8Array(length);
      },
      sha1: async () => (asked.hashes++, 'f'.repeat(40)),
    };
    return { file, asked };
  };

  test('un archivo enorme se identifica sin leerlo entero: la huella la da el archivo', async () => {
    const id = await identifyRom(huge(0x53).file, 'a.rom', plugins({ engines: [engine('e', 'exact')] }));
    expect(id).toMatchObject({ rom: { sha1: 'f'.repeat(40), header: { gameCode: 'ABCD' } }, match: { level: 'exact' } });
  });

  test('sin una cabecera que valga, no se calcula la huella, que puede tardar', async () => {
    const { file, asked } = huge(0);
    expect(await identifyRom(file, 'a.rom', plugins())).toBeNull();
    expect(asked.hashes).toBe(0);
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
      { id: 'f', name: 'F', available: false, reason: 'No se puede en este juego' },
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
    const mem: Memory = {
      regions: () => [MAIN],
      read: (name) => (name === 'main' ? new MemoryView(MAIN, new Uint8Array(16)) : null),
      write: () => false,
      writeCode: () => false,
      checkpoint: () => null,
    };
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

  // ADR 0075: los plugins escriben sus textos en el idioma de la sesión.
  test('la sesión lleva el idioma del jugador, y los motivos del núcleo van en él', () => {
    const broken: FeaturePlugin = {
      ...feature('rota', []),
      activate: () => {
        throw new Error('boom');
      },
    };
    const all = plugins({ features: [{ ...feature('d', []), requiresPorts: [DISCORD] }, feature('f', [CAP]), broken] });
    const s = startSession(identity, all, new PortRegistry(), 'en');
    expect(s.ctx.locale).toBe('en');
    expect(s.features.map((f) => f.reason)).toEqual([
      'Needs feature.discord, which is not available on this platform',
      'Not possible in this game',
      'Failed to start: boom',
    ]);
    expect(startSession(identity, plugins(), new PortRegistry()).ctx.locale).toBe('es');
  });

  test('una funcionalidad que falla al activarse queda no disponible y no impide cargar la ROM', () => {
    const log: string[] = [];
    const broken: FeaturePlugin = {
      ...feature('rota', []),
      activate: () => {
        throw new Error('boom');
      },
    };
    const s = startSession(identity, plugins({ features: [broken, feature('g', [], log)] }), new PortRegistry());
    expect(s.features[0]).toMatchObject({ id: 'rota', available: false });
    expect(s.features[0].reason).toMatch(/boom/);
    expect(s.features[1]).toMatchObject({ id: 'g', available: true });
  });

  test('un error sin mensaje también deja la funcionalidad no disponible', () => {
    const broken: FeaturePlugin = {
      ...feature('rota', []),
      activate: () => {
        throw new Error();
      },
    };
    const [status] = startSession(identity, plugins({ features: [broken] }), new PortRegistry()).features;
    expect(status.available).toBe(false);
    expect(status.reason).toMatch(/Error al activarse/);
  });

  test('si falla la familia o el motor, la ROM carga igual y las funcionalidades se activan', () => {
    const log: string[] = [];
    const badFamily: FamilyPlugin = {
      ...family(log),
      activate: () => {
        throw new Error('familia rota');
      },
    };
    const badEngine: EnginePlugin = {
      ...engine('e', 'exact', log),
      activate: () => {
        throw new Error('motor roto');
      },
    };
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
    const broken: FeaturePlugin = {
      ...feature('rota', []),
      activate: () => ({
        dispose: () => {
          throw new Error('boom');
        },
      }),
    };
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
