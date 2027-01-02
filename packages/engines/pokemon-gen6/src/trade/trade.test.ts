import { decodePartyPk6, editPartyPk6, encodeName6, type GameTrade, toWire, type TradeState } from '@ss-link/family-pokemon';
import { rawPk6 } from '@ss-link/family-pokemon/testing';
import { ArmFinder, callTo } from '@ss-link/system-3ds';
import { beforeEach, describe, expect, test } from 'vitest';
import { archives } from '../game';
import { readField } from '../overworld/field';
import { started } from '../readers';
import { type FakeGame, GAME_DATA, XY } from '../test/fake-game';
import { BLOCK, FakeMap } from '../test/fake-map';
import { archive, fakeRom, list } from '../test/fake-rom';
import { texts } from '../texts';
import { findTradeCode, OWN } from './code';
import { tradeRules } from './rules';
import { gameTrade } from './trade';

const [HEAP, GAME, CONTEXT, PARTY, EVENTS] = [0x0b00_0000, 0x08c6_1a78, 0x08c6_705c, 0x08ce_1c5c, 0x0848_0000];
const [SCREENS, MON_CLASS, TEXT_CLASS, DELETE_MON, DELETE_TEXT, WAIT_CLASS] = [0x0c00_0000, 0x0c00_0100, 0x0c00_0200, 0x0030_0000, 0x0030_0010, 0x0059_9294];
const [PROFILE, POKEDEX] = [GAME_DATA + 0x129a8, GAME_DATA + 0x13650];
const [LINK, OPEN, SCREEN] = [0x0030_1000, 0x0030_3000, 0x0030_4000];

/** Dónde está cada función, lo que la llama y a cuánto de su principio. Aquí otra vez a propósito: un número mal puesto en el motor falla. */
const CALLED = {
  playMusic: [0x0031_0000, LINK + 0x268],
  endMusic: [0x0031_0010, LINK + 0x548],
  newText: [0x0031_0020, LINK + 0x2b0],
  nameOf: [0x0031_0030, LINK + 0x2c0],
  evolves: [0x0031_0040, LINK + 0x428],
  newParty: [0x0031_0050, LINK + 0x464],
  addMon: [0x0031_0060, LINK + 0x474],
  seen: [0x0031_0070, LINK + 0x4f4],
  caught: [0x0031_0080, LINK + 0x500],
  receive: [0x0031_0090, LINK + 0x520],
  monAt: [0x0031_00a0, LINK + 0x564],
  copyMon: [0x0031_00b0, LINK + 0x574],
  clearParty: [0x0031_00c0, LINK + 0x590],
  free: [0x0031_00d0, LINK + 0x59c],
  evolutionScreen: [0x0031_00e0, OPEN + 0x32c],
  heapOf: [0x0031_00f0, SCREEN + 0x100],
  reserve: [0x0031_0100, SCREEN + 0x10c],
  newEvent: [0x0031_0110, SCREEN + 0x130],
  pushEvent: [0x0031_0120, SCREEN + 0x144],
} as const;
const PRINTED = {
  link: [LINK, 'e92d4ff0 e1a05001 e1a04000 e3a06001 e3a09018 e3a07022'],
  open: [OPEN, 'e92d4ff8 e1a05000 e2856004 e1a09001 e3a0b001 e5911014'],
  screen: [SCREEN, 'e92d4070 e1a04000 e590004c e1a05001 e3500007 379ff100'],
  newScreenEvent: [0x0032_0000, 'e92d4010 e1a04001 eb000000 e3a01000 e5801050 e5804018'],
  setScreen: [0x0032_0100, 'e92d41f0 e1a04000 e1a06001 e1a05003 ed2d8b02 e1a01002 e5d00024'],
  putMon: [0x0032_0200, 'e92d41f0 e3510006 e1a05000 e1a04001 e1a07002 2a000000'],
  cloneMon: [0x0032_0300, 'e92d4070 e1a05001 e1a06002 eb000000 e1a04000 e59f004c'],
  saveStart: [0x0032_0400, 'e92d4010 e1a04000 e58011c4 eb000000 e5940000 eb000000 e5940004 e59411c4 e5942000 eb000000 e3a00001'],
  saveStep: [0x0032_0500, 'e92d4038 e1a04000 e5900004 e1a0100d eb000000 e3500000 03a00001 0a000007'],
} as const;
const at = (name: keyof typeof CALLED | keyof typeof PRINTED) =>
  (name in CALLED ? CALLED[name as keyof typeof CALLED] : PRINTED[name as keyof typeof PRINTED])[0];

