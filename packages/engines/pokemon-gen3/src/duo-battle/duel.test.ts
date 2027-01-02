import { type DuoPacket, editPk3, PK3, PK3_PARTY_SIZE } from '@ss-link/family-pokemon';
import { beforeEach, describe, expect, test } from 'vitest';
import { program as layout } from '../game';
import { AFTER_CATCH, GAME_SCRIPT, INTERNAL, LASS, mon, OTHER_NAME, Side, teamOf, YOUNGSTER, ZIGZAGOON } from '../test/fake-duo';
import { texts } from '../texts';
import { Duel } from './duel';
import { CODE_AT, FLAG, OUT, RAM, SCRIPTS, SPEECH } from './program';
import { answerPacket, caughtPacket, endPacket, helloPacket, PACKET, readEnd, readTeams, speechPacket, TEAM, teamsPacket } from './wire';

let side: Side;
const TEAM_A = () => [mon(1), mon(2, { hp: 0 }), mon(3), mon(4), mon(5)];
const hello = (from: number) => helloPacket(from, { name: OTHER_NAME, girl: true, mons: [mon(0x11), mon(0x12)] });
const types = (packets: DuoPacket[]) => packets.map(({ type }) => type);

beforeEach(() => {
  side = new Side(...TEAM_A());
});

describe('sin combate', () => {
  test('sin pareja no se toca el juego', () => {
    side.frame();
    expect([side.game.codeWrites, side.duel.phase(), side.duel.available()]).toEqual([0, 'idle', true]);
  });
  test('con pareja, el código se pone y queda armado', () => {
    side.duel.expect(true);
    side.frame();
    expect([side.game.u32(CODE_AT) !== 0xffff_ffff, side.word('armed')]).toEqual([true, 1800]);
    side.duel.expect(false);
    side.frame();
    expect(side.word('armed')).toBe(0);
  });
  test('en otro programa, o sin nadie que pueda luchar, se dice', () => {
    side.game.party([mon(1, { hp: 0 })]);
    expect(side.duel.available()).toMatchObject({ unavailable: true, reason: texts.es.noneAble });
    side = new Side(...TEAM_A());
    side.game.set(side.game.version.functions.initBattle + 8, [1, 2]);
    side.duel.expect(true);
    side.frame();
    expect([side.duel.available(), side.game.codeWrites]).toEqual([expect.objectContaining({ reason: texts.es.noDuo }), 0]);
  });
});

describe('un combate retenido', () => {
  beforeEach(() => side.duel.expect(true));
  test('dice quién reta', () => {
    side.challenged(YOUNGSTER, LASS);
    expect(side.duel.phase()).toBe('challenged');
    expect(side.duel.challenge()).toMatchObject({ trainers: [YOUNGSTER, LASS], names: ['A', 'B'] });
  });
  test('a solas, sigue el del juego', () => {
    side.challenged(YOUNGSTER);
    side.duel.fightAlone();
    side.frame();
    expect([side.duel.phase(), side.word('held')]).toEqual(['busy', 0]);
  });
  test('el de un sitio con otras reglas se suelta', () => {
    side.frame();
    side.game.word(RAM.battleFlags, FLAG.trainer | 0x100); // la Torre Batalla
    side.game.set(side.game.version.opponents, [YOUNGSTER & 0xff, YOUNGSTER >> 8]);
    side.set('held', 1);
    side.frame();
    expect([side.duel.challenge(), side.word('held')]).toEqual([null, 0]);
  });
  test('uno junto a Máximo que se suelta no deja el equipo en tres', () => {
    side.frame();
    side.game.word(RAM.battleFlags, FLAG.trainer | 0x100);
    side.game.set(side.game.version.opponents, [YOUNGSTER & 0xff, YOUNGSTER >> 8]);
    side.set('held', 2);
    side.frame();
    expect(side.duel.challenge()).toBeNull();
    // Del cuarto hueco en adelante solo puede luchar el quinto.
    side.game.party([...[1, 2, 3, 4].map((pid) => mon(pid, { hp: 0 })), mon(5)]);
    expect(side.duel.available()).toBe(true);
  });
  test('si se carga un estado de antes, el reto ya no vale', () => {
    side.challenged(YOUNGSTER);
    side.set('held', 0);
    side.frame();
    expect(side.duel.phase()).toBe('idle');
  });
  test('si el otro se va, o manda algo que no se puede usar, se pelea a solas', () => {
    for (const leave of [() => side.duel.partnerGone(), () => void side.frame({ from: 1, type: PACKET.answer, data: new Uint8Array(3) })]) {
      side.challenged(YOUNGSTER, LASS);
      side.duel.fightTogether();
      side.frame();
      leave();
      side.frame();
      expect(side.duel.outcome()).toMatchObject({ result: 'void', trainers: [YOUNGSTER, LASS] });
      expect([side.back > 0, side.duel.phase()]).toEqual([true, 'busy']);
      side.game.inBattle(false);
    }
  });
});

