import { beforeEach, describe, expect, test } from 'vitest';
import { FAKE_POINTERS } from '../test/fake-code';
import { ADDR, FakeDuelGame, mon, ROQUE } from '../test/fake-duel';
import { CALLER_SIZE } from '../overworld/game-call';
import { Duel } from './duel';
import { BLOCK_SIZE, BOX, BOX_AT, PHASE, SETUP } from './program';

const BOX_ADDR = ((0x023e0000 - CALLER_SIZE - BLOCK_SIZE) & ~0xf) + BOX_AT;
let now = 0;
let g: FakeDuelGame;
let duel: Duel;
const box = (field: keyof typeof BOX) => g.r(BOX_ADDR + BOX[field] * 4);
const frames = (n: number) => {
  for (let i = 0; i < n; i++) {
    duel.exchange([]);
    g.frame();
    now += 16;
  }
};
const FOES = [mon(90, { species: 19, level: 12 }), mon(91, { species: 16, level: 13 })];

beforeEach(async () => {
  now = 1000;
  g = new FakeDuelGame();
  duel = new Duel(g.deps(() => now));
  duel.expect(true);
  await new Promise((r) => setTimeout(r, 0)); // lo que da cada especie, de la ROM
  frames(3);
});

/** Roque reta al jugador y el combate espera. */
const challenged = () => {
  g.challenge(FOES);
  frames(1);
  expect(duel.phase()).toBe('challenged');
};

