import { unavailable } from '@ss-link/core';
import type { DuoSettings, DuoBattle, DuoChallenge, DuoMove, DuoOutcome, DuoPacket, DuoPhase } from '@ss-link/family-pokemon';
import { beforeEach, describe, expect, test } from 'vitest';
import { DuoBattles, INVITE_MS, LOST_MS, WILD_ANSWER_MS } from './battles';
import type { BattleMsg } from './wire';

const ROQUE: DuoChallenge = { trainers: [51], names: ['Roque'], scene: 0x0207, intro: { transition: 9, music: 1116 } };
const won: DuoOutcome = { result: 'won', ...ROQUE, prize: 144, levels: [{ name: 'BAYLEEF', level: 17 }] };

/** El juego de uno de los dos: apunta lo que se le pide y lo que le llega. */
class FakeDuel implements DuoBattle {
  now: DuoPhase = 'idle';
  waiting: DuoChallenge | null = null;
  can = true;
  why = 'Esta versión del juego no permite los combates en pareja';
  /** El juego ha dado por ido al otro. */
  gave = false;
  expecting = false;
  expectingWild = false;
  /** Si puede unirse ya a unos salvajes. */
  free = true;
  // Como el motor: mientras retiene un combate, el mapa no está libre.
  wildReady = () => this.free && this.now === 'idle' && !this.dropping;
  /** Lo anulado sigue en el mapa hasta el siguiente fotograma del juego. */
  private dropping = false;
  drop = () => ((this.dropping = true), this.go('anula', 'idle'));
  log: string[] = [];
  got: string[] = [];
  out: DuoPacket[] = [];
  ended: DuoOutcome | null = null;
  learning: DuoMove[] = [];
  available = () => (this.can ? (true as const) : unavailable(this.why));
  alone = () => this.gave;
  expect = (on: boolean, wild = false) => void ((this.expecting = on), (this.expectingWild = wild));
  phase = () => this.now;
  challenge = () => this.waiting;
  private go = (what: string, phase: DuoPhase) => {
    this.log.push(what);
    this.waiting = null;
    this.now = phase;
  };
  fightAlone = () => this.go('a solas', 'idle');
  options?: DuoSettings;
  level?: number;
  fighterLevel = () => 17;
  /** Los últimos ajustes a solas recibidos (undefined: nunca se han dado). */
  solo?: DuoSettings | null;
  soloSettings?: (settings: DuoSettings | null) => void = (settings) => void (this.solo = settings);
  fightTogether = (settings?: DuoSettings, level?: number) => {
    this.options = settings;
    this.level = level;
    this.go('juntos', 'fighting');
  };
  joined: DuoChallenge | null = null;
  join = (c: DuoChallenge) => ((this.joined = c), this.go('se une', 'joining'));
  /** Sin ella, como un motor que no sabe ser el compañero retenido. */
  fightBeside?: (lead: DuoChallenge) => void = (c) => ((this.joined = c), this.go('a su lado', 'joining'));
  /** Sin ella, como un motor que no sabe qué le queda por delante. */
  ahead?: () => string[];
  cancel = () => this.go('deja de esperar', 'idle');
  /** Sin él, como un motor que al irse el otro vuelve a antes del combate. */
  standIn = true;
  partnerGone = () => {
    this.log.push('se ha ido');
    this.gave = this.standIn;
  };
  exchange = (received: readonly DuoPacket[]) => {
    this.dropping = false;
    this.got.push(...received.map((p) => `${p.from}:${p.data[0]}`));
    return this.out.splice(0);
  };
  outcome = () => {
    const o = this.ended;
    this.ended = null;
    return o;
  };
  moves = () => this.learning;
  learn = (pid: number, move: number, instead: number | null) => {
    this.log.push(`aprende ${pid} ${move} ${instead}`);
    this.learning = this.learning.filter((m) => m.move !== move);
  };
  challenged(challenge: DuoChallenge = ROQUE) {
    this.now = 'challenged';
    this.waiting = challenge;
  }
  says(from: number, ...values: number[]) {
    this.out.push(...values.map((v) => ({ from, type: 23, data: Uint8Array.of(v) })));
  }
  finish(outcome: DuoOutcome) {
    this.now = 'idle';
    this.ended = outcome;
  }
}

let now = 0;
/** La sala: lo que sale de uno le llega al otro en el fotograma siguiente. Al cortarse, se pierde, y se vuelve con otro id. */
class Room {
  connected = true;
  ids = { ana: 'a1', samuel: 's1' };
  mail: { to: 'ana' | 'samuel'; msg: BattleMsg }[] = [];
  readonly ana: Side;
  readonly samuel: Side;
  constructor() {
    this.ana = new Side(this, 'ana', 'samuel', 'Samuel');
    this.samuel = new Side(this, 'samuel', 'ana', 'Ana');
  }
  run(ms: number) {
    for (const end = now + ms; now < end; now += 16) {
      for (const { to, msg } of this.mail.splice(0))
        if (this.connected) this[to].battles.receive(this.ids[to === 'ana' ? 'samuel' : 'ana'], JSON.parse(JSON.stringify(msg)));
      for (const side of [this.ana, this.samuel]) if (side.open) side.battles.frame();
    }
  }
  back() {
    this.connected = true;
    this.ids = { ana: `${this.ids.ana}x`, samuel: `${this.ids.samuel}x` };
  }
}
class Side {
  duel = new FakeDuel();
  always = false;
  joinWild = true;
  near = true;
  reserved = false;
  solo: DuoSettings | null = null;
  news: string[] = [];
  open = true;
  battles: DuoBattles;
  constructor(room: Room, me: 'ana' | 'samuel', other: 'ana' | 'samuel', name: string) {
    this.battles = new DuoBattles({
      locale: 'es',
      duel: () => this.duel,
      settings: () => ({ difficulty: 'Hard', trainers: 0, bosses: null }),
      partner: () => (room.connected ? { id: room.ids[other], name } : null),
      send: (_to, msg) => void (room.connected && room.mail.push({ to: me === 'ana' ? 'samuel' : 'ana', msg })),
      always: { get: () => this.always, set: (on) => (this.always = on) },
      joinWild: { get: () => this.joinWild, set: (on) => (this.joinWild = on) },
      near: () => this.near,
      reserved: () => this.reserved,
      solo: () => this.solo,
      tell: (text) => void this.news.push(text),
      now: () => now,
    });
  }
}

