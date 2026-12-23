// pnpm --filter @ss-link/tools exec tsx duo-battle/reto.ts <salida temporal> <individual|doble|huir|empate|corte0|corte1|entrada|sala> <rom A> <rom B> <copia.sav> [copia B.sav] [--exp] [--corte=<n>]
// `--corte`: en qué momento se va el otro (de 10 en 10; por defecto, 50). Tiene que caer con el combate en reposo: si cae en una
// animación, el juego se atasca, vuelve al punto de retorno y no suma el récord. En Diamante, 60.
// `sala`: con el panel y el servidor de salas. Entre dos juegos iguales se combate, y entre dos distintos no se puede retar.
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { Player, type Point, type Save } from './remote';
import type { WirePokemon } from '@ss-link/family-pokemon';
import { startLocalServer } from '../../apps/rooms-server/src/node-server';
import type { FriendPanelMsg } from '../../packages/features/friend-panel/src/messages';

const [dir, mode, a, b, copy, copyB = copy] = process.argv.slice(2).filter(x => !x.startsWith('--'));
assert(copy && ['individual', 'doble', 'huir', 'empate', 'corte0', 'corte1', 'entrada', 'sala'].includes(mode));
const exp = process.argv.includes('--exp');
if (exp) assert(['individual', 'doble', 'corte1'].includes(mode));
const early = mode === 'entrada';
const cutAt = early ? 40 : Number(process.argv.find(x => x.startsWith('--corte='))?.slice(8) ?? 50);
assert(cutAt >= 40 && cutAt % 10 === 0);
const cut = early ? 1 : ['corte0', 'corte1'].indexOf(mode);
const lead = exp && cut === 1 ? 1 : 0;
const loser = cut === 0 ? 0 : 1;
const roms = [a, b];
const players = roms.map((rom, i) => new Player(String(i), rom, [copy, copyB][i]));
const both = <T>(fn: (p: Player, i: number) => Promise<T>) => Promise.all(players.map(fn));
const shot = (n: number) => both(p => p.ask({ op: 'shot', file: join(dir, mode + n + '-' + p.name + '.png') }));
const points: Point[] = [[64, 45], [64, 45], [190, 45], [64, 45], [64, 110], [190, 110]];
interface RecordData { offset: number; values: number[] }
interface Details { flags: number[] }
interface Info { levels: number; states: number[]; result: string | null; server: number; parties: number[]; marks: number }

