import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { debt } from '../architecture/notes.json';
import { ALL, choose, WIDE } from './choose';
import { exists, fromScratch, systemOf } from './tests';

const gen4 = 'packages/engines/pokemon-gen4/src/';
const gen5 = 'packages/engines/pokemon-gen5/src/';
const tests = (...files: string[]) => choose(files).tests;

describe('las pruebas que tocan', () => {
  test('el reparto de experiencia, con sus casos, y uno en otro juego del mismo motor', () => {
    expect(tests(gen4 + 'exp-share/cap.ts')).toEqual(expect.arrayContaining(['IPGS:reparto', 'IPGS:tope', 'CPUS:tope']));
    expect(tests(gen4 + 'exp-share/cap.ts')).not.toContain('IPGS:sala-liga');
  });

  test('un motor no prueba los juegos del otro', () => {
    expect(tests(gen5 + 'exp/exp.ts').every((t) => t.startsWith('IRBS:'))).toBe(true);
    expect(tests(gen4 + 'story/story.ts').some((t) => t.startsWith('IRBS:'))).toBe(false);
  });

  test('lo de un solo juego, en ese juego', () => {
    for (const [dir, code] of [
      ['hgss', 'IPGS'],
      ['pt', 'CPUS'],
      ['dp', 'ADAS'],
    ])
      expect(new Set(tests(`${gen4}games/${dir}/game.json`).map((t) => t.split(':')[0]))).toEqual(new Set([code]));
    expect(tests('packages/engines/pokemon-gen4/versions/platinum-en.json').every((t) => t.startsWith('CPUS:'))).toBe(true);
  });

  test('lo que usan los dos motores, en los dos', () => {
    const codes = new Set(tests('packages/systems/nds/src/code-hooks.ts').map((t) => t.split(':')[0]));
    expect([...codes]).toEqual(expect.arrayContaining(['IPGS', 'IRBS']));
  });

  test('el combate de Kalos se comprueba en ambas ROMs con el núcleo de 3DS', () => {
    for (const id of ['EKJA:battle-xy', 'EK2A:battle-xy']) {
      expect(tests('packages/engines/pokemon-gen6/src/battle.ts')).toContain(id);
      expect(tests('tools/battle/xy.ts')).toContain(id);
      expect(systemOf(id)).toBe('3ds');
    }
  });

  test('los amigos en el mapa de Kalos se comprueban en X y en Y', () => {
    for (const id of ['EKJA:overworld-xy', 'EK2A:overworld-xy']) {
      for (const file of [
        'packages/engines/pokemon-gen6/src/overworld/field.ts',
        'packages/engines/pokemon-gen6/src/game.ts',
        'packages/engines/pokemon-gen6/versions/x-eu.json',
        'packages/systems/3ds/src/heap.ts',
        'packages/engines/pokemon-gen6/src/rom-files.ts',
        'packages/systems/3ds/src/game-call.ts',
        'packages/systems/3ds/src/code-hooks.ts',
        'tools/overworld/xy.ts',
      ])
        expect(tests(file), file).toContain(id);
      expect(systemOf(id)).toBe('3ds');
    }
    expect(tests('packages/features/friends-on-map/src/logic/index.ts')).toContain('EK2A:overworld-xy');
    expect(tests('tools/overworld/cli.ts')).toEqual(['IPGS:overworld', 'EK2A:overworld-xy']);
  });

  test('la ropa de los amigos de Kalos se comprueba en X y en Y, en dos partes que corren a la vez', () => {
    const both = ['EK2A:ropa-xy', 'EK2A:ropa-mas-xy', 'EKJA:ropa-xy', 'EKJA:ropa-mas-xy'];
    expect(tests('tools/overworld/outfits.ts')).toEqual(both);
    for (const file of ['engines/pokemon-gen6/src/overworld/wardrobe.ts', 'engines/pokemon-gen6/src/game.ts', 'systems/3ds/src/heap.ts'])
      expect(tests(`packages/${file}`), file).toEqual(expect.arrayContaining(both));
    for (const id of both) {
      expect(systemOf(id)).toBe('3ds');
      expect(exists(id)).toBe(true);
    }
  });

  test('la experiencia de Kalos se comprueba en X y en Y, en dos partes que corren a la vez', () => {
    const both = ['EK2A:reparto-xy', 'EK2A:tope-xy', 'EKJA:reparto-xy', 'EKJA:tope-xy'];
    for (const file of ['packages/engines/pokemon-gen6/src/exp/code.ts', 'tools/n3ds/exp.ts']) expect(tests(file), file).toEqual(both);
    for (const file of ['packages/systems/3ds/src/code-hooks.ts', 'packages/engines/pokemon-gen6/src/game.ts'])
      expect(tests(file), file).toEqual(expect.arrayContaining(['EK2A:tope-xy', 'EKJA:tope-xy']));
    expect(tests('packages/families/pokemon/src/exp.ts')).toContain('EK2A:reparto-xy');
    for (const id of both) {
      expect(systemOf(id)).toBe('3ds');
      expect(exists(id)).toBe(true);
    }
  });

  test('los combates en pareja de Kalos se comprueban en X y en Y, en partes que corren a la vez', () => {
    const both = ['EK2A', 'EKJA'].flatMap((code) =>
      [
        'pareja-xy',
        'pareja-mas-xy',
        'pareja-unidos-xy',
        'pareja-historia-xy',
        'salvaje-xy',
        'salvaje-mas-xy',
        'sala-salvaje-xy',
        'dificultad-xy',
        'liga-xy',
        'sala-liga-xy',
        'reto-xy',
        'reto-mas-xy',
        'sala-reto-xy',
      ].map((name) => `${code}:${name}`),
    );
    for (const file of [
      'packages/engines/pokemon-gen6/src/duo-battle/duel.ts',
      'tools/duo-battle/xy.ts',
      'tools/duo-battle/xy-game.ts',
      'tools/duo-battle/xy-room.ts',
      'tools/duo-battle/xy-versus.ts',
    ])
      // Los jugadores y la sala, también con Esmeralda.
      expect(
        tests(file).filter((id) => !id.endsWith('-gba')),
        file,
      ).toEqual(both);
    expect(tests('packages/systems/3ds/src/own-memory.ts')).toEqual(expect.arrayContaining(['EK2A:pareja-xy', 'EKJA:pareja-xy']));
    for (const id of both) {
      expect(systemOf(id)).toBe('3ds');
      expect(exists(id)).toBe(true);
    }
  });

  test('las ayudas de Kalos se comprueban en X y en Y', () => {
    for (const id of ['EKJA:aids-xy', 'EK2A:aids-xy']) {
      for (const file of ['party-care', 'repel', 'instant-text', 'map-file', 'game', 'readers', 'overworld/field'])
        expect(tests(`packages/engines/pokemon-gen6/src/${file}.ts`), file).toContain(id);
      expect(tests('packages/systems/3ds/src/arm-finder.ts')).toContain(id);
      expect(tests('tools/n3ds/aids.ts')).toContain(id);
      expect(systemOf(id)).toBe('3ds');
    }
    for (const file of ['map-file', 'wild/table', 'wild/special'])
      expect(tests(`packages/engines/pokemon-gen6/src/${file}.ts`), file).toEqual(['EK2A:n3ds', 'EK2A:aids-xy', 'EKJA:n3ds', 'EKJA:aids-xy']);
    for (const file of ['party-care', 'repel'])
      expect(tests(`packages/families/pokemon/src/${file}.ts`), file).toEqual(expect.arrayContaining(['CPUS:ganar', 'EK2A:aids-xy', 'EKJA:aids-xy']));
  });

  test('la partida de Kalos se comprueba en X y en Y', () => {
    for (const id of ['EKJA:story-xy', 'EK2A:story-xy']) {
      for (const file of ['story/story', 'story/trainers', 'save-file', 'game', 'readers'])
        expect(tests(`packages/engines/pokemon-gen6/src/${file}.ts`), file).toContain(id);
      expect(tests('packages/families/pokemon/src/story/story.ts')).toContain(id);
      expect(tests('tools/story/xy.ts')).toContain(id);
      expect(tests('tools/story/cli.ts')).toEqual(expect.arrayContaining([id, 'IPGS:story']));
      expect(systemOf(id)).toBe('3ds');
    }
    expect(tests('packages/engines/pokemon-gen6/src/story/story.ts')).toEqual(['EK2A:story-xy', 'EKJA:story-xy']);
    expect(tests('tools/story/saves.ts')).toEqual(['IPGS:saves']);
  });

  test('la 3DS, en X y en Y, sin las pruebas de DS', () => {
    for (const file of ['packages/systems/3ds/src/index.ts', 'packages/engines/pokemon-gen6/src/text.ts', 'packages/families/pokemon/src/gen6/party.ts']) {
      expect(tests(file), file).toEqual(['EK2A:n3ds', 'EKJA:n3ds']);
    }
    expect(tests('packages/adapters/libretro-desktop/src/azahar-save.ts')).toContain('EK2A:n3ds');
  });

  test('el sonido de la GBA, solo con lo que lo cambia', () => {
    const both = ['BPES:sonido-gba', 'BPEE:sonido-gba'];
    for (const file of [
      'packages/systems/gba/src/sound-pacing.ts',
      'tools/sound/cli.ts',
      'tools/core/mgba/patches/01-psg-slowdown.patch',
      'apps/desktop/src/engine/sound-speed.ts',
    ])
      expect(tests(file), file).toEqual(expect.arrayContaining(both));
    expect(tests('packages/systems/gba/src/index.ts')).not.toContain(both[0]);
    for (const id of both) expect([systemOf(id), fromScratch(id), exists(id)]).toEqual(['gba', true, true]);
    expect(tests('tools/core/mgba/source.env')).toEqual(expect.arrayContaining(['BPES:gba', 'BPEE:estados-gba']));
  });

  test('el sonido de la 3DS, que lo frena el núcleo, en X y en Y', () => {
    const both = ['EK2A:sonido-xy', 'EKJA:sonido-xy'];
    for (const file of [
      'tools/core/azahar/patches/08-sound-slowdown.patch',
      'tools/core/pinned-core.mjs',
      'tools/sound/cli.ts',
      'packages/adapters/libretro-desktop/src/core-profiles.ts',
      'apps/desktop/src/engine/sound-speed.ts',
    ])
      expect(tests(file), file).toEqual(expect.arrayContaining(both));
    expect(tests('packages/systems/gba/src/sound-pacing.ts')).not.toContain(both[0]);
    for (const id of both) expect([systemOf(id), fromScratch(id), exists(id)]).toEqual(['3ds', false, true]);
  });

  test('la GBA, en las dos versiones de Esmeralda y sin partida: empieza de cero', () => {
    const both = ['BPES', 'BPEE'].flatMap((code) => ['gba', 'partida-gba', 'estados-gba', 'hora-gba'].map((name) => `${code}:${name}`));
    for (const file of ['packages/systems/gba/src/index.ts', 'packages/adapters/libretro-desktop/src/mgba-memory.ts', 'tools/headless/plan-esmeralda.json'])
      expect(tests(file), file).toEqual(both);
    for (const file of ['tools/gba-save/cli.ts', 'apps/desktop/src/engine/host.ts'])
      expect(tests(file), file).toEqual(expect.arrayContaining(['BPES:partida-gba', 'BPES:estados-gba', 'BPEE:partida-gba', 'BPEE:estados-gba']));
    for (const file of ['packages/adapters/libretro-desktop/src/libretro.ts', 'tools/core/pinned-core.mjs'])
      expect(tests(file), file).toEqual(expect.arrayContaining([...both, ...WIDE]));
    for (const id of both) {
      expect(systemOf(id)).toBe('gba');
      expect(fromScratch(id)).toBe(true);
    }
    expect(fromScratch('IPGS:ganar')).toBe(false);
  });

  test('el motor de Esmeralda, jugando desde cero en las dos versiones', () => {
    const reads = ['BPES:equipo-gba', 'BPEE:equipo-gba'];
    const story = ['BPES:historia-gba', 'BPEE:historia-gba'];
    const both = [...reads, ...story];
    for (const file of [
      'packages/engines/pokemon-gen3/src/readers.ts',
      'packages/engines/pokemon-gen3/versions/emerald-es.json',
      'packages/families/pokemon/src/gen3/pk3.ts',
      'tools/emerald/player.ts',
    ])
      expect(tests(file), file).toEqual(both);
    expect(tests('tools/overworld/gba.ts')).toEqual(reads);
    // La historia y la revancha comparten herramienta con los demás juegos, y las reglas de la historia, código.
    for (const file of ['tools/story/cli.ts', 'tools/story/scenes.ts', 'tools/rematch/cli.ts', 'packages/families/pokemon/src/story/story.ts'])
      expect(tests(file), file).toEqual(expect.arrayContaining(story));
    for (const id of both) expect([systemOf(id), fromScratch(id)]).toEqual(['gba', true]);
  });

  test('los combates en pareja de Esmeralda, su experiencia y la Liga, en las dos versiones y desde cero', () => {
    const both = (...names: string[]) => ['BPES', 'BPEE'].flatMap((code) => names.map((name) => `${code}:${name}`));
    const gen3 = 'packages/engines/pokemon-gen3/src/';
    const wild = ['salvaje-gba', 'salvaje-mas-gba', 'sala-salvaje-gba'];
    const versus = ['reto-gba', 'reto-mas-gba', 'sala-reto-gba'];
    const all = both('pareja-gba', 'pareja-mas-gba', 'acompanante-gba', 'dificultad-gba', 'liga-gba', 'sala-liga-gba', ...wild, ...versus);
    for (const file of [gen3 + 'duo-battle/duel.ts', gen3 + 'duo-battle/program.ts', 'tools/duo-battle/gba.ts', 'tools/duo-battle/gba-game.ts'])
      expect(tests(file), file).toEqual(all);
    expect(tests(gen3 + 'duo-battle/league.ts')).toEqual(both('liga-gba', 'sala-liga-gba'));
    expect(tests(gen3 + 'duo-battle/difficulty.ts')).toEqual(both('dificultad-gba'));
    for (const file of ['wild', 'catch']) expect(tests(gen3 + `duo-battle/${file}.ts`), file).toEqual(both(...wild));
    expect(tests(gen3 + 'duo-battle/versus.ts')).toEqual(both(...versus));
    expect(tests('tools/duo-battle/xy-versus.ts')).toEqual(expect.arrayContaining([...both('sala-reto-gba'), 'EK2A:sala-reto-xy']));
    expect(tests(gen3 + 'exp/code.ts')).toEqual(both('equipo-gba', 'pareja-gba'));
    expect(tests('packages/families/pokemon/src/exp.ts')).toEqual(expect.arrayContaining(both('equipo-gba')));
    // Los casos de la sala son un código para Esmeralda y para X e Y.
    for (const file of ['tools/duo-battle/xy-room.ts', 'tools/duo-battle/xy-player.ts'])
      expect(tests(file), file).toEqual(expect.arrayContaining(['BPES:sala-liga-gba', 'BPES:sala-salvaje-gba', 'BPES:sala-reto-gba', 'EK2A:sala-liga-xy']));
    for (const name of ['sala-liga-gba', 'sala-salvaje-gba', 'sala-reto-gba'])
      expect(tests('packages/features/friend-panel/src/logic/duo/duo.ts')).toContain(`BPES:${name}`);
    for (const id of all) expect([systemOf(id), fromScratch(id), exists(id)]).toEqual(['gba', true, true]);
  });

  test('la revancha, en un juego de cada programa, y sus líderes sin pasar por lo demás de su juego', () => {
    const got = ['IPGS', 'CPUS', 'ADAS'].flatMap((code) => [`${code}:revancha`, `${code}:revancha-mas`]);
    expect(tests(gen4 + 'rematch/script.ts')).toEqual(got);
    expect(tests(gen4 + 'games/pt/rematch.ts')).toEqual(got);
    expect(tests(gen4 + 'testing/rematch-test.ts')).toEqual(got);
    for (const file of ['rematch/script.ts', 'games/bw/rematch.ts', 'testing/rematch-test.ts'])
      expect(tests(gen5 + file)).toEqual(['IRBS:revancha', 'IRBS:revancha-mas']);
    const xy = ['EK2A', 'EKJA'].flatMap((code) => [`${code}:revancha-xy`, `${code}:revancha-mas-xy`]);
    for (const file of ['packages/engines/pokemon-gen6/src/rematch/program.ts', 'tools/rematch/xy.ts']) expect(tests(file), file).toEqual(xy);
    expect(tests('tools/rematch/cli.ts')).toEqual(expect.arrayContaining(['IPGS:revancha', 'IRBS:revancha', 'EK2A:revancha-xy', 'EKJA:revancha-xy']));
  });

  test('los intercambios, en todos los juegos de su generación, y lo común, en todas', () => {
    const got4 = ['IPGS:intercambio', 'IPGS:intercambio-mas', 'CPUS:intercambio', 'ADAS:intercambio'];
    const got5 = ['IRBS:intercambio', 'IRBS:intercambio-mas', 'IRBS:intercambio-mutuo'];
    const got6 = ['EK2A', 'EKJA'].flatMap((code) => [`${code}:intercambio-xy`, `${code}:intercambio-mas-xy`]);
    expect(tests(gen4 + 'trade/code.ts')).toEqual(got4);
    for (const file of ['packages/engines/pokemon-gen6/src/trade/code.ts', 'tools/trade/xy.ts']) expect(tests(file), file).toEqual(got6);
    expect(tests('packages/engines/pokemon-gen5/src/trade/code.ts')).toEqual(got5);
    expect(tests('packages/engines/pokemon-gen5/src/testing/trade-test.ts')).toEqual(got5);
    const family = 'packages/families/pokemon/src/';
    for (const file of ['tools/trade/cli.ts', family + 'game-trade.ts', family + 'trade.ts', family + 'pk45.ts'])
      expect(tests(file), file).toEqual(expect.arrayContaining([...got4, ...got5]));
    for (const file of ['game-trade.ts', 'trade.ts', 'gen6/pk6.ts']) expect(tests(family + file), file).toEqual(expect.arrayContaining(got6));
    expect(tests(family + 'gen4/pk4.ts')).toEqual(expect.arrayContaining(got4));
    expect(tests(family + 'gen5/pk5.ts')).toEqual(expect.arrayContaining(got5));
    expect(tests('packages/features/friend-panel/src/logic/trade/trades.ts')).toContain('IPGS:intercambio');
  });

  test('los textos de la 5.ª, que también usa la 6.ª, en las dos', () => {
    for (const file of ['msg.ts', 'text5.ts'])
      expect(tests('packages/families/pokemon/src/gen5/' + file)).toEqual(expect.arrayContaining(['IRBS:names', 'EK2A:n3ds']));
  });

  test('una herramienta de pruebas se prueba a sí misma', () => {
    expect(tests('tools/sprites/compare.ts')).toEqual(['IPGS:sprites', 'EK2A:n3ds', 'BPES:equipo-gba', 'BPEE:equipo-gba']);
    expect(tests('tools/n3ds/cli.ts')).toEqual(['EK2A:n3ds']);
  });

  test('varias veces la misma prueba, una', () => {
    const got = tests(gen4 + 'exp-share/cap.ts', gen4 + 'exp-share/code.ts');
    expect(got).toEqual([...new Set(got)]);
  });
});

