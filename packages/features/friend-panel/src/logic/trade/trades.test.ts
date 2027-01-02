import { monOfWire, toWire, type Trade, type TradeState, type WirePokemon } from '@ss-link/family-pokemon';
import { partyMon, rawPk4 } from '@ss-link/family-pokemon/testing';
import { beforeEach, describe, expect, test } from 'vitest';
import { Trades } from './trades';
import { parseTrade, type TradeMsg } from './wire';

const mon = (species: number, pid = species) =>
  toWire(rawPk4(partyMon({ pid, species, nickname: `N${species}`, level: 30, hp: 50, maxHp: 60, moves: [{ id: 33, pp: 35 }] })));

/** Un juego de mentira: el cambio dura lo que se le diga. */
function fakeGame(species: number[], id: number) {
  const g = {
    team: species.map((s) => mon(s, id * 1000 + s)),
    busy: null as string | null,
    rules: 'hgss',
    phase: 'idle' as TradeState,
    /** Si el juego llega a pararse. */
    holds: true,
    accepts: true,
    deal: null as { slot: number; received: WirePokemon } | null,
    partner: '',
    trades: 0,
    end(state: TradeState = 'done') {
      g.phase = state;
    },
  };
  const game: Trade = {
    status: () => ({ rules: g.rules, format: 'pk4', trainer: { name: `J${id}`, id, female: false }, busy: g.phase === 'idle' ? g.busy : 'ocupado' }),
    party: () => g.team.map((wire, i) => ({ wire, blocked: monOfWire(wire)!.species === 1 ? 'no se puede' : i > 5 ? 'x' : null })),
    refuses: (wire) => (monOfWire(wire)!.species === 2 ? 'no vale' : null),
    prepare(slot, given, received, partner) {
      if (!g.accepts || g.busy || g.team[slot]?.data !== given.data) return false;
      [g.deal, g.partner, g.phase] = [{ slot, received }, partner.name, 'holding'];
      return true;
    },
    go() {
      if (g.phase !== 'held') return false;
      g.team[g.deal!.slot] = g.deal!.received;
      g.trades++;
      g.phase = 'trading';
      return true;
    },
    cancel: () => void (g.phase !== 'trading' && (g.phase = 'idle')),
    state: () => (g.phase === 'holding' && g.holds ? (g.phase = 'held') : g.phase),
  };
  return { g, game };
}

interface Side {
  id: string;
  g: ReturnType<typeof fakeGame>['g'];
  trades: Trades;
  news: string[];
  elsewhere: string | null;
}

let clock = 0;
let queue: { from: string; to: string; msg: TradeMsg }[] = [];
/** Los mensajes que se pierden. */
let lost: (m: { from: string; to: string; msg: TradeMsg }) => boolean = () => false;
let sides: Side[] = [];
/** Los que han salido de la sala: ya no se sabe su nombre. */
const away = new Set<string>();

function player(id: string, species: number[], number: number): Side {
  const { g, game } = fakeGame(species, number);
  const side: Side = { id, g, news: [], elsewhere: null, trades: null as never };
  side.trades = new Trades({
    locale: 'es',
    game,
    name: (x) => (away.has(x) ? '?' : x.toUpperCase()),
    // Como por la red: en JSON, y pasando la validación.
    send: (to, msg) => void queue.push({ from: id, to, msg: JSON.parse(JSON.stringify(msg)) as TradeMsg }),
    elsewhere: () => side.elsewhere,
    tell: (n) => void side.news.push(n),
    now: () => clock,
  });
  return side;
}
function deliver() {
  while (queue.length) {
    const m = queue.shift()!;
    expect(parseTrade(m.msg)).toEqual(m.msg);
    if (!lost(m)) sides.find((s) => s.id === m.to)?.trades.receive(m.from, m.msg);
  }
}
function pass(frames = 1, each = 17) {
  for (let i = 0; i < frames; i++) {
    clock += each;
    for (const s of sides) s.trades.frame();
    deliver();
  }
}
const meet = () => {
  for (const s of sides) s.trades.peers(sides.filter((x) => x !== s).map((x) => ({ id: x.id, game: 'g' })));
  deliver();
  pass();
};
const panel = (s: Side) => s.trades.panel()!;
const choosing = (s: Side) => {
  const p = panel(s);
  if (p?.step !== 'choosing') throw new Error(`no está eligiendo: ${p?.step}`);
  return p;
};
const token = (s: Side) => panel(s).token;
const species = (s: Side) => s.g.team.map((w) => monOfWire(w)!.species);

