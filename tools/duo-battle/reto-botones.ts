// Los retos de `reto.ts` en Blanco y Negro, donde los combates se juegan con los botones y se mira lo que ha apuntado el motor en vez
// de los paquetes del juego.
import assert from 'node:assert/strict';
import { join } from 'node:path';
import type { WirePokemon } from '@ss-link/family-pokemon';
import type { TestData } from '../engines';
import { Player, type Point, type Save } from './remote';

interface Info {
  result: string | null;
  phase: number;
  versus: number;
  /** De quién, cuál de su equipo y cuántos puntos. */
  gained: [number, number, number][];
}
interface Details {
  dex: number[];
  items: number[];
}
export interface Contest {
  dir: string;
  mode: string;
  exp: boolean;
  roms: string[];
  players: Player[];
  data: TestData;
}
const DITTO = 132;
const [ATTACK, SPEED, HP, SPECIES] = [165, 167, 163, 5];
const WAGER = 1000;

const both = <T>(players: Player[], fn: (p: Player, i: number) => Promise<T>) => Promise.all(players.map(fn));

/** El equipo de cada uno: el de quien va a ganar tira a cualquiera de un golpe, y el otro cae con uno. */
export async function prepareTeams({ players, mode, exp }: Contest, winner: 0 | 1): Promise<void> {
  const [strong, weak] = [players[winner], players[1 - winner]];
  // Con experiencia en doble, además evoluciona el primero de quien gana: le falta poco para el 16.
  const evolves = exp && mode === 'doble';
  await strong.ask({ op: 'prepare', evolution: evolves });
  await weak.ask({ op: 'prepare', evolution: false });
  await players[1].ask({ op: 'repid' });
  await players[1].ask({ op: 'rename', money: 5000 });
  if (evolves) await strong.ask({ op: 'exp', slot: 0, exp: 2520 });
  // Una especie que quien gana no ha visto: un combate así no la apunta.
  else if (!exp && mode === 'individual') await weak.ask({ op: 'set', slot: 0, what: SPECIES, value: DITTO });
  for (const slot of [0, 1]) {
    await strong.ask({ op: 'set', slot, what: ATTACK, value: 300 });
    await strong.ask({ op: 'set', slot, what: SPEED, value: 200 });
    // En individual, el segundo de quien pierde ya está debilitado: con el primero acaba.
    await weak.ask({ op: 'set', slot, what: HP, value: slot === 1 && ['individual', 'sala'].includes(mode) ? 0 : 1 });
  }
}