let room: Room;
let ana: Side;
let samuel: Side;
beforeEach(() => {
  now = 100_000;
  room = new Room();
  ({ ana, samuel } = room);
  room.run(100);
});
/** A Ana la reta Roque y Samuel se une. */
const together = () => {
  ana.duel.challenged();
  room.run(100);
  samuel.battles.answer(true, false);
  samuel.duel.now = 'fighting';
  room.run(100);
};

describe('preguntar', () => {
  test('los combates solo esperan si hay una pareja que pueda luchar', () => {
    expect(ana.duel.expecting).toBe(true);
    samuel.duel.can = false;
    room.run(1200);
    expect(ana.duel.expecting).toBe(false);
    samuel.duel.can = true;
    room.run(1200);
    room.connected = false;
    room.run(100);
    expect(ana.duel.expecting).toBe(false);
  });

  test('al retado le sale la espera, y a su pareja la pregunta', () => {
    ana.duel.challenged();
    room.run(100);
    expect(ana.battles.panel()).toEqual({ state: 'waiting', coming: false });
    expect(samuel.battles.panel()).toEqual({ state: 'asked', names: ['Roque'] });
  });

  test('el combate no empieza hasta que el compañero está preparado en su mapa', () => {
    ana.duel.challenged();
    room.run(100);
    samuel.battles.answer(true, false);
    room.run(5000);
    expect(samuel.duel.log).toEqual(['se une']);
    expect(samuel.duel.joined).toEqual(ROQUE); // con el escenario, la entrada y la música del combate de Ana
    expect(ana.battles.panel()).toEqual({ state: 'waiting', coming: true });
    expect(ana.duel.log).toEqual([]);
    samuel.duel.now = 'fighting';
    room.run(100);
    expect(ana.duel.log).toEqual(['juntos']);
    expect([ana.battles.panel(), samuel.battles.panel()]).toEqual([null, null]);
  });

  test('si dice que no, pelea a solas', () => {
    ana.duel.challenged();
    room.run(100);
    samuel.battles.answer(false, true);
    room.run(100);
    expect([ana.duel.log, samuel.duel.log, samuel.always]).toEqual([['a solas'], [], false]);
  });

  test('si no contesta en un minuto, pelea a solas y la pregunta se quita', () => {
    ana.duel.challenged();
    room.run(INVITE_MS + 200);
    expect(ana.duel.log).toEqual(['a solas']);
    expect(samuel.battles.panel()).toBeNull();
  });

  test('si el retado no quiere esperar, la pregunta se quita', () => {
    ana.duel.challenged();
    room.run(100);
    ana.battles.alone();
    room.run(100);
    expect([ana.duel.log, samuel.battles.panel()]).toEqual([['a solas'], null]);
  });

  test('si se arrepiente cuando el otro ya venía, el otro deja de esperar', () => {
    ana.duel.challenged();
    room.run(100);
    samuel.battles.answer(true, false);
    room.run(100);
    ana.battles.alone();
    room.run(100);
    expect([ana.duel.log, samuel.duel.log]).toEqual([['a solas'], ['se une', 'deja de esperar']]);
  });

  test('si el mapa del otro no queda libre a tiempo, pelea a solas', () => {
    ana.duel.challenged();
    room.run(100);
    samuel.battles.answer(true, false);
    room.run(100);
    samuel.duel.now = 'idle'; // el motor se rinde
    room.run(100);
    expect(ana.duel.log).toEqual(['a solas']);
  });

  test('si se va mientras se le espera, pelea a solas', () => {
    ana.duel.challenged();
    room.run(100);
    room.connected = false;
    room.run(100);
    expect([ana.duel.log, samuel.battles.panel()]).toEqual([['a solas'], null]);
  });

  test('«unirme siempre» se recuerda, y la próxima vez no pregunta', () => {
    ana.duel.challenged();
    room.run(100);
    samuel.battles.answer(true, true);
    expect(samuel.always).toBe(true);
    ana.battles.alone();
    room.run(100);
    samuel.duel.log = [];
    ana.duel.challenged();
    room.run(100);
    expect([samuel.duel.log, samuel.battles.panel()]).toEqual([['se une'], null]);
  });

  test('si los retan a los dos a la vez, cada uno pelea el suyo', () => {
    ana.duel.challenged();
    samuel.duel.challenged();
    room.run(300);
    expect([ana.duel.log, samuel.duel.log]).toEqual([['a solas'], ['a solas']]);
  });
});