/** El mapa, con lo que el juego usa en un intercambio. Lo que hace cada función queda en `log`. */
class FakeTrade extends FakeMap {
  readonly log: string[] = [];
  /** Lo que contesta el guardado cada vez (0, guardada) y a qué evoluciona el que llega. */
  saves = [0, 0];
  evolution = 0;
  /** Lo que se ha pedido al montón y no se ha soltado. */
  readonly kept = new Set<number>();
  private next = HEAP;
  private waits = 0;
  /** La pantalla abierta: lo que hace al cerrarse. */
  private screen: (() => void) | null = null;

  constructor(version = XY) {
    super(version);
    for (const [where, print] of Object.values(PRINTED)) print.split(' ').forEach((w, i) => this.w32(where + i * 4, parseInt(w, 16)));
    for (const [to, from] of Object.values(CALLED)) this.put(from, callTo(from, to));
    this.w32(SCREEN + 0x134, 0xe59f1100); // ldr r1, [pc, #0x100]
    this.w32(SCREEN + 0x134 + 8 + 0x100, WAIT_CLASS);
    this.put(HEAP, new Uint8Array(0x4000));
    this.w32(GAME + 0x14, SCREENS);
    this.w32(GAME + 0x18, EVENTS);
    this.w32(MON_CLASS + 8, DELETE_MON);
    this.w32(TEXT_CLASS + 4, DELETE_TEXT);
    this.put(PROFILE, new Uint8Array(0x80));
    this.w32(PROFILE + 8, 1234);
    this.put(PROFILE + 0x0d, [1]);
    this.put(PROFILE + 0x50, new Uint8Array(encodeName6('Serena', 13).buffer));
    const calls: [number, (r: Uint32Array) => number | void][] = [
      [at('heapOf'), ([events]) => (expect(events).toBe(EVENTS), 0x77)],
      [at('reserve'), ([size, heap]) => (expect(heap).toBe(0x77), this.make(size))],
      [at('monAt'), ([team, slot]) => this.r32(team + slot * 4)],
      [
        at('cloneMon'),
        ([to, heap, from]) => {
          expect(heap).toBe(0x77);
          [MON_CLASS, this.make(232), this.make(28)].forEach((v, i) => this.w32(to + i * 4, v));
          this.copy(to, from);
          return to;
        },
      ],
      [at('copyMon'), ([to, from]) => this.copy(to, from)],
      [
        at('receive'),
        ([mon, profile]) => {
          expect(profile).toBe(PROFILE);
          this.log.push(`recibe ${this.speciesOf(mon)}`);
        },
      ],
      [at('putMon'), ([team, slot, mon]) => (expect(team).toBe(PARTY), this.copy(this.r32(team + slot * 4), mon))],
      [at('seen'), ([dex, mon]) => (expect(dex).toBe(POKEDEX), void this.log.push(`visto ${this.speciesOf(mon)}`))],
      [at('caught'), ([dex, mon]) => (expect(dex).toBe(POKEDEX), void this.log.push(`capturado ${this.speciesOf(mon)}`))],
      [at('saveStart'), ([game, heap]) => (expect([game, heap]).toEqual([CONTEXT, 0x77]), (this.waits = 3), void this.log.push(`guarda ${this.team}`))],
      [at('saveStep'), ([game]) => (expect(game).toBe(CONTEXT), this.waits-- > 0 ? 1 : this.saves.shift()!)],
      [at('playMusic'), ([music]) => void this.log.push(`música ${music.toString(16)}`)],
      [at('endMusic'), () => void this.log.push('música de antes')],
      [at('newText'), ([text, units]) => (expect(units).toBe(13), this.w32(text, TEXT_CLASS), text)],
      [at('nameOf'), ([card, text]) => this.w32(text + 4, card)],
      [at('newScreenEvent'), ([event]) => (this.put(event, new Uint8Array(0x6c)), event)],
      [at('newEvent'), ([event]) => (this.w32(event, 0), event)],
      [at('pushEvent'), ([events, event]) => (expect(events).toBe(EVENTS), void this.log.push(event === this.waiting ? 'espera' : 'pantalla'))],
      [
        at('setScreen'),
        (r) => {
          const [event, screen, size] = r;
          expect([screen, size, r[3], this.r32(r[13] + 4) !== undefined]).toEqual([0x19, 0x20, 0, true]);
          const [data, after] = [this.make(size), this.r32(r[13])];
          this.put(data, new Uint8Array(size).fill(0xcc)); // el montón no da la memoria limpia
          this.w32(event + 0x20, data);
          this.screen = () => {
            const word = (i: number) => this.r32(data + i * 4);
            const card = this.r32(word(4) + 4);
            this.log.push(`escena ${this.speciesOf(word(1))} por ${this.speciesOf(word(2))} de ${this.text(card + 0x50)} (${word(5)})`);
            expect([word(0), word(3), word(6), word(7)]).toEqual([0, PROFILE, 0, 0]);
            this.discard(data);
            this.runOwn(after, event);
          };
        },
      ],
      [
        at('evolves'),
        ([theirs, mine, species, how]) => {
          this.log.push(`mira si ${this.speciesOf(theirs)} evoluciona por ${this.speciesOf(mine)}`);
          if (!this.evolution) return 0;
          this.w32(species, this.evolution);
          this.w32(how, 5);
          return 1;
        },
      ],
      [at('newParty'), ([team]) => (this.put(team, new Uint8Array(0x1c)), team)],
      [
        at('addMon'),
        ([team, mon]) => {
          const count = this.r32(team + 0x18);
          this.w32(team + count * 4, mon);
          this.w32(team + 0x18, count + 1);
        },
      ],
      [
        at('evolutionScreen'),
        ([, screens, data]) => {
          const words = Array.from({ length: 10 }, (_, i) => this.r32(data + i * 4));
          expect([screens, ...words.slice(1)]).toEqual([SCREENS, 0, this.evolution, 5, 0, 0, 0, 0, 0, 0]);
          const mon = this.r32(words[0]);
          this.waiting = this.next; // el evento que se pide justo detrás
          this.screen = () => {
            this.log.push(`evoluciona a ${words[2]}`);
            expect(this.r32(this.waiting)).toBe(WAIT_CLASS);
            this.discard(this.waiting);
            this.edit(mon, words[2]);
          };
        },
      ],
      [at('clearParty'), ([team]) => this.w32(team + 0x18, 0)],
      [at('free'), ([where]) => this.discard(where)],
      [DELETE_MON, ([mon]) => [mon, this.r32(mon + 4), this.r32(mon + 8)].forEach((where) => this.discard(where))],
      [DELETE_TEXT, ([text]) => this.discard(text)],
    ];
    for (const [where, call] of calls) this.calls.set(where, call);
  }
  private waiting = 0;

