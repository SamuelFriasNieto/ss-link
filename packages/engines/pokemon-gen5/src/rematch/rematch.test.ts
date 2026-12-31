import { expect, test, vi } from 'vitest';
import { program } from '../game';
import { LEADERS } from '../games/bw/rematch';
import { FakeMap, FREE } from '../test/fake-map';
import { archive, fakeRom, flaky } from '../test/fake-rom';
import { texts } from '../texts';
import { loadVersions } from '../versions';
import { readField } from '../overworld/field';
import { GameRematch, placeOf } from './rematch';
import { romOrders } from './rom-orders';
import { type Orders, ORDERS as KNOWN, ordersIn } from './script';

const [WHITE, BLACK] = loadVersions();
const SAVE = 0x02270000;
const FILE = 0x022b1021; // los guiones no van alineados
const EVENT = 0x02290000;
const [WORK, SCRIPT, HOLDER, VM] = [0x022b0000, 0x022b0100, 0x022b0300, 0x022b0400];
const POINTER = VM + 0x14;
const VARS = SCRIPT + 0x7c;
const GAME = 0x0224f70c;

/** Las órdenes de Negro japonés: desde los combates, cuatro menos. */
const JAPANESE: Orders = {
  ...KNOWN,
  trainerBattle: 129,
  trainerMessage: 131,
  trainerMessages: 132,
  battleKind: 134,
  encounterMusic: 135,
  whiteOut: 136,
  battleWon: 137,
  fadeIn: 138,
  partyCount: 255,
};

/** Ejecuta las órdenes como el juego, hasta que una espera, y apunta las que no son de saltar ni de contar. */
function interpreter(game: FakeMap, ORDERS: Orders) {
  const log: string[] = [];
  const state = { won: true, kind: 0, able: 6, button: false, waiting: false, ended: false };
  let compared = 0;
  const u16 = (at: number) => game.raw[at - 0x02000000] | (game.raw[at + 1 - 0x02000000] << 8);
  const varAt = (v: number) => VARS + (v - 0x8000) * 2;
  const get = (v: number) => (v >= 0x8000 ? u16(varAt(v)) : v);
  const set = (v: number, n: number) => game.w16(varAt(v), n);
  const frame = () => {
    let at = game.r(POINTER);
    if (state.waiting) {
      if (!state.button) return;
      state.button = state.waiting = false;
    }
    const word = () => ((at += 2), u16(at - 2));
    const jump = () => {
      const to = u16(at) | (u16(at + 2) << 16);
      at += 4;
      return at + to;
    };
    for (let i = 0; i < 200 && !state.ended; i++) {
      const op = word();
      let stop = false;
      if (op === ORDERS.end) state.ended = stop = true;
      else if (op === ORDERS.wait) stop = word() > 0;
      else if (op === ORDERS.back) {
        log.push('volver');
        state.ended = stop = true;
      } else if (op === ORDERS.compare) compared = Math.sign(get(word()) - word());
      else if (op === ORDERS.goTo) at = jump();
      else if (op === ORDERS.goToIf) {
        const [condition, to] = [game.raw[at++ - 0x02000000], jump()];
        const yes = ({ 0: compared < 0, 1: compared === 0, 5: compared !== 0 } as Record<number, boolean>)[condition];
        if (yes === undefined) throw new Error(`condición ${condition}`);
        if (yes) at = to;
      } else if (op === ORDERS.setVar) set(word(), word());
      else if (op === ORDERS.subVar) {
        const v = word();
        set(v, get(v) - word());
      } else if (op === ORDERS.release) log.push('soltar');
      else if (op === ORDERS.popMusic) log.push('música de antes');
      else if (op === ORDERS.waitButton) stop = state.waiting = true;
      else if (op === ORDERS.closeMsg) log.push('cerrar');
      else if (op === ORDERS.encounterMusic) log.push(`música ${get(word())}`);
      else if (op === ORDERS.trainerMessages) {
        set(word(), 7);
        word();
        word();
      } else if (op === ORDERS.trainerMessage) log.push(`frase ${get(word())} ${get(word())} ${word().toString(16)}`);
      else if (op === ORDERS.battleKind) {
        word();
        set(word(), state.kind);
      } else if (op === ORDERS.partyCount) {
        const v = word();
        expect(word()).toBe(2);
        set(v, state.able);
      } else if (op === ORDERS.trainerBattle) log.push(`combate ${word()} ${word()} ${word()}`);
      else if (op === ORDERS.battleWon) set(word(), +state.won);
      else if (op === ORDERS.fadeIn) log.push('fundido');
      else if (op === ORDERS.whiteOut) {
        log.push('derrota');
        state.ended = stop = true;
      } else throw new Error(`orden ${op} en ${(at - 2).toString(16)}`);
      if (stop) break;
    }
    game.w(POINTER, at);
  };
  return { log, state, frame };
}

