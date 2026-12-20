// pnpm --filter @ss-link/tools exec tsx duo-battle/reto.ts <salida temporal> <individual|doble|huir|empate|corte0|corte1|entrada> <rom A> <rom B> <copia.sav> [--exp]
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { Player, type Point, type Save } from './remote';
import type { WirePokemon } from '@ss-link/family-pokemon';

const [dir, mode, a, b, copy] = process.argv.slice(2);
assert(copy && ['individual', 'doble', 'huir', 'empate', 'corte0', 'corte1', 'entrada'].includes(mode));
const exp = process.argv.includes('--exp');
if (exp) assert(['individual', 'doble', 'corte1'].includes(mode));
const early = mode === 'entrada';
const cut = early ? 1 : ['corte0', 'corte1'].indexOf(mode);
const lead = exp && cut === 1 ? 1 : 0;
const loser = cut === 0 ? 0 : 1;
const roms = [a, b];
const players = roms.map((rom, i) => new Player(String(i), rom, copy));
const both = <T>(fn: (p: Player, i: number) => Promise<T>) => Promise.all(players.map(fn));
const shot = (n: number) => both(p => p.ask({ op: 'shot', file: join(dir, mode + n + '-' + p.name + '.png') }));
interface RecordData { offset: number; values: number[] }
interface Details { flags: number[] }
interface Info { levels: number; states: number[]; result: string | null; server: number; parties: number[]; marks: number }

async function reopen(p: Player, i: number, record: RecordData) {
  const file = join(dir, mode + i + '.sav');
  const details = await p.ask({ op: 'details' });
  const save = await p.ask({ op: 'save' });
  await p.run(6, ['X']);
  await p.run(60);
  await p.run(6, [], [129, 76]);
  await p.run(60);
  for (let j = 0; j < 40; j++) {
    await p.run(6, ['A']);
    await p.run(30);
  }
  await p.run(300);
  await p.ask({ op: 'sav', file });
  const again = new Player('recarga' + i, roms[i], file);
  try {
    await again.label;
    await again.boot();
    await again.ask({ op: 'status' });
    await again.run(10);
    assert.deepEqual(await again.ask({ op: 'record', offset: record.offset }), record);
    assert.deepEqual(await again.ask({ op: 'details' }), details);
    assert.deepEqual(await again.ask({ op: 'save' }), save);
    console.log(i, 'equipo, ficha y récord conservados al guardar y recargar');
  } finally {
    again.kill();
  }
}