  private make(size: number): number {
    const where = this.next;
    this.next += (size + 15) & ~15;
    this.kept.add(where);
    return where;
  }
  /** Soltar dos veces lo mismo cuelga el juego. */
  private discard(where: number) {
    if (!this.kept.delete(where)) throw new Error('el juego se cuelga: suelta lo que no es');
  }
  private rawOf = (mon: number) => Uint8Array.from([...this.bytes(this.r32(mon + 4), 232), ...this.bytes(this.r32(mon + 8), 28)]);
  private copy(to: number, from: number) {
    const raw = this.rawOf(from);
    this.put(this.r32(to + 4), raw.subarray(0, 232));
    this.put(this.r32(to + 8), raw.subarray(232));
  }
  private edit(mon: number, species: number) {
    const raw = editPartyPk6(this.rawOf(mon), (data) => data.setUint16(8, species, true))!;
    this.put(this.r32(mon + 4), raw.subarray(0, 232));
  }
  private speciesOf = (mon: number) => decodePartyPk6(this.rawOf(mon))?.species;
  private text = (where: number) => String.fromCharCode(...new Uint16Array(this.bytes(where, 26).slice().buffer)).replace(/\0.*$/s, '');
  get team() {
    return Array.from({ length: this.bytes(PARTY + 0x18, 1)[0] }, (_, i) => this.speciesOf(this.r32(PARTY + i * 4)));
  }
  /** Con una pantalla abierta, el mapa no está y su evento no da vueltas. */
  override tick() {
    const { screen } = this;
    if (!screen) return super.tick();
    this.screen = null;
    screen();
  }
}

type Raw = NonNullable<Parameters<typeof rawPk6>[0]>;
/** Uno entero: con su idioma, su Ball, su entrenador y sin forma. */
const mon = (species: number, more: Raw = {}, change: (data: DataView) => void = () => {}) =>
  editPartyPk6(rawPk6({ species, egg: false, ...more }), (data) => {
    data.setUint8(0xe3, 7);
    data.setUint8(0xdc, 4);
    data.setUint16(0xb0, 65, true);
    data.setUint8(0x1d, 0);
    change(data);
  })!;
const incoming = (species = 64, more: Raw = {}, change?: (data: DataView) => void) => toWire(mon(species, { key: 0x12abc, ...more }, change), 'pk6');
const friend = { name: 'Eco', id: 77, female: true };
const t = texts.es;