describe('el combate', () => {
  beforeEach(together);

  test('los dos juegos reciben lo de los dos en el mismo orden', () => {
    for (let i = 0; i < 20; i++) {
      ana.duel.says(0, i);
      samuel.duel.says(1, 100 + i);
      room.run(48);
    }
    room.run(1000);
    expect(ana.duel.got).toHaveLength(40);
    expect(samuel.duel.got).toEqual(ana.duel.got);
    expect(ana.duel.got.filter((p) => p.startsWith('1'))).toEqual(Array.from({ length: 20 }, (_, i) => `1:${100 + i}`));
  });

  test('un corte corto solo es una espera: no se pierde ni se repite nada', () => {
    ana.duel.says(0, 1);
    room.run(300);
    room.connected = false;
    ana.duel.says(0, 2);
    samuel.duel.says(1, 3);
    room.run(LOST_MS - 5000);
    room.back();
    room.run(1000);
    expect([...ana.duel.got].sort()).toEqual(['0:1', '0:2', '1:3']);
    expect(samuel.duel.got).toEqual(ana.duel.got);
    expect(ana.duel.log).toEqual(['juntos']);
  });

  test('si el compañero no vuelve, el retado sigue, una vez recibido lo que ya había llegado', () => {
    room.connected = false;
    room.run(LOST_MS + 100);
    expect(ana.duel.log).toEqual(['juntos', 'se ha ido']);
    expect(ana.news.at(-1)).toBe('Samuel se ha ido: el juego elige por sus Pokémon hasta que acabe el combate.');
    ana.duel.finish(won);
    room.run(100);
    expect(ana.news.at(-1)).toContain('Roque');
  });

  test('en un juego que no sigue sin él, el retado vuelve a antes del combate, y se le dice', () => {
    ana.duel.standIn = false;
    room.connected = false;
    room.run(LOST_MS + 100);
    expect(ana.news.at(-1)).toBe('Samuel se ha ido: peleas a solas contra Roque.');
  });

  test('si el que no vuelve es el retado, el combate del compañero no cuenta', () => {
    room.connected = false;
    room.run(LOST_MS + 100);
    expect(samuel.duel.log).toEqual(['se une', 'se ha ido']);
    expect(samuel.news.at(-1)).toContain('no cuenta');
  });

  test('si el otro ha vuelto a abrir la app, ya no está en este combate', () => {
    samuel.battles = new Side(room, 'samuel', 'ana', 'Ana').battles;
    room.run(200);
    expect(ana.duel.log).toEqual(['juntos', 'se ha ido']);
  });

  test('si el juego de uno se sale (carga un estado), el otro se entera', () => {
    samuel.duel.finish({ ...won, result: 'void' });
    room.run(100);
    expect(ana.duel.log).toEqual(['juntos', 'se ha ido']);
  });

  test('si el juego del retado da por ido al compañero, se le avisa y ya no se le pasa nada', () => {
    ana.duel.gave = true;
    room.run(100);
    expect(samuel.duel.log).toEqual(['se une', 'se ha ido']);
    samuel.duel.says(1, 9);
    room.run(500);
    expect(ana.duel.got).not.toContain('1:9');
    expect(ana.news.at(-1)).toContain('Samuel se ha ido');
  });

  test('si el juego manda algo que no cabe en la sala, el combate no puede seguir: se da al otro por ido', () => {
    ana.duel.out.push({ from: 0, type: 27, data: new Uint8Array(2000) });
    room.run(100);
    expect(ana.duel.log).toEqual(['juntos', 'se ha ido']);
    expect(samuel.duel.log).toEqual(['se une', 'se ha ido']);
  });

  test('al acabar lo cuenta, y el retado sigue pasando los paquetes hasta que el otro también acaba', () => {
    ana.duel.says(0, 7);
    ana.duel.finish(won);
    room.run(50);
    samuel.duel.says(1, 8);
    room.run(500);
    expect(samuel.duel.got).toEqual(['0:7', '1:8']);
    expect(ana.duel.expecting).toBe(false);
    samuel.duel.finish({ ...won, levels: [] });
    room.run(200);
    expect(ana.news).toEqual(['¡Habéis vencido a Roque! Ganas 144 Pokécuartos. BAYLEEF sube al nivel 17. Guarda la partida para conservarlo.']);
    expect(samuel.news).toEqual(['¡Habéis vencido a Roque! Ganas 144 Pokécuartos. Guarda la partida para conservarlo.']);
    expect([ana.duel.expecting, ana.duel.log]).toEqual([true, ['juntos']]);
  });

  test('al acabar cuenta la experiencia que ha ganado cada Pokémon de esta partida, con quien sube de nivel', () => {
    const exp = [
      { name: 'BAYLEEF', exp: 320, level: 17 },
      { name: 'PIDGEY', exp: 160 },
    ];
    ana.duel.finish({ ...won, exp });
    room.run(50);
    samuel.duel.finish({ ...won, levels: [], exp: [] });
    room.run(200);
    expect(ana.news).toEqual([
      '¡Habéis vencido a Roque! Ganas 144 Pokécuartos. BAYLEEF gana 320 puntos de experiencia y sube al nivel 17. PIDGEY gana 160 puntos de experiencia. Guarda la partida para conservarlo.',
    ]);
    expect(samuel.news).toEqual(['¡Habéis vencido a Roque! Ganas 144 Pokécuartos. Guarda la partida para conservarlo.']);
  });

  test('con dos Pokémon del mismo nombre, la subida de nivel va con el que la tuvo', () => {
    ana.duel.finish({
      ...won,
      levels: [{ name: 'RATTATA', level: 9 }],
      exp: [
        { name: 'RATTATA', exp: 300 },
        { name: 'RATTATA', exp: 40, level: 9 },
      ],
    });
    room.run(200);
    expect(ana.news).toEqual([
      '¡Habéis vencido a Roque! Ganas 144 Pokécuartos. RATTATA gana 300 puntos de experiencia. RATTATA gana 40 puntos de experiencia y sube al nivel 9. Guarda la partida para conservarlo.',
    ]);
  });

  test('sin la experiencia de cada uno (otro motor), al perder cuenta solo quién sube de nivel', () => {
    ana.duel.finish({ ...won, result: 'lost', prize: 0 });
    room.run(200);
    expect(ana.news).toEqual(['Habéis perdido contra Roque. BAYLEEF sube al nivel 17.']);
  });

  test('al perder también cuenta la experiencia que se ha ganado', () => {
    ana.duel.finish({ ...won, result: 'lost', prize: 0, levels: [], exp: [{ name: 'BAYLEEF', exp: 50 }] });
    room.run(200);
    expect(ana.news).toEqual(['Habéis perdido contra Roque. BAYLEEF gana 50 puntos de experiencia.']);
  });

  test('un compañero no puede hacerse pasar por el retado', () => {
    samuel.duel.says(0, 66);
    samuel.duel.says(1, 5);
    room.run(300);
    expect(ana.duel.got).toEqual(['1:5']);
  });
});