export async function contest(c: Contest): Promise<void> {
  const { dir, mode, exp, players, data } = c;
  const all = <T>(fn: (p: Player, i: number) => Promise<T>) => both(players, fn);
  const cut = ['corte0', 'corte1'].indexOf(mode);
  // Con experiencia, quien se va es quien la ha ganado: es quien podría perderla.
  const winner = exp && cut === 1 ? 1 : 0;
  const loser = cut === 0 ? 0 : 1;
  assert(mode !== 'relevo' || exp, '«relevo» necesita --exp: la caída del primero se sabe por lo apuntado');
  await prepareTeams(c, winner);
  await all((p) => p.ask({ op: 'status' }));
  await all((p) => p.run(30));
  const [where, before, details] = [
    await all((p) => p.ask({ op: 'where' })),
    await all((p) => p.ask<Save>({ op: 'save' })),
    await all((p) => p.ask<Details>({ op: 'details' })),
  ];
  console.log(
    'Saldos',
    before.map((s) => s.money),
    await all((p) => p.ask({ op: 'status' })),
  );
  const teams = await all((p) => p.ask<WirePokemon[]>({ op: 'reserve' }));
  assert(
    teams.every((team) => team?.length === 2),
    'No se ha podido reservar',
  );
  await all((p) => p.run(40));
  await all((p, i) => p.ask({ op: 'challenge', exp, wager: WAGER, side: i as 0 | 1, double: mode === 'doble', team: teams[1 - i] }));

  const flees = (i: number) => mode === 'empate' || (mode === 'huir' && i === 1);
  let gained: Info['gained'] = [];
  let left = false;
  let started = 0;
  let info: Info[] = [];
  /** Lo que tiene que hacer quien pierde para sacar al segundo. */
  const swap: (string | Point)[] = [];
  for (let n = 0; n < 2400; n++) {
    for (const [frames, press] of [
      [4, true],
      [20, false],
    ] as const) {
      const out = await all((p, i) => {
        const flee = flees(i) && n % 3 === 0;
        const next = i === loser && swap.length > 0 ? (press ? swap.shift()! : '') : undefined;
        if (next !== undefined) return typeof next === 'string' ? p.run(frames, next ? [next] : []) : p.run(frames, [], next);
        return p.run(frames, press && !flee ? ['A'] : [], press && flee ? (data.buttons!.flee as Point) : undefined);
      });
      if (!left) for (const p of players) p.inbox.push(...out.flat());
      if (out.some((packets) => packets.length)) started ||= n;
    }
    if (n % 4) continue;
    info = await all((p) => p.ask<Info>({ op: 'info' }));
    if (info[0].gained.length) gained = info[0].gained;
    // Se repite hasta que caiga también el segundo: el menú tarda en salir.
    if (mode === 'relevo' && gained.length === 1 && swap.length === 0) {
      const [, slot, confirm] = data.buttons!.swap as Point[];
      swap.push(...Array.from({ length: 4 }, () => ''), 'B', '', 'B', '', slot, '', '', '', '', '', '', confirm, '', '', 'A', '', '', 'A', '', '', 'A');
    }
    if (n % 16 === 0) await all((p) => p.ask({ op: 'shot', file: join(dir, `${mode}${exp ? '-exp' : ''}-${String(n).padStart(4, '0')}-${p.name}.png`) }));
    if (cut >= 0 && !left && (exp ? gained.length > 0 : started && n > started + 80)) {
      left = true;
      console.log(`Se va el lado ${cut}, en el paso ${n}`);
      await all((p, i) => p.ask({ op: i === cut ? 'leave' : 'left' }));
    }
    if (info.every((x) => x.result)) break;
  }
  console.log('Cierre', info, 'ganado', gained);
  assert.deepEqual(
    info.map((x) => x.result),
    mode === 'empate' ? ['draw', 'draw'] : loser === 0 ? ['lost', 'won'] : ['won', 'lost'],
  );
  await all((p) => p.run(120));
  // Las últimas pulsaciones pueden haber abierto un diálogo del mapa.
  await all(async (p) => {
    for (let i = 0; i < 40 && (await p.ask<{ busy: boolean } | null>({ op: 'where' }))?.busy !== false; i++) {
      await p.run(5, ['B']);
      await p.run(45);
    }
  });
  await all((p) => p.ask({ op: 'shot', file: join(dir, `${mode}${exp ? '-exp' : ''}-final-${p.name}.png`) }));
  assert.deepEqual(await all((p) => p.ask({ op: 'where' })), where, 'No siguen donde estaban');

  const after = await all((p) => p.ask<Save>({ op: 'save' }));
  const [money, was] = [after.map((s) => s.money), before.map((s) => s.money)];
  console.log('Saldos finales', money);
  assert.deepEqual(money, mode === 'empate' ? was : was.map((m, i) => (i === loser ? m - WAGER : m + WAGER)), 'La apuesta no ha cambiado de manos una vez');
  const [mons, old] = [after.map((s) => s.mons), before.map((s) => s.mons)];
  const later = await all((p) => p.ask<Details>({ op: 'details' }));
  const same = (i: number) => {
    assert.deepEqual(mons[i], old[i], `El equipo del lado ${i} ha cambiado`);
    assert.deepEqual(later[i], details[i], `La Pokédex o los objetos del lado ${i} han cambiado`);
  };
  same(1 - winner);
  if (!exp) same(winner);
  else {
    console.log(
      'Quien gana experiencia',
      old[winner].map((m) => [m.species, m.level, m.exp, m.evs]),
      mons[winner].map((m) => [m.species, m.level, m.exp, m.evs]),
    );
    const mine = gained.filter(([who]) => who === winner);
    assert.equal(mine.length, gained.length, 'Gana puntos quien no ha tirado a nadie');
    mons[winner].forEach((m, slot) => {
      const points = mine.filter(([, whose]) => whose === slot).reduce((sum, [, , n]) => sum + n, 0);
      assert.equal(m.exp - old[winner][slot].exp, points, 'No ha recibido lo que ha ganado, una vez');
      assert.equal(m.maxHp - m.hp, old[winner][slot].maxHp - old[winner][slot].hp, 'Le quedan los golpes del combate');
    });
    assert.equal(mine.length, mode === 'relevo' ? 2 : mine.length || 1, 'No ha caído quien tenía que caer');
    if (mode === 'doble') assert.equal(mons[winner][0].species, old[winner][0].species + 1, 'No ha evolucionado');
    else assert.deepEqual(later[winner], details[winner]);
  }
  await both(players, async (p, i) => reopen(p, c, i, after[i], later[i]));
}

/** Guarda con el menú del juego, y otra copia con esa partida tiene lo mismo. */
async function reopen(p: Player, { dir, mode, roms }: Contest, i: number, save: Save, details: Details): Promise<void> {
  const file = join(dir, `${mode}-${i}.sav`);
  assert(await p.ask({ op: 'save-game' }), 'El juego no ha guardado');
  await p.ask({ op: 'sav', file });
  const again = new Player(`recarga${i}`, roms[i], file);
  try {
    await again.label;
    await again.boot();
    await again.run(10);
    assert.deepEqual(await again.ask({ op: 'save' }), save);
    assert.deepEqual(await again.ask({ op: 'details' }), details);
    console.log(i, 'dinero, equipo y Pokédex conservados al guardar y recargar');
  } finally {
    again.kill();
  }
}