/** Las fichas de todas las especies, juntas: así se leen de una vez, y no en 721. Cuántas formas tiene cada una va en `0x20`. */
const SHEETS = new Uint8Array(799 * 0x40);
for (let species = 1; species < 799; species++) SHEETS[species * 0x40 + 0x20] = species === 492 ? 2 : 1;
const rom = fakeRom({
  'a/0/7/2': archive(151, { 96: list(718, Object.fromEntries(Array.from({ length: 100 }, (_, i) => [i, `objeto ${i}`]))) }),
  'a/2/1/8': archive(800, { 1: new Uint8Array(0x40), 799: SHEETS }),
}).reader;

let game: FakeTrade;
let trade: GameTrade;
let occupied: boolean;

const make = (end: number | null | undefined = BLOCK) => {
  const deps = { memory: game.memory, region: 'main', version: game.version, texts: t };
  return gameTrade(deps, {
    end: () => end,
    field: () => (typeof started(deps) === 'number' ? readField(deps) : null),
    rules: () => tradeRules(rom, archives),
    occupied: () => occupied,
  });
};
/** La ROM tarda en leerse. */
const open = async (end?: number | null) => {
  trade = make(end);
  await expect.poll(() => trade.refuses(incoming())).toBeNull();
};
/** Como el panel: lo pide hasta que se puede, un fotograma cada vez. */
const prepare = (slot = 0, received = incoming()) => {
  for (let i = 0; i < 10; i++) {
    if (trade.prepare(slot, trade.party()![slot].wire, received, friend)) return true;
    game.tick();
  }
  return false;
};
const held = (slot?: number, received?: ReturnType<typeof incoming>) => {
  expect(prepare(slot, received)).toBe(true);
  for (let i = 0; i < 3; i++) {
    game.tick();
    trade.state();
  }
  expect(trade.state()).toBe('held');
};
const finish = (): TradeState => {
  for (let i = 0; i < 40 && trade.state() === 'trading'; i++) game.tick();
  return trade.state();
};
const free = () => game.currentEvent === 0;

beforeEach(async () => {
  game = new FakeTrade();
  game.party([mon(650), mon(661, { key: 0x12777 })]);
  occupied = false;
  await open();
});

describe('encontrar las funciones del intercambio', () => {
  const find = (fake: FakeGame) => findTradeCode(new ArmFinder(fake.memory.read('main', { address: 0x0010_0000, length: BLOCK - 0x0010_0000 })!));
  test('por su huella, sin direcciones escritas', () => {
    const { link: _, open: __, screen: ___, ...prints } = PRINTED;
    const want = Object.fromEntries(Object.entries({ ...CALLED, ...prints }).map(([name, [where]]) => [name, where]));
    expect(find(game)).toEqual({ ...want, waitClass: WAIT_CLASS, reserveMemory: 0x0011_751c });
  });
  test('si una no está, o no llama a nada donde debe, no hay intercambios', async () => {
    for (const where of [LINK, OPEN, SCREEN, LINK + 0x268, SCREEN + 0x134, at('saveStep'), 0x0011_751c]) {
      game = new FakeTrade();
      game.w32(where, 0);
      expect(find(game), where.toString(16)).toBeNull();
    }
    await open();
    expect(trade.status().busy).toBe(t.noTrade);
  });
});

describe('un intercambio', () => {
  test('para el mapa sin tocar nada, y con la orden guarda, enseña la escena, guarda y vuelve', () => {
    held();
    expect(trade.locked).toBe(true);
    for (let i = 0; i < 1000; i++) {
      expect(trade.state()).toBe('held'); // preguntar lo mantiene
      game.tick();
    }
    expect([game.team, game.log, free()]).toEqual([[650, 661], [], false]);

    expect(trade.go()).toBe(true);
    game.tick();
    expect(game.team).toEqual([64, 661]);
    expect(game.log).toEqual(['recibe 64', 'visto 64', 'capturado 64', 'guarda 64,661']);
    trade.cancel(); // ya no se puede
    expect(trade.state()).toBe('trading');
    game.log.length = 0;
    expect(finish()).toBe('done');
    expect(game.log).toEqual([
      'música 10002',
      'pantalla',
      'escena 650 por 64 de Eco (77)',
      'mira si 64 evoluciona por 650',
      'música de antes',
      'guarda 64,661',
    ]);
    expect([trade.locked, free()]).toEqual([false, true]);
    // Los dos eventos de las pantallas los suelta el juego.
    expect(game.kept.size).toBe(1);
  });

  test('si evoluciona, lo hace antes del último guardado y sin pasar por el mapa', () => {
    game.evolution = 65;
    held();
    trade.go();
    expect(finish()).toBe('done');
    expect(game.log.slice(-7)).toEqual([
      'mira si 64 evoluciona por 650',
      'espera',
      'evoluciona a 65',
      'visto 65',
      'capturado 65',
      'música de antes',
      'guarda 65,661',
    ]);
    expect(game.team).toEqual([65, 661]);
    expect(game.kept.size).toBe(1);
  });

  test('otro detrás, en otro hueco y con el mismo código', () => {
    held(1);
    trade.go();
    expect(finish()).toBe('done');
    const { codeWrites } = game;
    game.saves = [0, 0];
    held(0, incoming(95, { key: 0x12bcd }));
    trade.go();
    expect(finish()).toBe('done');
    expect([game.team, game.codeWrites]).toEqual([[95, 64], codeWrites]);
  });

  test('si el juego no guarda, lo dice; si solo falla el primero, está guardado', () => {
    for (const [saves, end] of [
      [[0, 2], 'unsaved'],
      [[2, 0], 'done'],
    ] as const) {
      game.saves = [...saves];
      held();
      trade.go();
      expect(finish()).toBe(end);
    }
  });
});