const RETURN = [KNOWN.back];
const LEAVE = [KNOWN.release, KNOWN.popMusic, KNOWN.end];

function setup(version = WHITE, orders: Orders = KNOWN) {
  const game = new FakeMap();
  game.enter(154, 15, 5);
  const vm = interpreter(game, orders);
  const deps = {
    memory: game.memory,
    region: 'main',
    gameId: version.gameId,
    field: () => {
      const f = readField(game.memory, 'main', version.gamePointer);
      return typeof f === 'string' ? null : f;
    },
    save: (): number | null => SAVE,
    orders: () => orders as Orders | null | undefined,
    texts: texts.es,
  };
  const make = (over = {}) => new GameRematch({ ...deps, ...over });
  const put = (at: number, bit: number, on = true) => (on ? (game.raw[at - 0x02000000] |= 1 << bit) : (game.raw[at - 0x02000000] &= ~(1 << bit)));
  const s = {
    game,
    vm,
    make,
    rematch: make(),
    enter: (map: number) => game.enter(map, 15, 5),
    beat(trainer: number) {
      const flag = program.story.trainerFlag + trainer;
      put(SAVE + program.save.flags + (flag >> 3), flag & 7);
    },
    badge: (bit: number) => put(SAVE + program.story.badges, bit),
    variable: (id: number, value: number) => game.w16(SAVE + program.story.vars.at + (id - program.story.vars.first) * 2, value),
    /** Le habla a alguien: su frase está en pantalla y el guion espera al botón. */
    talk(number: number, after = RETURN) {
      const words = [KNOWN.waitButton, KNOWN.closeMsg, ...after, 0, 0, 0, 0];
      game.raw.set(new Uint8Array(Uint16Array.from(words).buffer), FILE - 0x02000000);
      game.w(EVENT + 0x0c, WORK);
      game.w(WORK, SCRIPT);
      game.w(WORK + 4, HOLDER);
      game.w(HOLDER + 4, VM);
      game.w(SCRIPT, 0x3643f);
      game.w(SCRIPT + 4, number);
      game.w16(VARS + 0x11 * 2, 0x33);
      game.w(POINTER, FILE);
      game.event(true);
      Object.assign(vm.state, { ended: false, waiting: false, button: false });
      vm.log.length = 0;
      vm.frame();
    },
    /** Se acaba la conversación. */
    done() {
      game.event(false);
      s.run(1);
    },
    /** Fotogramas de la app y del juego. */
    run(n: number, on = true) {
      let last: ReturnType<GameRematch['update']> = null;
      for (let i = 0; i < n; i++) {
        last = s.rematch.update(on);
        if (!vm.state.ended) vm.frame();
      }
      return last;
    },
    press: () => void (vm.state.button = true),
    /** Le habla y pasa su frase. */
    ask(number: number, after?: number[]) {
      s.talk(number, after);
      s.run(2);
      s.press();
      return s.run(4);
    },
  };
  return s;
}

const FIGHT = ['cerrar', 'música 51', 'frase 51 7 8011', 'cerrar', 'combate 51 0 0'];
function asked() {
  const s = setup();
  s.beat(51);
  expect(s.ask(3051)).toEqual({ trainer: 51, leader: false });
  return s;
}

test('un vencido espera la respuesta después de su frase, y al decir que sí combate y acaba como el juego', () => {
  const s = setup();
  s.beat(51);
  s.talk(3051);
  expect(s.run(5)).toBeNull(); // la frase sigue en pantalla hasta que se pulsa
  s.press();
  s.run(2);
  expect(s.run(600)).toEqual({ trainer: 51, leader: false });
  expect(s.vm.log).toEqual([]);
  s.rematch.answer(true);
  s.run(3);
  expect(s.vm.log).toEqual([...FIGHT, 'fundido', 'volver']);
});

test('en japonés el guion lleva los números de sus órdenes', () => {
  const s = setup(BLACK, JAPANESE);
  s.beat(51);
  expect(s.ask(3051)).toEqual({ trainer: 51, leader: false });
  s.rematch.answer(true);
  s.run(3);
  expect(s.vm.log).toEqual([...FIGHT, 'fundido', 'volver']);
});