describe('el retado', () => {
  test('el combate de un entrenador espera, y a solas sigue como si nada', () => {
    challenged();
    expect(duel.challenge()).toEqual({ trainers: [ROQUE], names: ['Roque'], scene: 7 | (2 << 8) });
    duel.fightAlone();
    g.runTask(0);
    expect([duel.phase(), box('phase'), g.log.at(-1)]).toEqual(['idle', PHASE.idle, 'encounterTask']);
  });

  test.each([
    ['sin la memoria de la conexión', 'createHeap' as const],
    ['sin la partida, ya conectados', 'syncInit' as const],
  ])('si algo falla antes de empezar (%s), su combate queda como estaba y se suelta lo de la conexión', (_what, failing) => {
    if (failing === 'createHeap') g.returns.set('createHeap', 0);
    else g.hooks.set('syncInit', () => (g.saveGone = true));
    challenged();
    duel.fightTogether();
    frames(30);
    expect(duel.outcome()?.result).toBe('void');
    expect(box('phase')).toBe(PHASE.alone);
    // El juego copia a la partida el equipo del primer sitio: tienen que seguir siendo los seis.
    expect(g.pids(ADDR.parties[0])).toEqual([1, 2, 3, 4, 5, 6]);
    expect(g.pids(ADDR.parties[1])).toEqual([90, 91]);
    expect([g.r(ADDR.setup + SETUP.type), g.r(ADDR.setup + SETUP.trainerIds + 12)]).toEqual([1, 0]);
    if (failing === 'syncInit') expect(g.log).toEqual(expect.arrayContaining(['syncFree', 'destroyHeap']));
    else expect(g.log).not.toContain('destroyHeap');
    g.runTask(0);
    expect(g.log.at(-1)).toBe('encounterTask');
  });

  const fight = () => {
    challenged();
    duel.fightTogether();
    frames(30);
    expect(box('phase')).toBe(PHASE.fight);
    // Lucharon los tres primeros; el rival, partido en dos.
    expect([g.pids(ADDR.parties[0]), g.pids(ADDR.parties[1]), g.pids(ADDR.parties[3])]).toEqual([[1, 2, 3], [90], [91]]);
  };
  /** El combate acaba: el primero ha perdido PS. */
  const end = (result: number) => {
    g.put(ADDR.parties[0] + 8, mon(1, { hp: 5 }));
    g.w(ADDR.setup + SETUP.result, result);
    frames(1);
    g.runTask(3);
    frames(10);
  };

  test('ganar: la partida sigue con sus seis, con el que luchó al día, y cobra el premio', () => {
    fight();
    end(1);
    expect(duel.outcome()).toEqual({ result: 'won', trainers: [ROQUE], names: ['Roque'], prize: 13 * 4 * 4, levels: [] });
    expect(g.pids(ADDR.party)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(g.bytes(ADDR.party + 8, 236)).toEqual(mon(1, { hp: 5 }));
    expect(g.r(ADDR.profile + 20)).toBe(1000 + 13 * 4 * 4);
    expect(g.log).toEqual(expect.arrayContaining(['syncFree', 'destroyHeap']));
  });

  test('si al volver la ficha no es la suya, vuelve a como estaba y no cobra', () => {
    fight();
    g.hooks.set('copyParty', () => g.put(ADDR.profile, [0x2b, 0x01, 0x2c, 0x01])); // otro nombre
    end(1);
    expect(duel.outcome()).toMatchObject({ result: 'won', prize: 0 });
    expect(g.bytes(ADDR.profile, 4)).not.toEqual(Uint8Array.of(0x2b, 0x01, 0x2c, 0x01));
    expect(g.r(ADDR.profile + 20)).toBe(1000);
  });

  test('perder no cobra, y su guion lo lleva al Centro Pokémon', () => {
    fight();
    end(2);
    expect(duel.outcome()).toMatchObject({ result: 'lost', prize: 0 });
    expect(g.log).not.toContain('jumpTask');
  });

  test('si al volver no son sus Pokémon, vuelve a como estaba', () => {
    fight();
    g.hooks.set('copyParty', () => g.put(ADDR.party + 8, mon(77)));
    end(1);
    expect(g.pids(ADDR.party)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(duel.outcome()).toMatchObject({ prize: 0 });
  });

  test('dado por ido el compañero, lo suyo ya no llega al juego', () => {
    fight();
    duel.exchange([{ from: 1, type: 62, data: Uint8Array.of(1) }]);
    g.log.length = 0;
    duel.exchange([{ from: 1, type: 16, data: Uint8Array.of(0x33) }]);
    frames(2);
    expect(g.log).not.toContain('dispatch');
  });

  test('en el combate, la pantalla táctil es la de siempre y no la de la Frontera Batalla, cada vez que se carga', () => {
    // El código del combate se carga con él, en otro sitio cada vez.
    const check = [0xb508, 0xf7cf, 0xfd0b, 0x2180, 0x1c02, 0x420a, 0xd004, 0x0189, 0x4208, 0xd101, 0x2001, 0xbd08, 0x2000, 0xbd08];
    const at = 0x0226ae04;
    check.forEach((h, i) => g.dv.setUint16(at - 0x02000000 + i * 2, h, true));
    fight();
    frames(2);
    expect(g.dv.getUint16(at - 0x02000000, true)).toBe(0xb508); // aún no ha empezado el combate
    const before = g.codeWrites;
    g.w(FAKE_POINTERS.commands, 0x022e0000);
    frames(2);
    expect(g.dv.getUint32(at - 0x02000000, true)).toBe(0x47702000); // movs r0, #0; bx lr
    expect(g.codeWrites).toBe(before + 1);
    frames(5);
    expect(g.codeWrites).toBe(before + 1);
  });

  test('si se carga un estado mientras espera, el reto se olvida y un sí que llegue tarde no toca nada', () => {
    challenged();
    // El estado cargado no tiene el combate retenido: el buzón dice otra cosa y el combate de antes ya no existe.
    g.w(BOX_ADDR + BOX.phase * 4, PHASE.idle);
    g.w(BOX_ADDR + BOX.setup * 4, 0x02300000);
    frames(1);
    expect([duel.phase(), duel.challenge()]).toEqual(['idle', null]);
    duel.fightTogether();
    frames(30);
    expect(duel.phase()).toBe('idle');
    expect(g.pids(ADDR.party)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(g.log).not.toContain('createHeap');
  });

    test('si el juego da por ido al compañero, lo dice', () => {
    fight();
    expect(duel.alone()).toBe(false);
    duel.exchange([{ from: 1, type: 62, data: Uint8Array.of(1) }]);
    expect(duel.alone()).toBe(true);
  });

  test('si se carga un estado de antes del combate, ya no cuenta', () => {
    fight();
    g.w(BOX_ADDR + BOX.phase * 4, PHASE.idle);
    frames(2);
    expect(duel.outcome()?.result).toBe('void');
  });
});

describe('el compañero', () => {
  const join = () => {
    duel.join({ trainers: [ROQUE], names: ['Roque'] });
    frames(40);
  };

  test.each([
    ['un fondo', 23],
    ['un suelo', 23 << 8],
  ])('con %s que el juego no tiene, se une igual, con el escenario de siempre', (_, scene) => {
    duel.join({ trainers: [ROQUE], names: ['Roque'], scene });
    frames(40);
    expect(duel.phase()).toBe('fighting');
    const setup = box('setup');
    expect([g.r(setup + 0x14c), g.r(setup + 0x150)]).not.toContain(23); // lo deja el juego, y no lo que llegó
  });

    test('se prepara en su mapa y el combate empieza, en el mismo escenario que el del retado', () => {
    duel.join({ trainers: [ROQUE], names: ['Roque'], scene: 7 | (2 << 8) });
    frames(40);
    const setup = box('setup');
    expect([g.r(setup + 0x14c), g.r(setup + 0x150)]).toEqual([7, 2]);
    expect([duel.phase(), box('phase'), g.checkpoints]).toEqual(['fighting', PHASE.fight, 1]);
  });

  test('si el retado se va, vuelve a como estaba antes de unirse', () => {
    join();
    g.w(ADDR.profile + 20, 5);
    duel.partnerGone();
    expect(duel.outcome()?.result).toBe('void');
    expect([duel.phase(), g.r(ADDR.profile + 20)]).toEqual(['idle', 1000]);
  });

  test('tras volver a su punto de retorno no queda nada de la conexión por soltar', () => {
    join();
    duel.partnerGone();
    duel.outcome();
    g.log.length = 0;
    g.field = { ...g.field, busy: false };
    g.w(ADDR.field + 0x10, 0);
    frames(5);
    g.returns.set('createHeap', 0);
    g.challenge(FOES);
    frames(1);
    duel.fightTogether();
    frames(30);
    expect(duel.outcome()?.result).toBe('void');
    expect(g.log).not.toContain('syncFree');
    expect(g.log).not.toContain('destroyHeap');
  });

  test('si algo falla antes de empezar, sigue en su mapa', () => {
    g.returns.set('createHeap', 0);
    join();
    expect([duel.outcome()?.result, duel.phase(), box('phase')]).toEqual(['void', 'idle', PHASE.idle]);
  });

  test('a un combate con un entrenador que no existe no se une', () => {
    duel.join({ trainers: [5000], names: [] });
    expect(duel.phase()).toBe('idle');
  });
});

test('en otro combate está ocupado: no se le pregunta, pero puede, en cuanto acaba', () => {
  g.w(ADDR.field + 0x10, ADDR.task);
  g.w(ADDR.task + 4, g.fn.battleTask | 1);
  expect([duel.phase(), duel.available()]).toEqual(['busy', true]);
  g.w(ADDR.field + 0x10, 0);
  expect(duel.phase()).toBe('idle');
});