let [ana, ben, eva]: Side[] = [];
const room = () => {
  [clock, queue, lost] = [1000, [], () => false];
  sides = [ana, ben, eva] = [player('ana', [10, 11], 1), player('ben', [20, 21], 2), player('eva', [30, 31], 3)];
  meet();
};
beforeEach(room);
/** Ana y Ben, eligiendo. */
const start = () => {
  expect(ana.trades.ask('ben')).toBe(true);
  deliver();
  ben.trades.answer(token(ben), true);
  deliver();
};
const choose = (a = 0, b = 1) => {
  ana.trades.choose(token(ana), a);
  ben.trades.choose(token(ben), b);
  deliver();
};
const confirm = () => {
  ana.trades.confirm(token(ana), true);
  deliver();
  ben.trades.confirm(token(ben), true);
  deliver();
};

describe('pedirlo', () => {
  test('se pregunta, y al aceptar los dos eligen', () => {
    expect(ana.trades.reason('ben')).toBeNull();
    ana.trades.ask('ben');
    deliver();
    expect([panel(ana).step, panel(ben).step]).toEqual(['outgoing', 'incoming']);
    expect([panel(ana).peer, panel(ben).peer]).toEqual(['ben', 'ana']);
    expect(ana.trades.reason('eva')).toBe('En un intercambio');
    pass();
    expect(eva.trades.reason('ana')).toBe('ANA: En un intercambio');
    ben.trades.answer(token(ben), true);
    deliver();
    expect([panel(ana).step, panel(ben).step]).toEqual(['choosing', 'choosing']);
  });

  test('no quiere, no contesta, está ocupado o se retira', () => {
    ana.trades.ask('ben');
    deliver();
    ben.trades.answer(token(ben), false);
    deliver();
    expect([ana.trades.open, ben.trades.open, ana.news]).toEqual([false, false, ['BEN no quiere intercambiar ahora']]);

    ana.trades.ask('ben');
    deliver();
    pass(2, 30_000);
    expect([ana.trades.open, ben.trades.open]).toEqual([false, false]);
    expect(ana.news.at(-1)).toBe('BEN no ha contestado al intercambio');

    ben.g.busy = 'En un diálogo'; // aún no se ha anunciado
    ana.trades.ask('ben');
    deliver();
    expect([ana.trades.open, ana.news.at(-1)]).toEqual([false, 'Ahora mismo, BEN no puede intercambiar']);
    ben.g.busy = null;
    pass();

    ana.trades.ask('ben');
    deliver();
    ana.trades.close(token(ana));
    deliver();
    expect(ben.trades.open).toBe(false);
  });

  test('si se lo piden los dos a la vez, empieza sin preguntar', () => {
    ana.trades.ask('ben');
    ben.trades.ask('ana');
    deliver();
    expect([panel(ana).step, panel(ben).step]).toEqual(['choosing', 'choosing']);
    choose();
    confirm();
    pass(3);
    expect([species(ana), species(ben)]).toEqual([
      [21, 11],
      [20, 10],
    ]);
  });

  test('quien pide está libre, aunque aún no haya llegado su aviso', () => {
    ana.g.busy = 'Hablando';
    pass();
    expect(ben.trades.reason('ana')).toBe('ANA: Hablando');
    ana.g.busy = null;
    ana.trades.ask('ben');
    deliver();
    expect(panel(ben).step).toBe('incoming');
  });

  test('por qué no se puede', () => {
    ben.g.rules = 'pt';
    pass();
    expect(ana.trades.reason('ben')).toBe('Su juego no puede intercambiar con el tuyo');
    expect(ana.trades.reason('nadie')).toBe('Su juego no puede intercambiar con el tuyo');
    ana.elsewhere = 'Ocupado con un reto';
    expect(ana.trades.reason('eva')).toBe('Ocupado con un reto');
    expect(ana.trades.ask('eva')).toBe(false);
  });
});