describe('el juego del retado', () => {
  /** Hasta que los dos luchan. */
  const fight = () => {
    side.duel.expect(true);
    side.challenged(YOUNGSTER, LASS);
    side.duel.fightTogether();
    side.frame();
    const sent = [...side.frame(hello(1)), ...side.frame(), ...side.frame()];
    side.frame({ from: 1, type: PACKET.ready, data: new Uint8Array() });
    return sent;
  };

  test('mete a los tres primeros que pueden, con los del otro detrás', () => {
    const sent = fight();
    expect(types(sent)).toEqual([PACKET.hello, PACKET.speech, PACKET.teams]);
    const { ours, single } = readTeams(sent[2].data);
    const pids = Array.from({ length: TEAM }, (_, i) => new DataView(ours.buffer, ours.byteOffset).getUint32(i * PK3_PARTY_SIZE, true));
    expect([pids, single]).toEqual([[1, 3, 4, 0x11, 0x12, 0], false]);
    expect(side.hps()).toHaveLength(6);
    const shared = side.duel.sharing()!;
    expect([shared.count, shared.side, shared.team.u32(side.game.version.party + PK3_PARTY_SIZE)]).toEqual([5, 0, 2]);
  });

  test('su equipo y su bando son los suyos, también con los del otro detrás', () => {
    fight();
    side.fielded();
    expect(side.shown()).toEqual({ party: [1, 2, 3, 4, 5], mine: [1, 3, 4], active: [0] });
  });

  test('con las capacidades de la sesión, lo mismo', () => {
    const shown = side.inSession();
    fight();
    side.fielded();
    expect(shown()).toEqual({ party: [1, 2, 3, 4, 5], mine: [1, 3, 4], active: [0] });
  });

  test('mientras se prepara, su equipo sigue entero', () => {
    side.duel.expect(true);
    side.challenged(YOUNGSTER, LASS);
    side.duel.fightTogether();
    side.frame();
    side.frame(hello(1));
    side.game.inBattle(true);
    expect([side.game.u32(RAM.battleFlags) & FLAG.partner, side.party()]).toEqual([FLAG.partner, [1, 2, 3, 4, 5]]);
  });

  test('manda las órdenes, y le da al juego lo que elige el otro', () => {
    fight();
    side.game.set(OUT.at + OUT.head, [0x81, 2, 0, 0, 0, 0, 1, 0, 18, 0, 0, 0]);
    side.game.word(OUT.at, 12);
    expect(types(side.frame())).toEqual([PACKET.orders]);
    expect(side.game.u32(OUT.at)).toBe(0);
    side.frame(answerPacket(2, Uint8Array.of(33, 0, 1, 0, 0, 0, 0, 0)));
    expect([side.word('reply'), side.word('reply1')]).toEqual([3, 0x0001_0021]);
  });

  /** Ha caído uno de nivel 35 contra el primero, y el combate ha acabado. */
  const finish = (won: boolean) => {
    side.game.set(OUT.at + OUT.head, [0x03, 1, 0, 0, 0, 0, 8, 0, INTERNAL & 0xff, INTERNAL >> 8, 35, 0b1, 0b11_1111, 0, 0, 0]);
    side.game.word(OUT.at, 16);
    side.frame();
    side.game.set(side.game.version.party, mon(1, { hp: 7 }));
    side.game.set(RAM.outcome, [won ? 1 : 2]);
    if (won) side.money += 500;
    side.over = true;
    const sent: DuoPacket[] = [];
    for (let i = 0; i < 20; i++) sent.push(...side.frame());
    return sent;
  };

  test('al ganar, recupera su equipo con lo que les ha pasado, y gana cada uno lo suyo', () => {
    side.asked.percent = 50;
    fight();
    const sent = finish(true);
    expect(readEnd(sent.find(({ type }) => type === PACKET.end)!.data)).toEqual({ outcome: 1, prize: 500 });
    // 60 × 35 / 7 = 300, la mitad más por ser de un entrenador; los demás, la mitad.
    expect(side.duel.outcome()).toMatchObject({
      result: 'won',
      prize: 500,
      exp: [
        { name: 'UNO1', exp: 450 },
        { name: 'UNO3', exp: 225 },
        { name: 'UNO4', exp: 225 },
        { name: 'UNO5', exp: 225 },
      ],
    });
    expect(side.hps()).toEqual([7, 0, 40, 40, 40]);
    expect([side.duel.phase(), side.duel.sharing(), side.money]).toEqual(['idle', null, 3500]);
    expect(side.game.u32(RAM.battleFlags) & (FLAG.multi | FLAG.partner)).toBe(0); // si no, PARTY daría solo los tres primeros
  });

  test('lo que se cambia durante el combate se devuelve al acabar', () => {
    const { putBuffer } = side.game.version.functions;
    const before = side.raw(putBuffer, 8);
    fight();
    expect(side.raw(putBuffer, 8)).not.toEqual(before);
    finish(false);
    expect([side.raw(putBuffer, 8), side.duel.outcome()]).toEqual([before, expect.objectContaining({ result: 'lost', prize: 0 })]);
  });

  test('una sesión que se corta a medias la arregla la siguiente', () => {
    const { putBuffer } = side.game.version.functions;
    const before = side.raw(putBuffer, 8);
    fight();
    const next = new Duel(
      { memory: side.game.memory, region: 'main', version: side.game.version, texts: texts.es },
      { code: {} as never, asked: () => side.asked },
    );
    next.expect(true);
    next.exchange([]);
    expect(side.raw(putBuffer, 8)).toEqual(before);
  });

  test('sube de nivel, aprende lo que le cabe y pregunta por lo demás', () => {
    const full = [33, 45, 1, 2].map((id) => ({ id, pp: 10 }));
    side.game.party([mon(1, { exp: 21 ** 3 - 1, moves: full }), mon(3, { exp: 21 ** 3 - 1 })]);
    side.asked.percent = 100;
    fight();
    side.game.set(side.game.version.party, mon(1, { exp: 21 ** 3 - 1, moves: full }));
    side.game.set(OUT.at + OUT.head, [0x03, 1, 0, 0, 0, 0, 8, 0, INTERNAL & 0xff, INTERNAL >> 8, 35, 0b1, 0b11_1111, 0, 0, 0]);
    side.game.word(OUT.at, 16);
    side.game.set(RAM.outcome, [1]);
    side.frame();
    side.over = true;
    for (let i = 0; i < 20; i++) side.frame();
    expect(side.duel.outcome()!.levels).toEqual([
      { name: 'UNO1', level: 21 },
      { name: 'UNO3', level: 21 },
    ]);
    expect(side.duel.moves()).toEqual([{ pid: 1, name: 'UNO1', move: 29, knows: [33, 45, 1, 2] }]);
    side.duel.learn(1, 29, 2);
    side.frame();
    side.frame();
    const knows = (i: number) => {
      const moves: number[] = [];
      editPk3(side.slot(i), (plain) => [0, 1, 2, 3].forEach((k) => moves.push(plain.getUint16(PK3.moves + k * 2, true))));
      return moves;
    };
    expect([knows(0), knows(1), side.duel.moves()]).toEqual([[33, 45, 29, 2], [33, 29, 0, 0], []]);
  });

  test('si se gana sin nadie en pie, el primero se queda con 1 PS', () => {
    side.game.party([mon(1)]);
    fight();
    side.game.set(side.game.version.party, mon(1, { hp: 0 }));
    side.game.set(RAM.outcome, [1]);
    side.over = true;
    for (let i = 0; i < 20; i++) side.frame();
    expect(side.hps()).toEqual([1]);
  });
});