test('cambiar el núcleo del emulador lo prueba todo, y avisa de que hay que descargarlo antes', () => {
  for (const file of ['tools/core/pinned-core.mjs', 'tools/core/melonds/algo.patch', 'scripts/fetch-core.mjs']) {
    const { tests: got, look } = choose([file]);
    expect(got).toEqual(expect.arrayContaining([...WIDE, 'IPGS:states']));
    expect(look.join()).toContain('fetch-core');
  }
});

test('la partida fija de Diamante no llega a tumbar al primer rival en `battle`: se avisa en vez de pedirla', () => {
  expect(tests(gen4 + 'games/dp/game.json')).not.toContain('ADAS:battle');
  const { tests: got, look } = choose([gen4 + 'battle.ts']);
  expect(got).toEqual(['IPGS:battle']);
  expect(look.join()).toContain('Diamante');
});

test('todas las pruebas de las reglas existen', () => {
  expect(ALL.length).toBeGreaterThan(50);
  expect(ALL.filter((id) => !exists(id))).toEqual([]);
  expect(exists('IPGS:noexiste')).toBe(false);
});

describe('lo que no cambia el juego no lo prueba', () => {
  test.each([
    'docs/herramientas.md',
    'README.md',
    gen4 + 'exp-share/cap.test.ts',
    gen4 + 'test/fake-text.ts',
    'packages/engines/pokemon-gen4/CLAUDE.md',
    'apps/site/src/index.html',
    'tools/harness/gate.mjs',
    'tools/ready/choose.ts',
    '.github/workflows/ci.yml',
    'tools/release/next.mjs',
    'tools/architecture/snapshot.txt',
    'tools/architecture/notes.json',
    'tools/architecture/graph.mjs',
    'tools/architecture/page/style.css',
  ])('%s', (file) => {
    expect(choose([file], [])).toEqual({ tests: [], look: [] });
  });
});