describe('elegir y aceptar', () => {
  beforeEach(start);

  test('cada uno ve lo que ofrece el otro, y al aceptar los dos se hace una sola vez', () => {
    choose();
    expect(choosing(ana)).toMatchObject({ chosen: 0, theirs: { mon: { species: 21 }, refused: null }, confirmed: false, theyConfirmed: false });
    ana.trades.confirm(token(ana), true);
    deliver();
    expect(choosing(ben).theyConfirmed).toBe(true);
    expect([ana.g.phase, ben.g.phase]).toEqual(['idle', 'idle']);
    ben.trades.confirm(token(ben), true);
    deliver();
    pass(100);
    expect([ana.g.trades, ben.g.trades]).toEqual([1, 1]);
    expect([ana.g.partner, ben.g.partner]).toEqual(['J2', 'J1']);
    expect([panel(ana).step, ana.trades.running]).toEqual(['trading', true]);
    expect([species(ana), species(ben)]).toEqual([
      [21, 11],
      [20, 10],
    ]);
  });

  test('cambiar la oferta anula lo aceptado por los dos', () => {
    choose();
    ana.trades.confirm(token(ana), true);
    ben.trades.choose(token(ben), 0); // se cruzan
    deliver();
    expect([choosing(ana).confirmed, choosing(ben).theyConfirmed]).toEqual([false, false]);
    ben.trades.confirm(token(ben), true);
    deliver();
    pass(5);
    expect(ana.g.trades + ben.g.trades).toBe(0);
    ana.trades.confirm(token(ana), true);
    deliver();
    pass(5);
    expect(species(ana)).toEqual([20, 11]);
  });

  test('si el otro cambia o se echa atrás justo cuando el mío se para, se suelta', () => {
    for (const change of [() => ben.trades.confirm(token(ben), false), () => ben.trades.choose(token(ben), choosing(ben).chosen ? 0 : 1)]) {
      choose(0, choosing(ben).chosen ?? 1);
      ben.trades.confirm(token(ben), true);
      deliver();
      ana.trades.confirm(token(ana), true);
      change();
      deliver();
      pass(5);
      expect([panel(ana).step, ana.g.phase, ben.g.phase, ana.g.trades, ben.g.trades]).toEqual(['choosing', 'idle', 'idle', 0, 0]);
    }
  });

  test('un Pokémon que cambia por dentro es otra oferta; si se va del equipo, ninguna', () => {
    choose();
    ana.trades.confirm(token(ana), true);
    deliver();
    const raw = partyMon({ pid: 1010, species: 10, nickname: 'N10', level: 30, hp: 1, maxHp: 60, moves: [{ id: 33, pp: 35 }] });
    ana.g.team[0] = toWire(rawPk4(raw));
    pass(10);
    expect(choosing(ben)).toMatchObject({ theirs: { mon: { hp: 1 } }, theyConfirmed: false });
    expect(choosing(ana)).toMatchObject({ chosen: 0, confirmed: false });
    ana.g.team.reverse();
    pass(10);
    expect([choosing(ana).chosen, choosing(ben).theirs]).toEqual([null, null]);
  });

  test('no se ofrece lo que no se puede dar, ni se acepta lo que no se puede recibir', () => {
    ana.g.team[1] = mon(1);
    ana.trades.choose(token(ana), 1);
    expect(choosing(ana).chosen).toBeNull();
    ben.g.team[0] = mon(2);
    choose(0, 0);
    expect(choosing(ana).theirs?.refused).toBe('no vale');
    ana.trades.confirm(token(ana), true);
    expect(choosing(ana).confirmed).toBe(false);
  });

  test('irse, o que se vaya, lo cierra', () => {
    ana.trades.close(token(ana));
    deliver();
    expect([ben.trades.open, ben.news]).toEqual([false, ['ANA ha dejado el intercambio']]);
    start();
    away.add('ben');
    ana.trades.peers([]);
    away.clear();
    expect([ana.trades.open, ana.news.at(-1)]).toEqual([false, 'BEN ha dejado el intercambio']);
  });

  test('lo de un intento anterior no vale para este', () => {
    const old = token(ana);
    ana.trades.close(old);
    deliver();
    start();
    ana.trades.choose(old, 0);
    ana.trades.close(old);
    expect(choosing(ana).chosen).toBeNull();
  });
});