describe('el juego del compañero', () => {
  const challenge = { trainers: [YOUNGSTER, LASS], names: ['A', 'B'], intro: { transition: 5, music: 0 } };
  const teams = () =>
    teamsPacket({
      environment: 1,
      scene: 0,
      single: false,
      ours: teamOf(mon(0x11), null, null, mon(1), mon(3), mon(4)),
      foes: teamOf(mon(0x50), null, null, mon(0x51)),
    });
  const join = () => {
    side.duel.expect(true);
    side.frame();
    side.duel.join(challenge);
    return [...side.frame(), ...side.frame(), ...side.frame()];
  };
  const fight = () => {
    const sent = join();
    side.game.inBattle(true);
    sent.push(...side.frame(hello(0), speechPacket([Uint8Array.of(0xbb, 0xff), Uint8Array.of(0xff)]), teams()));
    for (let i = 0; i < 4; i++) sent.push(...side.frame());
    return sent;
  };

  test('tapa su mapa con la entrada del otro, y recibe los dos equipos', () => {
    const sent = fight();
    expect(side.started).toEqual([[expect.any(Number), 5, 0]]);
    expect(types(sent)).toEqual([PACKET.hello, PACKET.ready]);
    expect([side.duel.phase(), side.duel.sharing()?.side, side.duel.sharing()?.count]).toEqual(['fighting', 1, 5]);
    expect(side.raw(side.game.version.party, 4)).toEqual(mon(0x11).slice(0, 4));
  });

  test('su equipo es el suyo, y su bando, los tres últimos huecos', () => {
    fight();
    side.fielded();
    expect(side.shown()).toEqual({ party: [1, 2, 3, 4, 5], mine: [1, 3, 4], active: [0] });
  });

  test('con las capacidades de la sesión, lo mismo', () => {
    const shown = side.inSession();
    side.duel.expect(true);
    side.challenged(YOUNGSTER, LASS);
    side.duel.fightBeside(challenge);
    for (let i = 0; i < 3; i++) side.frame();
    side.frame(hello(0), speechPacket([Uint8Array.of(0xbb, 0xff), Uint8Array.of(0xff)]), teams());
    for (let i = 0; i < 4; i++) side.frame();
    side.fielded();
    expect(shown()).toEqual({ party: [1, 2, 3, 4, 5], mine: [1, 3, 4], active: [0] });
  });

  test('al ganar cobra el premio y su experiencia, y recupera su equipo', () => {
    fight();
    side.frame({
      from: 0,
      type: PACKET.orders,
      data: Uint8Array.of(0x03, 1, 0, 0, 0, 0, 8, 0, INTERNAL & 0xff, INTERNAL >> 8, 35, 0b1000, 0b11_1111, 0, 0, 0),
    });
    side.frame(endPacket(1, 500));
    side.over = true;
    for (let i = 0; i < 20; i++) side.frame();
    expect(side.duel.outcome()).toMatchObject({ result: 'won', prize: 500, exp: [{ name: 'UNO1', exp: 450 }] });
    expect([side.money, side.hps()]).toEqual([3500, [40, 0, 40, 40, 40]]);
  });

  test('si el retado se va, vuelve a su mapa', () => {
    fight();
    side.duel.partnerGone();
    side.frame();
    expect([side.back, side.duel.outcome()?.result, side.duel.phase() === 'fighting']).toEqual([1, 'void', false]);
  });

  test('no se une a un combate que no existe', () => {
    side.duel.expect(true);
    side.frame();
    for (const trainers of [[0], [9999], [], [YOUNGSTER, 9999]]) side.duel.join({ trainers, names: [] });
    expect(side.duel.phase()).toBe('idle');
  });
});