async function reopen(p: Player, i: number, record: RecordData) {
  const file = join(dir, mode + i + '.sav');
  const details = await p.ask({ op: 'details' });
  const save = await p.ask({ op: 'save' });
  assert(await p.ask({ op: 'save-game' }), 'El juego no ha guardado');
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

async function room() {
  const server = await startLocalServer({ port: 0 });
  try {
    await both((p, i) => p.ask({ op: 'app', url: server.url, name: ['Ana', 'Leo'][i] }));
    await both(p => p.ask({ op: 'enter', code: 'PRUEBA' }));
    const panels = () => both(async p => (await p.ask<{ panel: FriendPanelMsg | null }>({ op: 'panel' })).panel);
    const until = async (what: string, ok: (now: (FriendPanelMsg | null)[]) => boolean) => {
      for (let n = 0; n < 200; n++) {
        const now = await panels();
        if (ok(now)) return now;
        await both(p => p.run(10));
      }
      throw new Error(what + ': ' + JSON.stringify(await panels()));
    };
    const same = new Set(await both(async p => (await p.ask<{ rules: string }>({ op: 'status' })).rules)).size === 1;
    const seen = await until('No se ven en la sala', now => now.every(x => x?.friends[0]?.challenge && (same ? !x.friends[0].challenge.reason : x.friends[0].game)));
    const [ana, leo] = seen.map(x => x!.friends[0]);
    console.log('En la sala', seen.map(x => x!.friends[0].game + ': ' + (x!.friends[0].challenge!.reason ?? 'se puede retar')));
    const options = { wager: 0, exp: false, double: false };
    // `friends[0]` es el otro: Ana reta a quien ve en su panel.
    await players[0].ask({ op: 'click', request: { t: 'challenge-open', id: ana.id } });
    await players[0].ask({ op: 'click', request: { t: 'challenge-send', id: ana.id, options } });
    if (!same) {
      for (let n = 0; n < 30; n++) {
        await both(p => p.run(10));
        for (const x of await panels()) {
          assert.equal(x!.friends[0].challenge!.reason, 'Juego incompatible o sin anuncio');
          assert(!x!.dialog || ['menu', 'options'].includes(x!.dialog.step));
        }
      }
      return console.log('Juegos distintos: no se puede retar');
    }
    const asked = await until('No llega el reto', now => now[1]?.dialog?.step === 'incoming');
    const dialog = asked[1]!.dialog!;
    assert(dialog.step === 'incoming' && dialog.peer === leo.id);
    await players[1].ask({ op: 'click', request: { t: 'challenge-answer', token: dialog.token, yes: true } });
    await until('No empieza', now => now.every(x => x?.dialog?.step === 'fighting'));
    for (let n = 0; n < 450; n++) {
      await both(p => p.run(5, [], points[n % points.length]));
      await both(p => p.run(23));
      if (n % 10) continue;
      await shot(n);
      if (n === 40) assert((await both(p => p.ask<Info>({ op: 'info' }))).every(x => x.parties[0] === 2 && x.parties[1] === 2));
      const info = await both(p => p.ask<Info>({ op: 'info' }));
      if (!info.every(x => x.result)) continue;
      assert.deepEqual(info.map(x => x.result), ['won', 'lost']);
      return console.log('Combate por la sala terminado', info.map(x => x.result));
    }
    throw new Error('El combate no terminó');
  } finally {
    await server.close();
  }
}

async function main() {
  await both(async p => { await p.label; await p.boot(); });
  // Geodude y Totodile, que se preparan en memoria si la copia trae otros.
  await both(async p => {
    const { mons } = await p.ask<Save>({ op: 'save' });
    if (mons.map(m => m.species).join() !== '74,158') await p.ask({ op: 'prepare', evolution: false });
  });
  await players[1].ask({ op: 'rename', money: cut === 0 ? 999950 : 1000 });
  // Acelerar el desenlace sin alterar las reglas.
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
    await players[1 - lead].ask({ op: 'set', slot, what: 163, value: ['individual', 'sala'].includes(mode) && slot === 1 ? 0 : 1 });
    for (const [what, value] of [[165, 150], [167, 100], [54, 332], [58, 20]]) {
      await players[lead].ask({ op: 'set', slot, what, value });
    }
    // Por la sala los turnos no caen siempre en el mismo toque: cualquier movimiento vale.
    if (mode === 'sala') for (const what of [55, 56, 57]) await players[lead].ask({ op: 'set', slot, what, value: 332 });
  }
  if (mode === 'sala') return room();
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
  for (let n = 0; n < 450; n++) {
    for (const k of [5, 23]) {
      const packets = (await both((p, i) => {
        const flee = mode === 'empate' || (mode === 'huir' && i === 1);
        return p.run(k, closed && exp && mode === 'doble' && i === lead && k === 5 ? ['A'] : [], !closed && k === 5 ? (flee ? [120, 175] : points[n % points.length]) : undefined);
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
    if (!disconnected && cut >= 0 && (exp ? fainted >= 0 && n >= fainted + 10 : n === cutAt)) {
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
      // Con las pulsaciones del combate puede haberse abierto un diálogo: el de mamá, en Diamante, es largo.
      for (let j = 0; j < 6 || (j < 40 && (await p.ask<{ busy: boolean } | null>({ op: 'where' }))?.busy !== false); j++) { await p.run(5, ['B']); await p.run(45); }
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