test('un movimiento sin hueco se pregunta, y la respuesta va al juego', () => {
  ana.duel.learning = [{ pid: 9, name: 'BAYLEEF', move: 115, knows: [33, 235, 75, 77] }];
  room.run(50);
  expect(ana.battles.panel()).toEqual({ state: 'move', pokemon: 'BAYLEEF', move: 115, knows: [33, 235, 75, 77] });
  ana.battles.learn(1);
  expect([ana.duel.log, ana.battles.panel()]).toEqual([['aprende 9 115 1'], null]);
});

test('sin un juego que lo permita no se manda nada', () => {
  const sent: BattleMsg[] = [];
  const battles = new DuoBattles({
    locale: 'es',
    duel: () => null,
    settings: () => ({ difficulty: 'Normal', trainers: null, bosses: null }),
    partner: () => ({ id: 'x', name: 'X' }),
    send: (_to, m) => void sent.push(m),
    always: { get: () => false, set: () => {} },
    tell: () => {},
  });
  battles.frame();
  battles.receive('x', { v: 1, t: 'invite', battle: 'ab', trainers: [1], names: [] });
  expect(sent).toEqual([]);
});

test('al volver tras un corte, si su aviso se pierde porque aún no la reconoce como pareja, lo vuelve a mandar', () => {
  room.connected = false;
  room.run(2000);
  room.back();
  // Ana ya ve a Samuel, pero Samuel tarda en ver a Ana: lo que ella manda mientras se pierde.
  room.run(16);
  room.mail = room.mail.filter((m) => m.to !== 'samuel');
  room.run(500);
  samuel.duel.challenged();
  room.run(100);
  expect(ana.battles.panel()).toEqual({ state: 'asked', names: ['Roque'] });
});

describe('por qué no hay combates en pareja', () => {
  test('el propio motivo, y el de la pareja, que llega con su aviso', () => {
    expect([ana.battles.reason(), samuel.battles.reason()]).toEqual([null, null]);
    samuel.duel.can = false;
    room.run(1200);
    expect(samuel.battles.reason()).toBe('Esta versión del juego no permite los combates en pareja');
    expect(ana.battles.reason()).toBe('Samuel: Esta versión del juego no permite los combates en pareja');
  });

  test('estar en otro combate no es un motivo que enseñar, pero mientras no se le pregunta', () => {
    samuel.duel.now = 'busy';
    room.run(1200);
    expect([ana.battles.reason(), ana.duel.expecting]).toEqual([null, false]);
    ana.duel.challenged();
    room.run(100);
    expect(ana.duel.log).toEqual(['a solas']);
  });
});

test('al empezar se pasan los ajustes y el máximo de los participantes del compañero', () => {
  together();
  expect(ana.duel.options).toEqual({ difficulty: 'Hard', trainers: 0, bosses: null });
  expect(ana.duel.level).toBe(17);
});