describe('unos salvajes', () => {
  const wild = { species: [ZIGZAGOON, ZIGZAGOON] as [number, number], transition: 3, music: 0 };
  const [USED, POKE_BALL] = [257, 4];
  /** La orden de ese combatiente que dice que ha lanzado una Ball. */
  const thrown = (attacker: number) => [1, 0, attacker, 1, 0, 0, 12, 0, 16, 0, USED & 0xff, USED >> 8, 0, 0, 0, 0, POKE_BALL, 0, 0, 0];
  const noted = (...bytes: number[]) => {
    side.game.set(OUT.at + OUT.head, bytes);
    side.game.word(OUT.at, bytes.length);
    return side.frame();
  };
  const frames = (n: number) => Array.from({ length: n }, () => side.frame()).flat();
  const pidOf = (raw: Uint8Array) => new DataView(raw.buffer, raw.byteOffset).getUint32(0, true);

  beforeEach(() => {
    side.duel.expect(true, true);
    side.captures = 5;
    side.balls(POKE_BALL, 8);
  });

  test('se retiene al salir, con el segundo de la tabla del mapa', () => {
    side.met();
    expect(side.duel.challenge()).toEqual({ trainers: [], names: [], wild: { species: [ZIGZAGOON, ZIGZAGOON], transition: 0, music: 0 } });
    side.duel.fightAlone();
    side.frame();
    expect([side.duel.phase(), side.word('held')]).toEqual(['busy', 0]);
  });
  test.each<[string, number, () => void]>([
    ['sin la pareja cerca', 10, () => side.duel.expect(true)],
    ['uno que no es de la tabla', 40, () => {}],
    ['otra clase de combate', 10, () => side.game.word(RAM.battleFlags, 0x400)],
    ['uno que vuelve a otro sitio', 10, () => side.game.word(side.game.version.main + 8, 0x0800_0001)],
  ])('%s sigue a solas', (_what, level, change) => {
    side.met(level, change);
    side.frame();
    expect([side.duel.challenge(), side.word('held')]).toEqual([null, 0]);
  });
  test('si la pareja ha encontrado los suyos a la vez, el combate retenido pasa a ser el de los dos', () => {
    side.met();
    side.duel.drop();
    expect([side.duel.phase(), side.duel.available()]).toEqual(['idle', true]);
    side.duel.join({ trainers: [], names: [], wild });
    frames(3);
    expect([side.started, side.duel.phase(), side.word('held')]).toEqual([[], 'fighting', 0]);
  });
  test('se puede unir si el mapa está libre y no lleva Repelente', () => {
    side.frame();
    expect(side.duel.wildReady()).toBe(true);
    side.game.saved(layout.repel, [100]);
    expect(side.duel.wildReady()).toBe(false);
  });

  /** En el juego del retado, hasta que los dos luchan. */
  const lead = () => {
    side.met();
    side.duel.fightTogether();
    side.frame();
    const sent = [...side.frame(hello(1)), ...frames(4)];
    side.frame({ from: 1, type: PACKET.ready, data: new Uint8Array() });
    return sent;
  };
  /** Ese combatiente ha capturado al segundo. */
  const catches = (attacker: number) => {
    side.game.set(RAM.attacker, [attacker, 1]);
    side.game.set(RAM.slots + 2, [1, 0]);
    side.set('caught', 1);
    side.captures += 1; // el juego ya lo cuenta
    return side.frame();
  };
  const over = () => {
    side.over = true;
    return frames(20);
  };

  test('los dos salvajes van seguidos, sin textos de entrenador y con los de una Ball a mano', () => {
    const sent = lead();
    expect(types(sent)).toEqual([PACKET.hello, PACKET.teams]);
    const { single, foes } = readTeams(sent[1].data);
    expect([single, pidOf(foes), pidOf(foes.subarray(PK3_PARTY_SIZE))]).toEqual([true, 0x50, 0x77]);
    expect([side.word('thrower'), side.word('prey')]).toEqual([SPEECH.at + 2, SPEECH.at + SPEECH.size + 2]);
    expect(side.game.u32(RAM.battleFlags)).toBe(FLAG.double | FLAG.multi | FLAG.partner);
  });
  test('si captura el retado, sigue el guion de su juego con lo suyo ya en su sitio', () => {
    lead();
    const sent = catches(0);
    expect([types(sent), readEnd(sent[0].data)]).toEqual([[PACKET.end], { outcome: 7, prize: 0 }]);
    expect([side.word('after'), pidOf(side.raw(RAM.foes, 4)), side.captures, side.hps().length]).toEqual([0, 0x77, 6, 5]);
    over();
    expect(side.duel.outcome()).toMatchObject({ result: 'won', caught: ['UNO119'] });
  });
  test('si captura el compañero, se lo manda y no lo apunta', () => {
    lead();
    const sent = catches(2);
    expect(types(sent)).toEqual([PACKET.caught, PACKET.end]);
    expect([pidOf(sent[0].data), side.word('after'), side.captures]).toEqual([0x77, AFTER_CATCH, 5]);
    over();
    expect(side.duel.outcome()).not.toHaveProperty('caught');
  });
  test('huir no es perder, y la Ball que no se ha llegado a lanzar vuelve a la bolsa', () => {
    lead();
    noted(...thrown(0));
    noted(...thrown(2)); // la del compañero no es suya
    side.balls(POKE_BALL, 6);
    side.game.set(RAM.outcome, [4]);
    const sent = over();
    expect(readEnd(sent.find(({ type }) => type === PACKET.end)!.data)).toEqual({ outcome: 4, prize: 0 });
    expect([side.duel.outcome()?.result, side.added]).toEqual(['won', [[POKE_BALL, 1]]]);
  });

  /** En el del compañero, hasta que los dos luchan. */
  const follow = () => {
    side.frame();
    side.duel.join({ trainers: [], names: [], wild });
    frames(3);
    side.game.inBattle(true);
    const foes = teamOf(mon(0x50, { level: 10 }), mon(0x51, { level: 10 }));
    side.frame(hello(0), teamsPacket({ environment: 1, scene: 0, single: true, ours: teamOf(mon(0x11), null, null, mon(1), mon(3), mon(4)), foes }));
    frames(4);
  };
  test('el compañero entra por el mismo sitio, con la entrada del otro', () => {
    follow();
    expect([side.started, side.duel.phase()]).toEqual([[[expect.any(Number), 3, 0]], 'fighting']);
  });
  test('lo que captura el compañero pasa a ser suyo, y lo guarda su juego', () => {
    follow();
    side.frame(caughtPacket(mon(0x51, { level: 10 })), endPacket(7, 0));
    frames(2);
    expect([side.game.u32(RAM.script), side.raw(RAM.action, 1)[0], side.raw(RAM.outcome, 1)[0]]).toEqual([GAME_SCRIPT + SCRIPTS.caught.mark, 10, 0]);
    expect([pidOf(side.raw(RAM.foes, 4)), side.captures, side.hps().length]).toEqual([0x51, 6, 5]);
    over();
    expect(side.duel.outcome()).toMatchObject({ result: 'won', caught: ['UNO81'] });
  });
  test('si uno de los dos huye, también acaba para el compañero', () => {
    follow();
    side.frame(endPacket(4, 0));
    frames(2);
    expect([side.raw(RAM.action, 1)[0], side.raw(RAM.outcome, 1)[0]]).toEqual([11, 4]);
    over();
    expect([side.duel.outcome()?.result, side.hps().length]).toEqual(['won', 5]);
  });
});