describe('soltar el juego', () => {
  test('al cancelar', () => {
    held();
    trade.cancel();
    game.tick();
    expect([trade.state(), free(), game.team, game.log]).toEqual(['idle', true, [650, 661], []]);
  });
  test('solo, si la app deja de preguntar', () => {
    held();
    for (let i = 0; i < 400; i++) game.tick();
    expect([free(), trade.go(), trade.state()]).toEqual([true, false, 'idle']);
  });
  test('si reinician la consola', () => {
    held();
    game.put(OWN.at, new Uint8Array(OWN.size));
    expect(trade.state()).toBe('idle');
  });
});

describe('cuándo no se puede', () => {
  test('fuera del mapa, con algo en marcha o en un combate', () => {
    expect(make().status().busy).toBe(t.tradeBusy); // aún leyendo la ROM
    expect(trade.status()).toEqual({ rules: 'gen6', format: 'pk6', trainer: { name: 'Serena', id: 1234, female: true }, busy: null });
    occupied = true;
    expect(trade.status().busy).toBe(t.tradeBusy);
    occupied = false;
    game.event(true);
    expect(trade.status().busy).toBe(t.tradeBusy);
    game.event(false);
    game.modules('DllBag');
    expect(trade.status().busy).toBe(t.tradeBusy);
  });

  test('en las calles de Luminalia, donde guardar estropea la partida', () => {
    game.enter({ map: 64, x: 11, y: 121 });
    expect(trade.status().busy).toBe(t.tradeStreets);
    expect(prepare()).toBe(false);
    game.enter({ map: 91, x: 9, y: 14 });
    expect(trade.status().busy).toBeNull();
  });

  test('sin intercambio a la vista no se toca nada del juego', () => {
    trade.status();
    trade.party();
    for (let i = 0; i < 10; i++) game.tick();
    expect([game.codeWrites, game.memory.read('main', { address: OWN.at, length: 4 })]).toEqual([0, null]);
  });

  test('sin saber dónde acaba el programa', async () => {
    await open(undefined);
    expect(make(undefined).status().busy).toBe(t.tradeBusy);
    await open(null);
    expect(trade.status().busy).toBe(t.noTrade);
  });
});

describe('qué se puede dar y recibir', () => {
  test('ni roto ni con lo que no existe en este juego', () => {
    const why = (...more: Parameters<typeof incoming>) => trade.refuses(incoming(...more));
    for (const item of [0, 99]) expect(why(64, { item })).toBeNull();
    for (const item of [113, 718]) expect(why(64, { item })).toBe(t.tradeItem);
    expect(why(64, { move: 617 })).toBeNull();
    expect(why(64, { move: 618 })).toBe(t.tradeBroken);
    expect(why(64, { ability: 189 })).toBe(t.tradeBroken);
    const form = (n: number) => (data: DataView) => data.setUint8(0x1d, n << 3);
    expect(why(492, {}, form(1))).toBeNull();
    expect(why(492, {}, form(2))).toBe(t.tradeForm);
    expect(why(64, {}, form(1))).toBe(t.tradeForm);
    expect(why(64, {}, (data) => data.setUint8(0xe3, 0))).toBe(t.tradeBroken);
    expect(trade.refuses({ ...incoming(), format: 'pk5' })).toBe(t.tradeBroken);
  });

  test('ni el último que puede luchar', () => {
    game.party([mon(650), mon(661, { key: 0x12777, hp: 0 })]);
    expect(trade.party()!.map((m) => m.blocked)).toEqual([t.tradeLast, null]);
  });
});