describe('los dos o ninguno', () => {
  beforeEach(() => {
    start();
    choose();
  });

  test('si un juego no puede prepararse, el otro se suelta', () => {
    ben.g.accepts = false;
    confirm();
    pass(80);
    expect([ana.g.phase, ana.g.trades, ben.g.trades]).toEqual(['idle', 0, 0]);
    expect([panel(ana).step, panel(ben).step]).toEqual(['choosing', 'choosing']);
    expect(ana.news.at(-1)).toContain('No se ha tocado nada');
    ben.g.accepts = true;
    confirm();
    pass(3);
    expect([ana.g.trades, ben.g.trades]).toEqual([1, 1]);
  });

  test('mientras uno no está parado, el otro espera sin hacer nada; ya no se puede salir', () => {
    ben.g.holds = false;
    confirm();
    pass(50);
    expect([ana.g.phase, ana.g.trades]).toEqual(['held', 0]);
    ana.trades.close(token(ana));
    expect(ana.trades.running).toBe(true);
    ben.g.holds = true;
    pass(100);
    expect([ana.g.trades, ben.g.trades]).toEqual([1, 1]);
  });

  test('si se pierde el aviso de que ya ha empezado, al volver a preguntar se entera', () => {
    lost = ({ from, msg }) => from === 'ana' && msg.t === 'prepared';
    confirm();
    pass(20);
    expect([ana.g.trades, ben.g.trades]).toEqual([1, 0]);
    lost = () => false;
    pass(100);
    expect(ben.g.trades).toBe(1);
  });

  test('aunque el primero ya haya acabado y salido', () => {
    lost = ({ from, msg }) => from === 'ana' && msg.t === 'prepared';
    confirm();
    pass(20);
    lost = ({ from }) => from === 'ana';
    ana.g.end();
    pass(2);
    ana.trades.close(token(ana));
    lost = () => false;
    pass(100);
    expect([ana.trades.open, ben.g.trades]).toEqual([false, 1]);
  });

  test('si se va con mi juego parado, se suelta; si ya lo hacía, acaba y se cierra', () => {
    ben.g.holds = false;
    confirm();
    pass(5);
    ana.trades.peers([]);
    expect([ana.g.phase, ana.trades.open]).toEqual(['idle', false]);
    meet();
    ben.trades.peers([]);
    meet();
    ben.g.holds = true;
    [ben.g.phase, ana.g.phase] = ['idle', 'idle'];
    start();
    choose();
    confirm();
    pass(3);
    ana.trades.peers([]);
    pass(3);
    expect(panel(ana).step).toBe('trading');
    ana.g.end();
    pass();
    expect([ana.trades.open, ana.g.phase]).toEqual([false, 'idle']);
  });

  test('justo antes de dejar de esperar ya no dice que está parado: el otro empezaría solo', () => {
    ben.g.holds = false;
    confirm();
    pass(55, 1000);
    ben.g.holds = true;
    lost = ({ from }) => from === 'ben'; // ana no se entera de que ben ya está parado
    pass(8, 1000);
    expect([ana.g.trades, ben.g.trades]).toEqual([0, 0]);
  });

  // Lo que viaja de un sí retirado no puede valer para el siguiente, aunque sean los mismos dos Pokémon.
  test.each([50, 100, 150, 300])('con %i ms de camino, retirar el sí y repetirlo en seguida nunca deja solo a uno', (delay) => {
    const travelling: { at: number; m: (typeof queue)[number] }[] = [];
    const run = (ms: number) => {
      for (let i = 0; i < ms; i += 10) {
        clock += 10;
        for (const s of [ana, ben]) s.trades.frame();
        travelling.push(...queue.splice(0).map((m) => ({ at: clock + delay, m })));
        while (travelling[0]?.at <= clock) {
          const { m } = travelling.shift()!;
          sides.find((s) => s.id === m.to)!.trades.receive(m.from, m.msg);
        }
      }
    };
    const press = (s: Side, on: boolean) => s.trades.open && s.trades.confirm(token(s), on);
    for (let when = 0; when <= 1200; when += 20) {
      room();
      start();
      choose();
      travelling.length = 0;
      const steps = [
        [0, () => press(ben, true)],
        [600, () => press(ben, false)],
        [700, () => press(ben, true)],
        [when, () => press(ana, true)],
      ] as const;
      for (let t = 0; t < 3000; t += 10) {
        for (const [at, act] of steps) if (at === t) act();
        run(10);
      }
      expect([when, ana.g.trades]).toEqual([when, ben.g.trades]);
    }
  });

  test('si el juego del otro nunca se para, no se espera para siempre', () => {
    ben.g.holds = false;
    confirm();
    pass(70, 1000);
    expect([ana.g.trades, ana.g.phase, ben.g.phase]).toEqual([0, 'idle', 'idle']);
  });
});