describe('salvajes en pareja (ADR 0050)', () => {
  const WILD: DuoChallenge = { trainers: [], names: [], scene: 0x0200, wild: { species: [19, 16], transition: 0, music: 1116 } };

  test('los encuentros de andar solo esperan si la pareja puede unirse ya y está cerca', () => {
    room.run(1200);
    expect(ana.duel.expectingWild).toBe(true);
    samuel.near = false;
    samuel.duel.free = false;
    room.run(1200);
    expect(ana.duel.expectingWild).toBe(false);
    samuel.duel.free = true;
    ana.near = false;
    room.run(1200);
    expect(ana.duel.expectingWild).toBe(false);
    ana.near = true;
    samuel.joinWild = false;
    room.run(1200);
    expect(ana.duel.expectingWild).toBe(false);
  });

  test('la pareja entra sola, sin que nadie le pregunte', () => {
    room.run(1200);
    ana.duel.challenged(WILD);
    room.run(100);
    expect(samuel.duel.joined).toEqual(WILD);
    expect([ana.battles.panel(), samuel.battles.panel()]).toEqual([null, null]);
    samuel.duel.now = 'fighting';
    room.run(100);
    expect(ana.duel.log).toEqual(['juntos']);
  });

  test('con su casilla apagada contesta que no, y el otro lucha a solas', () => {
    samuel.joinWild = false;
    room.run(1200);
    ana.duel.challenged(WILD);
    room.run(100);
    expect([ana.duel.log, samuel.duel.joined]).toEqual([['a solas'], null]);
  });

  test('si ya ha dicho que sí, se le espera aunque tarde en prepararse', () => {
    room.run(1200);
    ana.duel.challenged(WILD);
    room.run(100);
    expect(samuel.duel.joined).toEqual(WILD);
    room.run(WILD_ANSWER_MS + 1000);
    expect(ana.duel.log).toEqual([]);
    samuel.duel.now = 'fighting';
    room.run(100);
    expect(ana.duel.log).toEqual(['juntos']);
  });

  test('si no contesta enseguida, a solas', () => {
    room.run(1200);
    room.connected = false;
    ana.duel.challenged(WILD);
    room.run(WILD_ANSWER_MS + 100);
    expect(ana.duel.log).toEqual(['a solas']);
  });

  test('al acabar, cuenta lo que ha capturado', () => {
    room.run(1200);
    ana.duel.challenged(WILD);
    room.run(100);
    samuel.duel.now = 'fighting';
    room.run(100);
    ana.duel.finish({ result: 'won', trainers: [], names: [], prize: 0, levels: [], caught: ['RATTATA'] });
    room.run(100);
    expect(ana.news).toEqual(['Has capturado a RATTATA. Guarda la partida para conservarlo.']);
  });

  test('con unos salvajes, cuenta la experiencia aunque no haya capturado nada', () => {
    room.run(1200);
    ana.duel.challenged(WILD);
    room.run(100);
    samuel.duel.now = 'fighting';
    room.run(100);
    ana.duel.finish({ result: 'won', trainers: [], names: [], prize: 0, levels: [], exp: [{ name: 'CYNDAQUIL', exp: 52 }] });
    room.run(100);
    expect(ana.news).toEqual(['CYNDAQUIL gana 52 puntos de experiencia. Guarda la partida para conservarlo.']);
  });

  test('si los dos encuentran salvajes a la vez, vale uno y el otro anula los suyos y entra', () => {
    room.run(1200);
    ana.duel.challenged(WILD);
    samuel.duel.challenged(WILD);
    room.run(200);
    const dropped = [ana, samuel].filter((s) => s.duel.log.includes('anula'));
    expect(dropped).toHaveLength(1);
    expect(dropped[0].duel.joined).toEqual(WILD);
  });
});

