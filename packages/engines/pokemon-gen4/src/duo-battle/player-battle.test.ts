import { encodePartyPk5, toWire } from '@ss-link/family-pokemon';
import { partyMon } from '@ss-link/family-pokemon/testing';
import { expect, it } from 'vitest';
import { FAKE_POINTERS } from '../test/fake-code';
import { FakeDuelGame, mon } from '../test/fake-duel';
import { screens } from '../test/player-overlay';
import { CALLER_SIZE } from '../overworld/game-call';
import { game as hgss } from '../game';
import { Duel, type DuelDeps } from './duel';
import { BLOCK_SIZE, BOX, BOX_AT, ENCOUNTER, PARTY, TASK } from './program';

const SETUP = hgss.setup;

async function game(data: Partial<DuelDeps['program']> = {}, now = () => 100) {
  const g = new FakeDuelGame();
  const overlay = screens();
  const duel = new Duel({ ...g.deps(now), program: { ...g.deps(now).program, ...data }, battleCode: async () => overlay });
  const player = duel.player;
  await Promise.resolve();
  player.status();
  g.frame();
  const frames = (n: number) => {
    for (let i = 0; i < n; i++) {
      player.exchange([]);
      g.frame();
    }
  };
  const box = (k: keyof typeof BOX) => g.r(((0x023e0000 - CALLER_SIZE - BLOCK_SIZE) & ~15) + BOX_AT + BOX[k] * 4);
  return { g, player, frames, box, overlay, duel };
}

it('reserva solo el mapa libre y descarta equipos inválidos o insuficientes', async () => {
  const { player, g } = await game();
  g.field!.busy = true;
  expect(player.reserve()).toBeNull();
  g.field!.busy = false;
  expect(player.status()).toMatchObject({ fighters: 6, money: 1000, busy: null });
  const team = player.reserve()!;
  expect(team).toHaveLength(6);
  expect(player.reserve()).toBeNull();
  const opts = { wager: 1000, exp: false, double: true };
  expect(player.prepare(1, opts, team.slice(0, 1))).toBe(false);
  expect(player.prepare(1, opts, [...team.slice(1), { ...team[0], data: 'mal' }])).toBe(false);
  const snivy = toWire(encodePartyPk5(partyMon({ pid: 5, species: 495, nickname: 'S', level: 5, hp: 20, maxHp: 20 })), 'pk5');
  expect(player.prepare(1, opts, [...team, snivy])).toBe(false); // de otra generación
  for (const wager of [-1, 0.5, 1001, NaN]) expect(player.prepare(1, { ...opts, wager }, team)).toBe(false);
  expect(player.prepare(1, opts, team)).toBe(true);
  player.cancel();
  expect(player.status().busy).toBeNull();
  expect(g.log).not.toContain('createHeap');
});

it('no reserva el mapa en el Subsuelo de Platino, donde el juego ya usa la conexión (#226)', async () => {
  const { player, g } = await game({ undergroundMaps: [2] });
  g.field = { ...g.field, map: 2 };
  expect(player.status().busy).toBe('No se puede combatir en el Subsuelo');
  expect(player.reserve()).toBeNull();
  g.field = { ...g.field, map: 3 };
  expect(player.status().busy).toBeNull();
});

it('conserva el resultado pendiente si falla la primera vuelta al mapa', async () => {
  const { player, g, frames, box } = await game();
  const checkpoint = g.memory.checkpoint()!;
  let attempts = 0;
  g.memory.checkpoint = () => ({ back: () => ++attempts > 1 && checkpoint.back() });
  const team = player.reserve()!;
  expect(player.prepare(0, { double: false, wager: 1000, exp: false }, team)).toBe(true);
  player.start();
  frames(25);
  player.surrender();
  expect(player.outcome()).toBeNull();
  expect(box('active')).toBe(1);
  player.exchange([]);
  expect(attempts).toBe(2);
  expect(box('active')).toBe(0);
  expect(player.outcome()).toBe('lost');
  expect(player.status().money).toBe(0);
  expect(player.status().busy).toBeNull();
});

it.each([[0, false, 1, 'won'], [1, true, 2, 'lost'], [1, false, 3, 'draw']] as const)(
  'lado %i, doble %s, resultado %i, vuelve sin mezclar los equipos', async (side, double, result, outcome) => {
    const { player, frames, g, box, overlay, duel } = await game();
    const team = player.reserve()!;
    expect(player.prepare(side, { double, wager: 1000, exp: false }, team)).toBe(true);
    player.start();
    frames(25);
    const setup = box('setup');
    expect(g.r(setup)).toBe(double ? 7 : 5);
    expect([...g.bytes(setup + hgss.setupLink!.side, 3)]).toEqual([side, 0, double ? 7 : 0]);
    expect(g.r(g.r(setup + SETUP.parties) + PARTY.count)).toBe(6);
    expect(g.log).not.toContain('loadTrainers');
    g.put(overlay.base, overlay.code);
    frames(2);
    expect(g.bytes(overlay.base + 0x26, 2)).toEqual(Uint8Array.of(192, 70));
    // Si se vuelve a cargar el trozo 12 hay que volver a omitir las pantallas.
    g.put(overlay.base, overlay.code);
    frames(1);
    expect(g.bytes(overlay.base + 0x26, 2)).toEqual(Uint8Array.of(192, 70));
    const task = box('task');
    g.w(g.r(task + TASK.env) + ENCOUNTER.setup, setup);
    g.w(setup + SETUP.result, result);
    g.setParty(g.r(setup + SETUP.parties), [mon(1, { hp: 0 })]);
    g.w(task + TASK.state, 3);
    g.run(g.r(task + TASK.func), task);
    // El rival se desconecta cuando el juego ya ha escrito el resultado,
    // antes de que el motor vuelva a leer el buzón.
    player.opponentLeft();
    // La tarea de historia no retorna al mapa al perder. El resultado real ya está en el buzón.
    expect(g.r(setup + SETUP.result)).toBe(1);
    frames(12);
    expect(player.outcome()).toBe(outcome);
    player.opponentLeft();
    frames(3);
    expect(player.status().money).toBe({ won: 2000, lost: 0, draw: 1000 }[outcome]);
    expect(duel.outcome()).toBeNull();
    expect(g.bytes(overlay.base, overlay.code.length)).toEqual(overlay.code);
    expect(g.log).toContain('destroyHeap');
    expect(player.reserve()).toEqual(team);
  },
);