test('mientras no se sabe qué números llevan no pregunta, y si no se sabe, lo dice', () => {
  for (const [orders, result] of [
    [undefined, null],
    [null, { unavailable: true, reason: expect.any(String) }],
  ] as const) {
    const s = setup();
    s.rematch = s.make({ orders: () => orders });
    s.beat(51);
    expect(s.ask(3051)).toEqual(result);
    expect(s.vm.log).toEqual(['cerrar', 'volver']);
  }
});

test('los números salen del guion común de los entrenadores: de la orden que carga sus frases y la que las dice', () => {
  const file = (messages: number, message: number) =>
    new Uint8Array([0, ...new Uint8Array(Uint16Array.from([0x8020, messages, 0x8021, 0x8022, 0x8023, message, 0x8020, 0x8021, 0x8011, 62]).buffer)]);
  expect(ordersIn(file(136, 135))).toEqual(KNOWN);
  expect(ordersIn(file(132, 131))).toEqual(JAPANESE);
  expect(ordersIn(file(136, 131))).toBeNull(); // no se corren igual
  expect(ordersIn(new Uint8Array([...file(136, 135), 0, ...file(132, 131)]))).toBeNull();
  expect(ordersIn(new Uint8Array(40))).toBeNull();
});

test('si falla la lectura del guion, no se sabe todavía, y se vuelve a leer', async () => {
  const file = new Uint8Array([0, ...new Uint8Array(Uint16Array.from([0x8020, 136, 0x8021, 0x8022, 0x8023, 135, 0x8020, 0x8021, 0x8011, 62]).buffer)]);
  const rom = flaky(fakeRom({ [program.archives.scripts]: archive(program.trainerScripts + 1, { [program.trainerScripts]: file }) }).reader);
  const orders = romOrders(rom.reader, {});
  await new Promise((done) => setTimeout(done, 5));
  expect(orders()).toBeUndefined();
  rom.fix();
  await vi.waitFor(() => expect(orders()).toEqual(KNOWN));
});

test('al decir que no, se cierra como en el juego, y en otra conversación se vuelve a preguntar', () => {
  const s = asked();
  s.rematch.answer(false);
  expect(s.run(3)).toBeNull();
  expect(s.vm.log).toEqual(['cerrar', 'volver']);
  s.done();
  expect(s.ask(3051)).toEqual({ trainer: 51, leader: false });
});

test('si se pierde, la derrota del juego', () => {
  const s = asked();
  s.vm.state.won = false;
  s.rematch.answer(true);
  s.run(3);
  expect(s.vm.log).toEqual([...FIGHT, 'derrota']);
});

test('si la app deja de atender, o se apaga, la frase vuelve a esperar al botón y sigue sola', () => {
  for (const wait of [
    (s: ReturnType<typeof setup>) => {
      for (let i = 0; i < 70; i++) s.vm.frame();
    },
    (s: ReturnType<typeof setup>) => expect(s.run(70, false)).toBeNull(),
  ]) {
    const s = asked();
    wait(s);
    expect(s.vm.state.waiting).toBe(true);
    s.press();
    s.vm.frame();
    expect(s.vm.log).toEqual(['cerrar', 'volver']);
  }
});

test('apagado no toca nada', () => {
  const s = setup();
  s.beat(51);
  s.talk(3051);
  const before = s.game.raw.slice();
  expect(s.rematch.update(false)).toBeNull();
  // Con `toEqual`, que va byte a byte por toda la memoria, pasaba de los 5 s en la integración continua.
  expect(Buffer.compare(s.game.raw, before)).toBe(0);
});

test('a quien no estaba vencido al empezar a hablar no se le pregunta, aunque el mapa se vaya durante el combate', () => {
  const s = setup();
  s.talk(3051);
  s.run(1);
  s.game.leave();
  s.run(3);
  s.beat(51); // el combate de esta misma conversación: después, un médico cura y se despide igual
  s.enter(154);
  s.press();
  expect(s.run(5)).toBeNull();
  expect(s.vm.log).toEqual(['cerrar', 'volver']);
});

test('mientras el guion tiene otro evento abierto, se mira el suyo', () => {
  const s = setup();
  s.beat(51);
  s.talk(3051);
  const CHILD = 0x02291000;
  s.game.w(CHILD, EVENT);
  s.game.w(GAME + program.map.event, CHILD);
  s.press();
  expect(s.run(4)).toEqual({ trainer: 51, leader: false });
});

test('el segundo de una pareja de entrenadores es el mismo entrenador', () => {
  const s = setup();
  s.beat(341);
  expect(s.ask(5341)).toEqual({ trainer: 341, leader: false });
});