describe('al acabar', () => {
  beforeEach(() => {
    start();
    choose();
    confirm();
    pass(3);
  });

  test('se puede hacer otro; quien acaba antes elige mientras el otro termina', () => {
    ana.g.end();
    pass(2);
    expect(choosing(ana)).toMatchObject({ chosen: null, theirs: null, waiting: true });
    ana.trades.choose(token(ana), 1);
    ana.trades.confirm(token(ana), true); // aún no hay nada que aceptar
    deliver();
    expect(choosing(ana).confirmed).toBe(false);
    ben.g.end();
    pass(2);
    expect(choosing(ben).theirs?.mon.species).toBe(11);
    ben.trades.choose(token(ben), 0);
    deliver();
    confirm();
    pass(3);
    expect([species(ana), species(ben)]).toEqual([
      [21, 20],
      [11, 10],
    ]);
  });

  test('sin guardar lo avisa y sigue; interrumpido, se cierra', () => {
    ana.g.end('unsaved');
    ben.g.end('failed');
    pass(2);
    expect(ana.news.some((n) => n.includes('no ha podido guardar'))).toBe(true);
    expect(ben.news.at(-1)).toContain('se ha interrumpido');
    expect([ana.trades.open, ben.trades.open]).toEqual([false, false]);
  });
});

describe('lo que llega por la sala', () => {
  const route = { v: 1, source: 'a', target: 'b', owner: 'a', n: 1 };
  test.each([
    null,
    { ...route, v: 2, t: 'ask' },
    { ...route, t: 'otra' },
    { ...route, t: 'ask', owner: 'b' },
    { ...route, t: 'accept', owner: 'c' },
    { ...route, t: 'accept', n: 0 },
    { ...route, t: 'accept', target: 'a' },
    { ...route, t: 'offer', round: 1, rev: 1, mon: { protocol: 1, format: 'pk4', data: 'AAAA' } },
    { ...route, t: 'offer', round: 1, rev: -1, mon: null },
    { ...route, t: 'confirm', round: 1, mine: 1 },
    { ...route, t: 'prepared', round: 1, mine: 1, yours: 1.5, go: true },
    { v: 1, t: 'ready', source: 'a', you: 'ben', revision: 1, lang: 'es', status: { rules: 'hgss', format: 'pk4', trainer: { name: 1 }, busy: null } },
    { v: 1, t: 'ready', source: 'a', you: 'ben', revision: 1, lang: 'es', status: { rules: 'hgss', format: 'pk4', trainer: null, busy: 'x'.repeat(81) } },
  ])('no vale: %j', (msg) => expect(parseTrade(msg)).toBeNull());

  test('de otro jugador, o de un intento que ya no existe, no cambia nada', () => {
    start();
    choose();
    const before = JSON.stringify(panel(ana));
    eva.trades.receive('ana', {});
    ana.trades.receive('eva', { ...route, t: 'cancel' });
    ana.trades.receive('desconocido', { ...route, t: 'cancel' });
    expect(JSON.stringify(panel(ana))).toBe(before);
  });
});