it.each([
  [0, 'HG/SS y Platino', { battleServer: 0x23fc, battleResult: 0x2420 }],
  [1, 'HG/SS y Platino', { battleServer: 0x23fc, battleResult: 0x2420 }],
  [0, 'Diamante', { battleServer: 0x23f8, battleResult: 0x241c }],
  [1, 'Diamante', { battleServer: 0x23f8, battleResult: 0x241c }],
] as const)('lado %i, en %s: si se atasca la salida vuelve al mapa y respeta el primer resultado', async (side, _, at) => {
  const { player, g, frames, box } = await game(at);
  const team = player.reserve()!;
  expect(player.prepare(side, { double: false, wager: 100, exp: false }, team)).toBe(true);
  player.start();
  frames(25);
  const commands = 0x02290000;
  const battle = 0x02291000;
  g.w(FAKE_POINTERS.commands, commands);
  g.w(commands + 8, battle);
  g.w(battle + 0x34, battle + 100, battle + 200);
  g.w(battle + at.battleServer, 1 - side);
  player.opponentLeft();
  player.surrender();
  expect(g.r(battle + at.battleResult)).toBe(0x81);
  frames(300);
  expect(box('active')).toBe(0);
  expect(player.outcome()).toBe('won');
  expect(player.status().money).toBe(1100);
});

it('si el juego colgado va a menos de un fotograma por segundo, vuelve al mapa en segundos (#226)', async () => {
  let ms = 100;
  const { player, g, frames, box } = await game({}, () => ms);
  expect(player.prepare(0, { double: false, wager: 100, exp: false }, player.reserve()!)).toBe(true);
  player.start();
  frames(25);
  const commands = 0x02290000;
  const battle = 0x02291000;
  g.w(FAKE_POINTERS.commands, commands);
  g.w(commands + 8, battle);
  g.w(battle + 0x34, battle + 100, battle + 200);
  g.w(battle + 0x23fc, 1);
  player.opponentLeft();
  // Una pausa larga de la app no cuenta como tiempo colgado.
  ms += 60_000;
  frames(1);
  expect(box('active')).toBe(1);
  for (let i = 0; i < 5; i++) {
    ms += 1300;
    frames(1);
  }
  expect(box('active')).toBe(0);
  expect(player.outcome()).toBe('won');
});

async function earned() {
  const match = await game();
  const { player, g, frames, box } = match;
  await Promise.resolve();
  await Promise.resolve();
  const team = player.reserve()!;
  expect(player.prepare(1, { double: false, wager: 0, exp: true }, team)).toBe(true);
  player.start();
  frames(25);
  const setup = box('setup');
  const first = g.r(setup + SETUP.parties);
  g.setParty(first, [mon(90)]);
  const action = (who: number, order: number) => {
    const data = new Uint8Array(28);
    data.set([1, who, 24, 0, order]);
    return { from: 0, type: 23, data };
  };
  player.exchange([action(1, 3), action(0, 3), action(0, 26)]);
  let levels = 0;
  g.hooks.set('tryLevelUp', () => g.returns.set('tryLevelUp', levels++ === 0 ? 1 : 0));
  return { ...match, setup, first };
}

it('si debe restaurar el mapa tras abandonar conserva lo ganado una sola vez', async () => {
  const { player, g, frames, duel } = await earned();
  player.surrender();
  frames(15);
  expect(player.outcome()).toBe('lost');
  expect(g.log.filter(f => f === 'calcStats')).toHaveLength(1);
  expect(duel.moves()).toEqual([]);
});

it.each([1, 2, 3])('reparte sobre la copia inicial y limita las evoluciones con resultado %i', async result => {
  const { g, setup, first, box, frames, duel, player } = await earned();
  let asked = false;
  g.hooks.set('learnMove', () => {
    g.returns.set('learnMove', asked ? 0 : 0xffff);
    asked = true;
  });
  g.w(setup + SETUP.result, result);
  g.frame();
  expect(g.r(first + PARTY.mons)).toBe(1);
  expect(g.log).toContain('calcStats');
  expect(g.r(setup + SETUP.levelUps)).toBe(result === 1 ? 1 : 0);
  // El otro juego puede abandonar la sala mientras este sigue en la evolución.
  player.opponentLeft();
  expect(player.outcome()).toBeNull();
  const upgraded = mon(1, { level: 14 });
  g.put(first + PARTY.mons, upgraded);
  const task = box('task');
  g.w(g.r(task + TASK.env) + ENCOUNTER.setup, setup);
  g.w(task + TASK.state, 3);
  g.run(g.r(task + TASK.func), task);
  frames(12);
  expect(player.outcome()).toBe(['won', 'lost', 'draw'][result - 1]);
  expect(duel.moves()).toMatchObject([{ pid: 1 }]);
  expect(g.bytes(box('party') + PARTY.mons, PARTY.mon)).toEqual(upgraded);
});