test.each([
  ['doble', 1, 1, false],
  ['doble', 1, 2, true],
  ['triple', 2, 2, false],
  ['triple', 2, 3, true],
  ['rotatorio', 3, 2, false],
  ['rotatorio', 3, 3, true],
  ['individual', 0, 1, true],
])('en un combate %s (%i) con %i en pie, ¿pregunta? %s', (_, kind, able, asks) => {
  const s = setup();
  Object.assign(s.vm.state, { kind, able });
  s.beat(51);
  expect(s.ask(3051)).toEqual(asks ? { trainer: 51, leader: false } : null);
  if (!asks) expect(s.vm.log).toEqual(['cerrar', 'volver']);
});

test.each([
  ['Blanco', WHITE],
  ['Negro', BLACK],
])('en %s, cada líder con su medalla pregunta en su gimnasio y va directo al combate', (_, version) => {
  const here = LEADERS.filter((l) => !l.game || l.game === version.gameId);
  expect(here.map((l) => l.badge)).toEqual([0, 0, 0, 1, 2, 3, 4, 5, 6, 7]);
  for (const { map, script, trainer, badge, only } of here) {
    const s = setup(version);
    s.enter(map);
    if (only) s.variable(...only);
    expect(s.ask(script, LEAVE)).toBeNull(); // sin la medalla
    s.done();
    s.badge(badge);
    expect(s.ask(script, LEAVE)).toEqual({ trainer, leader: true });
    s.rematch.answer(true);
    s.run(3);
    expect(s.vm.log).toEqual(['cerrar', `combate ${trainer} 0 0`, 'fundido', 'soltar', 'música de antes']);
  }
});

test('la despedida de un líder puede llegar tras varios saltos', () => {
  const s = setup();
  s.enter(63);
  s.badge(3);
  // Salta por encima de una orden, y otra vez.
  const hop = [KNOWN.goTo, 2, 0, 999];
  expect(s.ask(1, [...hop, ...hop, ...LEAVE])).toEqual({ trainer: 23, leader: true });
});

test('en el primer gimnasio solo pregunta el que te retó', () => {
  const s = setup();
  s.enter(7);
  s.badge(0);
  s.variable(0x4030, 1);
  const got = [3, 4, 5].map((script) => {
    const answer = s.ask(script, LEAVE);
    s.done();
    return answer;
  });
  expect(got).toEqual([null, { trainer: 13, leader: true }, null]);
});

test('otro personaje del gimnasio, o el mismo guion en otro mapa, no pregunta', () => {
  const s = setup();
  s.badge(1);
  for (const [map, script] of [
    [19, 3],
    [20, 2],
  ]) {
    s.enter(map);
    expect(s.ask(script, LEAVE)).toBeNull();
    s.done();
  }
});

test('una frase con algo detrás, o un salto sin fin, no es la de despedida', () => {
  for (const after of [
    [KNOWN.setVar, 0x4093, 1, KNOWN.back],
    [KNOWN.goTo, 0xfffa, 0xffff],
  ]) {
    const s = setup();
    s.beat(51);
    s.talk(3051, after);
    const at = s.game.r(POINTER);
    s.run(3);
    expect(s.game.r(POINTER)).toBe(at);
  }
});

test('un estado guardado mientras preguntaba, cargado en otra sesión, vuelve a preguntar', () => {
  const s = asked();
  s.rematch = s.make();
  expect(s.run(2)).toEqual({ trainer: 51, leader: false });
  s.rematch.answer(true);
  s.run(3);
  expect(s.vm.log).toContain('combate 51 0 0');
});

test('contestar sin que nadie espere no hace nada, y una respuesta no se cambia', () => {
  const s = setup();
  s.beat(51);
  s.talk(3051);
  const before = s.game.raw.slice();
  s.rematch.answer(true);
  expect(Buffer.compare(s.game.raw, before)).toBe(0);
  const t = asked();
  t.rematch.answer(false);
  t.rematch.answer(true);
  t.run(3);
  expect(t.vm.log).toEqual(['cerrar', 'volver']);
});

test('si su sitio en la memoria libre está ocupado, no pregunta ni lo pisa', () => {
  const s = setup();
  s.beat(51);
  const at = placeOf(s.game.r)!;
  expect(at).toBeGreaterThan(FREE.from);
  s.game.w(at, 1234);
  expect(s.ask(3051)).toBeNull();
  expect(s.game.r(at)).toBe(1234);
});

test('sin partida no pregunta', () => {
  const s = setup();
  s.beat(51);
  s.rematch = s.make({ save: () => null });
  expect(s.ask(3051)).toBeNull();
});