describe('los dos ante el mismo miembro de la Liga (ADR 0057)', () => {
  const mento = (cleared = false): DuoChallenge => ({ trainers: [245], names: ['Mento'], seat: 'league-will', ...(cleared ? { cleared } : {}) });
  /** Entra en el combate de la pareja como compañero retenido, y su juego queda listo. */
  const ready = (side: Side) => {
    side.duel.now = 'fighting';
    room.run(100);
  };

  test('si el segundo llega ante el mismo miembro, entra sin preguntar en el combate del primero', () => {
    ana.duel.challenged(mento());
    room.run(100);
    samuel.duel.challenged(mento());
    room.run(100);
    expect(samuel.duel.log).toEqual(['a su lado']);
    expect(samuel.duel.joined).toEqual(mento());
    expect(samuel.battles.panel()).toBeNull();
    ready(samuel);
    expect(ana.duel.log).toEqual(['juntos']);
  });

  test('mientras la pareja espera ante un miembro de la Liga, los combates siguen esperando, para poder entrar a su lado', () => {
    ana.duel.challenged(mento());
    room.run(100);
    expect([samuel.duel.expecting, samuel.duel.expectingWild]).toEqual([true, false]);
  });

  test('mientras la pareja espera a otro entrenador, no', () => {
    ana.duel.challenged();
    room.run(100);
    expect(samuel.duel.expecting).toBe(false);
  });

  test('un juego que no sabe ser el compañero retenido no hace esperar a sus combates mientras la pareja espera', () => {
    samuel.duel.fightBeside = undefined;
    ana.duel.challenged(mento());
    room.run(100);
    expect(samuel.duel.expecting).toBe(false);
  });

  test('si la invitación llega justo cuando a este lo acaban de retar, entra a su lado igual', () => {
    ana.duel.challenged(mento());
    ana.battles.frame(); // la invitación sale
    samuel.duel.challenged(mento()); // y llega antes del siguiente fotograma de Samuel
    room.run(100);
    expect([ana.duel.log, samuel.duel.log]).toEqual([[], ['a su lado']]);
    ready(samuel);
    expect(ana.duel.log).toEqual(['juntos']);
  });

  test('ante otro miembro, cada uno pelea el suyo', () => {
    ana.duel.challenged(mento());
    room.run(100);
    samuel.duel.challenged({ trainers: [247], names: ['Koga'], seat: 'league-koga' });
    room.run(300);
    expect([ana.duel.log, samuel.duel.log]).toEqual([['a solas'], ['a solas']]);
  });

  test('decide quien aún no ha ganado la Liga, aunque llegue el segundo', () => {
    ana.duel.challenged(mento(true));
    room.run(100);
    samuel.duel.challenged(mento());
    room.run(200);
    expect(ana.duel.log).toEqual(['a su lado']);
    expect(ana.duel.joined).toEqual(mento());
    ready(ana);
    expect(samuel.duel.log).toEqual(['juntos']);
  });

  test('si le tocaba decidir pero acaba peleando a solas, contesta que no a la pareja, que no se queda esperando', () => {
    ana.duel.challenged(mento(true));
    room.run(100);
    ana.duel.can = false; // la pareja deja de poder luchar justo entonces
    room.run(1200);
    samuel.duel.challenged(mento());
    room.run(200);
    expect([samuel.duel.log, ana.duel.log]).toEqual([['a solas'], ['a solas']]);
  });

  test('si la han ganado los dos, decide el que llegó primero', () => {
    ana.duel.challenged(mento(true));
    room.run(100);
    samuel.duel.challenged(mento(true));
    room.run(100);
    expect(samuel.duel.log).toEqual(['a su lado']);
    ready(samuel);
    expect(ana.duel.log).toEqual(['juntos']);
  });

  test.each([
    ['ninguno la ha ganado', false, false],
    ['los dos la han ganado', true, true],
  ])('si los retan a la vez y %s, uno decide y el otro entra a su lado', (_what, a, b) => {
    ana.duel.challenged(mento(a));
    samuel.duel.challenged(mento(b));
    room.run(200);
    const [leader, beside] = ana.duel.log[0] === 'a su lado' ? [samuel, ana] : [ana, samuel];
    expect([leader.duel.log, beside.duel.log]).toEqual([[], ['a su lado']]);
    ready(beside);
    expect([leader.duel.log, beside.duel.log]).toEqual([['juntos'], ['a su lado']]);
  });

  test('si los retan a la vez, decide quien no la ha ganado', () => {
    ana.duel.challenged(mento(true));
    samuel.duel.challenged(mento());
    room.run(200);
    expect([ana.duel.log, samuel.duel.log]).toEqual([['a su lado'], []]);
    ready(ana);
    expect(samuel.duel.log).toEqual(['juntos']);
  });

  test('si el que decide se va antes de empezar, el compañero retenido deja de esperar', () => {
    ana.duel.challenged(mento());
    room.run(100);
    samuel.duel.challenged(mento());
    room.run(100);
    room.connected = false;
    room.run(100);
    expect(samuel.duel.log).toEqual(['a su lado', 'deja de esperar']);
  });

  test('si el que decide se va a mitad, el compañero retenido sabe que pelea a solas', () => {
    ana.duel.challenged(mento());
    room.run(100);
    samuel.duel.challenged(mento());
    room.run(100);
    ready(samuel);
    room.connected = false;
    room.run(LOST_MS + 100);
    expect(samuel.duel.log).toEqual(['a su lado', 'se ha ido']);
    expect(samuel.news.at(-1)).toBe('Ana se ha ido: peleas a solas contra Mento.');
  });

  test('quien se une desde el mapa al combate de un miembro de la Liga sigue donde estaba si el otro se va', () => {
    ana.duel.challenged(mento());
    room.run(100);
    samuel.battles.answer(true, false);
    samuel.duel.now = 'fighting';
    room.run(100);
    room.connected = false;
    room.run(LOST_MS + 100);
    expect(samuel.news.at(-1)).toBe('Ana se ha ido: el combate no cuenta, y sigues donde estabas.');
  });

  test('un juego que no sabe ser el compañero retenido pelea el suyo, y la pareja también', () => {
    samuel.duel.fightBeside = undefined;
    ana.duel.challenged(mento());
    room.run(100);
    samuel.duel.challenged(mento());
    room.run(300);
    expect([ana.duel.log, samuel.duel.log]).toEqual([['a solas'], ['a solas']]);
  });

  test('una invitación sin miembro (de una app anterior) es como hoy', () => {
    ana.duel.challenged({ trainers: [245], names: ['Mento'] });
    room.run(100);
    samuel.duel.challenged(mento());
    room.run(300);
    expect([ana.duel.log, samuel.duel.log]).toEqual([['a solas'], ['a solas']]);
  });

  test('la invitación lleva el miembro y si se ha ganado la Liga', () => {
    const sent: BattleMsg[] = [];
    const battles = new DuoBattles({
      locale: 'es',
      duel: () => ana.duel,
      settings: () => ({ difficulty: 'Normal', trainers: null, bosses: null }),
      partner: () => ({ id: 's1', name: 'Samuel' }),
      send: (_to, msg) => void sent.push(msg),
      always: { get: () => false, set: () => {} },
      tell: () => {},
      now: () => now,
    });
    battles.receive('s1', { v: 1, t: 'ready', able: true, battle: null });
    ana.duel.challenged(mento(true));
    battles.frame();
    expect(sent.find((m) => m.t === 'invite')).toMatchObject({ seat: 'league-will', cleared: true });
  });
});