test('lo que se ve en la app no lo prueba nadie por el agente: se le dice que lo mire', () => {
  const { tests: none, look } = choose(['apps/desktop/src/renderer/Chat.tsx', 'packages/features/item-panel/src/ui/ItemPanel.tsx']);
  expect(none).toEqual([]);
  expect(look).toHaveLength(1);
  expect(look[0]).toContain('app');
});

test('ante la duda, de más: código que ninguna regla conoce pasa las pruebas generales', () => {
  expect(tests('packages/engines/pokemon-gen9/src/algo.ts')).toEqual([...WIDE]);
  expect(tests('packages/engines/pokemon-gen4/src/algo-nuevo.ts').length).toBeGreaterThan(0);
});

test('ningún archivo de código del motor, la consola o el emulador se queda sin prueba ni aviso', () => {
  const root = join(__dirname, '..', '..');
  const files = execFileSync(
    'git',
    [
      'ls-files',
      'packages/engines',
      'packages/systems',
      'packages/core',
      'packages/adapters',
      'packages/families',
      'packages/features',
      'apps/desktop/src',
      'apps/rooms-server/src',
    ],
    { cwd: root, encoding: 'utf8' },
  )
    .split('\n')
    .filter((f) => /\/(src|versions)\/.*\.(tsx?|json)$/.test(f) && !/\.test\.|\/test\/|testing\.ts$/.test(f));
  expect(files.length).toBeGreaterThan(200);
  expect(
    files.filter((f) => {
      const got = choose([f], []); // sin notas: que una cite el archivo no quiere decir que haya regla
      return !got.tests.length && !got.look.length;
    }),
  ).toEqual([]);
});

describe('las notas del mapa de la arquitectura', () => {
  const notes = [
    { what: 'El sonido', sources: ['docs/adr/0023-sonido.md', 'apps/desktop/src/engine/sound.ts'] },
    { what: 'La red', sources: ['https://example.com/red', 'docs/adr/0023-sonido.md'] },
  ];

  test('si cambia un archivo que citan, hay que mirar si siguen valiendo', () => {
    expect(choose(['docs/adr/0023-sonido.md'], notes).look).toEqual([
      'Cambia algo que cita el mapa de la arquitectura: mira si sigue valiendo lo que dice de «El sonido», «La red» (tools/architecture/notes.json).',
    ]);
    expect(choose(['docs/adr/0024-otro.md'], notes).look).toEqual([]);
  });

  test('sin decirle cuáles, son las del repositorio', () => {
    const [{ what, sources }] = debt;
    expect(choose(sources).look.join()).toContain(`«${what}»`);
  });
});