async function main() {
  await both(async p => { await p.label; await p.boot(); });
  await players[1].ask({ op: 'rename', money: cut === 0 ? 999950 : 1000 });
  // Partida de prueba con Geodude y Totodile. Acelerar el desenlace sin alterar las reglas.
  if (exp) {
    await players[lead].ask({ op: 'exp', exp: 970 });
    await players[lead].ask({ op: 'set', slot: 0, what: 6, value: 231 });
    if (mode === 'individual') await players[lead].ask({ op: 'cap', level: 12 });
    if (mode === 'doble') await players[lead].ask({ op: 'exp', slot: 1, exp: 3790 });
  } else if (mode === 'individual') {
    // Una especie que aún no figura en la Pokédex de la copia.
    await players[1].ask({ op: 'set', slot: 0, what: 5, value: 132 });
  }
  if (mode === 'individual') await players[0].ask({ op: 'set', slot: 1, what: 160, value: 64 });
  for (const slot of [0, 1]) {
    await players[1 - lead].ask({ op: 'set', slot, what: 163, value: mode === 'individual' && slot === 1 ? 0 : 1 });
    for (const [what, value] of [[165, 150], [167, 100], [54, 332], [58, 20]]) {
      await players[lead].ask({ op: 'set', slot, what, value });
    }
  }
  const where = await both(p => p.ask({ op: 'where' }));
  const before = await both(p => p.ask<Save>({ op: 'save' }));
  const wager = Math.min(1000, ...before.map(s => s.money));
  assert(wager > 0);
  console.log('Saldos', before.map(s => s.money), 'apuesta', wager);
  await both(p => p.ask({ op: 'status' }));
  await both(p => p.run(10));
  const details = await both(p => p.ask<Details>({ op: 'details' }));
  const teams = await both(p => p.ask<WirePokemon[]>({ op: 'reserve' }));
  await both((p, i) => p.ask({ op: 'challenge', exp, wager, side: i as 0 | 1, double: mode === 'doble', team: teams[1 - i] }));
  let fainted = -1;
  let disconnected = false;
  let serverClosed = false;
  let closed = false;
  let initial: RecordData[] = [];
  const points: Point[] = [[64, 45], [64, 45], [190, 45], [64, 45], [64, 110], [190, 110]];
  for (let n = 0; n < 450; n++) {
    for (const k of [5, 23]) {
      const packets = (await both((p, i) => {
        const flee = mode === 'empate' || (mode === 'huir' && i === 1);
        return p.run(k, closed && exp && mode === 'doble' && i === lead && k === 5 ? ['A'] : [], !closed && exp && mode === 'doble' && i === lead && k === 5 ? (flee ? [120, 175] : points[n % points.length]) : undefined);
      })).flat();
      if (disconnected) {
        serverClosed ||= packets.some(([from, type]) => from === 0 && type === 22);
        continue;
      }
      for (const p of players) p.inbox.push(...packets);
      for (const [, type, data] of packets) {
        if (type === 23 && fainted < 0) {
          const order = Buffer.from(data, 'base64');
          if (order[0] === 1 && order[4] === 26) fainted = n;
        }
        if (type === 22) closed = true;
        if (type === 16) assert(![0x3d, 0x3e].includes(Buffer.from(data, 'base64')[0]));
      }
    }
    if (n % 10) continue;
    await shot(n);
    if (!n) initial = await both(p => p.ask<RecordData>({ op: 'record' }));
    const info = await both(p => p.ask<Info>({ op: 'info' }));
    if (n === 40) {
      console.log('En combate', info);
      assert.deepEqual(info.map(x => x.server), [1, 0]);
      for (const x of info) assert.deepEqual(x.parties.slice(0, 2), teams.map(t => t.length));
    }
    if (!disconnected && cut >= 0 && (exp ? fainted >= 0 && n >= fainted + 10 : n === (early ? 40 : 50))) {
      disconnected = closed = true;
      await both((p, i) => p.ask({ op: i === cut ? 'leave' : 'left' }));
    }
    if (!info.every(x => x.result)) continue;
    if (disconnected && !early) assert(serverClosed, 'El servidor no emitió el paquete 22');
    console.log('Cierre', info);
    assert.deepEqual(info.map(x => x.result), mode === 'empate' ? ['draw', 'draw'] : cut === 0 ? ['lost', 'won'] : ['won', 'lost']);
    for (const x of info) {
      assert(early || x.states.includes(13));
      assert.equal(x.marks, x.result === 'won' ? x.levels : 0);
      assert(!x.states.some(s => [4, 6, 7, 11, 12].includes(s)));
    }
    await both(async p => {
      await p.run(120);
      for (let j = 0; j < 6; j++) { await p.run(5, ['B']); await p.run(45); }
    });
    await shot(999);
    const after = await both(p => p.ask({ op: 'where' }));
    console.log('Mapa', after);
    assert.deepEqual(after, where);
    if (mode !== 'empate') {
      before[loser].money -= wager;
      const winner = before[1 - loser];
      winner.money = Math.min(999999, winner.money + wager);
    }
    const saves = await both(p => p.ask<Save>({ op: 'save' }));
    console.log('Saldos finales', saves.map(s => s.money));
    const endDetails = await both(p => p.ask<Details>({ op: 'details' }));
    if (exp) {
      const double = mode === 'doble';
      assert.equal(info[lead].levels, double ? 3 : 1);
      assert.equal(info[1 - lead].levels, 0);
      if (cut >= 0) assert(disconnected);
      // Huevo Suerte. En individual limita el tope, en corte1 cobra un intercambiado.
      const [rock, water] = before[lead].mons;
      rock.exp = double ? 1245 : cut >= 0 ? 1354 : 973;
      rock.level = cut >= 0 ? 13 : 12;
      rock.evs += double ? 2 : 1;
      if (double) {
        assert(info[lead].states.includes(14));
        water.species = 159;
        water.level = 18;
        water.exp = 3974;
        water.evs += 2;
        // La evolución propia registra a Croconaw como visto y capturado.
        for (const offset of [0, 64]) details[lead].flags[offset + 19] |= 64;
      }
      for (const [i, mon] of before[lead].mons.entries()) {
        const max = saves[lead].mons[i].maxHp;
        mon.hp += max - mon.maxHp;
        mon.maxHp = max;
      }
    }
    assert.deepEqual(endDetails, details);
    assert.deepEqual(saves, before);
    const records = await both(p => p.ask<RecordData>({ op: 'record' }));
    console.log('Récord', initial, records);
    records.forEach(({ values }, i) => {
      const expected = initial[i].values.slice();
      if (early && values[0] === expected[0]) return assert.deepEqual(values, expected);
      expected[0]++;
      expected[mode === 'empate' ? 3 : i === loser ? 2 : 1]++;
      assert.deepEqual(values, expected);
    });
    await both((p, i) => reopen(p, i, records[i]));
    return;
  }
  throw new Error('El combate no terminó');
}
main().finally(() => players.forEach(p => p.kill()));