describe('esperar a la pareja que viene por la Liga y unirse desde fuera (ADR 0057)', () => {
  const koga: DuoChallenge = { trainers: [247], names: ['Koga'], seat: 'league-koga' };
  const mento: DuoChallenge = { trainers: [245], names: ['Mento'], seat: 'league-will' };
  /** A Samuel aún le quedan estos miembros de la Liga. */
  const behind = (...seats: string[]) => {
    samuel.duel.ahead = () => seats;
    room.run(1100); // lo mira cada segundo, y se lo cuenta a la pareja
  };

  test('cuenta a la pareja los miembros que le quedan, y nada si no le queda ninguno', () => {
    const sent: BattleMsg[] = [];
    const battles = new DuoBattles({
      locale: 'es',
      duel: () => samuel.duel,
      settings: () => ({ difficulty: 'Normal', trainers: null, bosses: null }),
      partner: () => ({ id: 'a1', name: 'Ana' }),
      send: (_to, msg) => void sent.push(msg),
      always: { get: () => false, set: () => {} },
      tell: () => {},
      now: () => now,
    });
    samuel.duel.ahead = () => ['league-koga', 'league-lance'];
    battles.frame();
    expect(sent.at(-1)).toMatchObject({ t: 'ready', ahead: ['league-koga', 'league-lance'] });
    samuel.duel.ahead = () => [];
    now += 1100;
    battles.frame();
    expect(sent.at(-1)).not.toHaveProperty('ahead');
  });

  test('un juego que no sabe ser el compañero retenido no lo cuenta', () => {
    samuel.duel.fightBeside = undefined;
    behind('league-koga');
    ana.duel.challenged(koga);
    room.run(INVITE_MS + 1000);
    expect(ana.duel.log).toEqual(['a solas']);
  });

  test('si la pareja aún tiene por delante a ese miembro, lo espera sin límite', () => {
    behind('league-will', 'league-koga');
    ana.duel.challenged(koga);
    room.run(3 * INVITE_MS);
    expect(ana.duel.log).toEqual([]);
    expect(ana.battles.panel()).toEqual({ state: 'waiting', coming: false, later: true });
  });

  test('a la pareja no le sale el diálogo: lo ve en el panel y puede seguir jugando', () => {
    behind('league-will', 'league-koga');
    ana.duel.challenged(koga);
    room.run(100);
    expect(samuel.battles.panel()).toBeNull();
    expect(samuel.battles.awaits()).toEqual({ names: ['Koga'], join: true });
  });

  test('«Unirme siempre» no cuenta: unirse desde dentro de la Liga le haría perder su intento', () => {
    samuel.always = true;
    behind('league-will', 'league-koga');
    ana.duel.challenged(koga);
    room.run(100);
    expect(samuel.duel.log).toEqual([]);
    expect(samuel.battles.awaits()).toEqual({ names: ['Koga'], join: true });
  });

  test('sus propios combates los pelea a solas, y al llegar al mismo miembro entra a su lado', () => {
    behind('league-will', 'league-koga');
    ana.duel.challenged(koga);
    room.run(100);
    samuel.duel.challenged(mento);
    room.run(100);
    expect(samuel.duel.log).toEqual(['a solas']);
    expect(samuel.battles.awaits()).toEqual({ names: ['Koga'], join: true });
    behind('league-koga');
    samuel.duel.challenged(koga);
    room.run(100);
    expect(samuel.duel.log).toEqual(['a solas', 'a su lado']);
    expect(samuel.battles.awaits()).toBeNull();
    samuel.duel.now = 'fighting';
    room.run(100);
    expect(ana.duel.log).toEqual(['juntos']);
  });

  test('la espera también vale si la pareja está en otro combate cuando a este lo retan', () => {
    samuel.duel.now = 'busy';
    behind('league-will', 'league-koga');
    ana.duel.challenged(koga);
    room.run(INVITE_MS + 1000);
    expect(ana.duel.log).toEqual([]);
    expect(samuel.battles.awaits()).toEqual({ names: ['Koga'], join: false });
  });

  test('puede unirse desde donde está, y así no entra como compañero retenido', () => {
    behind('league-will', 'league-koga');
    ana.duel.challenged(koga);
    room.run(100);
    samuel.battles.joinNow();
    room.run(100);
    expect(samuel.duel.log).toEqual(['se une']);
    expect(samuel.duel.joined).toEqual(koga);
    expect(samuel.battles.awaits()).toBeNull();
    samuel.duel.now = 'fighting';
    room.run(100);
    expect(ana.duel.log).toEqual(['juntos']);
  });

  test('con su juego ocupado, «Unirme desde aquí» no hace nada', () => {
    behind('league-will', 'league-koga');
    ana.duel.challenged(koga);
    room.run(100);
    samuel.duel.now = 'busy';
    samuel.battles.joinNow();
    room.run(100);
    expect(samuel.duel.log).toEqual([]);
  });

  test('si la pareja sale de la Liga, le queda el minuto de siempre y le sale la pregunta', () => {
    behind('league-will', 'league-koga');
    ana.duel.challenged(koga);
    room.run(2 * INVITE_MS);
    behind();
    room.run(1100); // dos lecturas seguidas: una sola podría ser la partida leída a medias
    expect(samuel.battles.awaits()).toBeNull();
    expect(samuel.battles.panel()).toEqual({ state: 'asked', names: ['Koga'] });
    expect(ana.battles.panel()).toEqual({ state: 'waiting', coming: false });
    room.run(INVITE_MS + 1000);
    expect(ana.duel.log).toEqual(['a solas']);
  });

  test('si sale de la Liga en mitad de un combate, contesta que no y la pareja pelea a solas', () => {
    behind('league-will', 'league-koga');
    ana.duel.challenged(koga);
    room.run(100);
    samuel.duel.now = 'busy';
    behind();
    room.run(1100);
    expect(ana.duel.log).toEqual(['a solas']);
    expect(samuel.battles.awaits()).toBeNull();
  });

  test('si quien espera pelea a solas, el aviso desaparece', () => {
    behind('league-will', 'league-koga');
    ana.duel.challenged(koga);
    room.run(100);
    ana.battles.alone();
    room.run(100);
    expect(samuel.battles.awaits()).toBeNull();
  });

  test('si quien espera deja de esperar sin que llegue su «over» (un corte), el aviso desaparece y no se entra en un combate que ya no existe', () => {
    behind('league-will', 'league-koga');
    ana.duel.challenged(koga);
    room.run(100);
    ana.battles.alone();
    room.mail = room.mail.filter(({ msg }) => msg.t !== 'over'); // el «over» se pierde en el corte
    room.run(100);
    expect(samuel.battles.awaits()).toBeNull();
    samuel.duel.challenged(koga);
    room.run(100);
    expect(samuel.duel.log).not.toContain('a su lado');
  });

  test('si quien espera vuelve con otro id, el aviso de antes desaparece', () => {
    behind('league-will', 'league-koga');
    ana.duel.challenged(koga);
    room.run(100);
    room.ids = { ...room.ids, ana: 'a2' };
    room.run(100);
    expect(samuel.battles.awaits()).toBeNull();
  });

  test('una sola lectura en la que el juego no puede no acaba con la espera', () => {
    behind('league-will', 'league-koga');
    ana.duel.challenged(koga);
    room.run(100);
    samuel.duel.can = false;
    room.run(1100);
    samuel.duel.can = true;
    room.run(1100);
    expect(samuel.battles.awaits()).toEqual({ names: ['Koga'], join: true });
    expect(ana.duel.log).toEqual([]);
  });

  test('si sale de la Liga con «Unirme siempre», se une sola desde donde está', () => {
    samuel.always = true;
    behind('league-will', 'league-koga');
    ana.duel.challenged(koga);
    room.run(100);
    behind();
    room.run(1100);
    expect(samuel.duel.log).toEqual(['se une']);
  });

  test('si quien espera ya ha ganado la Liga y la pareja no, al llegar decide la pareja y quien esperaba entra a su lado', () => {
    behind('league-will', 'league-koga');
    ana.duel.challenged({ ...koga, cleared: true });
    room.run(100);
    behind('league-koga');
    samuel.duel.challenged(koga);
    room.run(200);
    expect(ana.duel.log).toEqual(['a su lado']);
    ana.duel.now = 'fighting';
    room.run(100);
    expect(samuel.duel.log).toEqual(['juntos']);
  });

  test('con un reto aceptado (la partida reservada), «Unirme desde aquí» no se puede', () => {
    behind('league-will', 'league-koga');
    ana.duel.challenged(koga);
    room.run(100);
    let told = 0;
    samuel.battles.onChange(() => told++);
    samuel.reserved = true;
    room.run(100);
    expect(samuel.battles.awaits()).toEqual({ names: ['Koga'], join: false });
    expect(told).toBeGreaterThan(0); // la interfaz se entera y desactiva el botón
    samuel.battles.joinNow();
    room.run(100);
    expect(samuel.duel.log).not.toContain('se une');
  });

  test('si quien espera se va de la sala, el aviso desaparece', () => {
    behind('league-will', 'league-koga');
    ana.duel.challenged(koga);
    room.run(100);
    room.connected = false;
    room.run(100);
    expect(samuel.battles.awaits()).toBeNull();
  });

  test('si la pareja ya ha pasado a ese miembro o está fuera, la invitación de siempre', () => {
    behind('league-bruno');
    ana.duel.challenged(koga);
    room.run(100);
    expect(samuel.battles.awaits()).toBeNull();
    expect(samuel.battles.panel()).toEqual({ state: 'asked', names: ['Koga'] });
    expect(ana.battles.panel()).toEqual({ state: 'waiting', coming: false });
  });
});

test('la reserva desarma salvajes y entrenadores, rechaza incluso una invitación en vuelo y luego libera la pareja', () => {
  samuel.always = true;
  expect(samuel.duel.expectingWild).toBe(true);
  ana.duel.challenged();
  ana.battles.frame();
  expect(ana.battles.occupied()).toBe(true);
  samuel.reserved = true;
  room.run(100);
  expect(samuel.duel.expecting).toBe(false);
  expect(samuel.duel.expectingWild).toBe(false);
  expect(ana.duel.log).toContain('a solas');
  expect(samuel.duel.joined).toBeNull();
  expect(ana.duel.expecting).toBe(false);
  samuel.duel.challenged();
  room.run(100);
  expect(samuel.duel.log).toContain('a solas');
  samuel.reserved = false;
  room.run(1100);
  expect(ana.duel.expecting).toBe(true);
});

describe('los combates que acaban a solas (ADR 0047)', () => {
  const harder: DuoSettings = { difficulty: 'Harder', bosses: 2, trainers: null };

  test('en cada fotograma el motor recibe los ajustes que le tocan, o null', () => {
    ana.solo = harder;
    ana.battles.frame();
    expect(ana.duel.solo).toEqual(harder);
    ana.solo = null;
    ana.battles.frame();
    expect(ana.duel.solo).toBeNull();
  });

  test('con un reto reservado, null: el combate del reto no se toca', () => {
    ana.solo = harder;
    ana.reserved = true;
    ana.duel.challenged();
    ana.battles.frame();
    expect(ana.duel.solo).toBeNull();
    expect(ana.duel.log).toContain('a solas');
  });

  test('sin pareja, el combate retenido por los ajustes a solas se suelta a solas', () => {
    room.connected = false;
    ana.solo = harder;
    ana.duel.challenged();
    ana.battles.frame();
    expect(ana.duel.solo).toEqual(harder);
    expect(ana.duel.log).toEqual(['a solas']);
  });

  test('un motor sin ajustes a solas sigue funcionando', () => {
    ana.duel.soloSettings = undefined;
    ana.solo = harder;
    expect(() => ana.battles.frame()).not.toThrow();
  });
});
