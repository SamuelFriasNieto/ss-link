import { type Memory, MemoryView } from '@ss-link/core';
import { decodePartyPk5, encodeText5, type PartyMon, toWire } from '@ss-link/family-pokemon';
import { partyMon, rawPk5, type RawChange } from '@ss-link/family-pokemon/testing';
import { callTo, fingerprint, type GameCall, type Overlay } from '@ss-link/system-nds';
import { runThumb } from '@ss-link/system-nds/testing';
import { describe, expect, test } from 'vitest';
import { FIXED } from '../duo-battle/functions';
import { program } from '../game';
import type { Field } from '../overworld/field';
import { placeOf } from '../rematch/rematch';
import { texts } from '../texts';
import { BLOCK_SIZE, findTradeCode } from './code';
import { gameTrade } from './trade';

const BASE = 0x02000000;
const FREE = { from: 0x023b47b0, to: 0x023e0000 };
const [GAME, DATA, SAVE_CONTROL, MAP, PARTY, PROFILE] = [0x0224f70c, 0x02250000, 0x02251000, 0x02300000, 0x0221e000, 0x0221f000];
const [EVENT, WORK, HEAP, STACK, TASK] = [0x02290000, 0x02291000, 0x02292000, 0x027e3000, 0x02260000];
const MON = 220;
const [EVOLUTION_OVERLAY, EVOLUTION] = [0xc3, 0x02208c00];
const AT = {
  tradeEvent: 0x021cc348,
  createEvent: 0x020122c0,
  getParty: 0x02012934,
  getFieldmap: 0x0201210c,
  getMonAt: 0x0201ab44,
  screenEvent: 0x02014714,
  callEvent: 0x02012374,
  putMon: 0x0201ab64,
  getPokedex: 0x0200ca1c,
  pokedex: 0x0200cde0,
  getSeason: 0x02012984,
  evolves: 0x0201b2cc,
  refresh: 0x0201ba0c,
  eggMemo: 0x0202f178,
  landForm: 0x020179a4,
  saveStart: 0x02012dac,
  saveStep: 0x02012dd0,
  getMon: 0x02017e38,
  setMon: 0x02017e5c,
  startEvent: 0x02011000,
};
const CREATE_TRADE = 0x021cc4b8;
const [MAIN, OVERLAY] = [
  { base: 0x02004000, length: 0x30000 },
  { base: 0x02187ec0, length: 0x50000 },
];

const graveler = partyMon({ pid: 0x1111, nickname: 'Graveler', species: 75, level: 30, hp: 50, maxHp: 60, moves: [{ id: 33, pp: 35 }] });
const rattata = partyMon({ pid: 0x2222, nickname: 'Rattata', species: 19, level: 4, hp: 15, maxHp: 15, moves: [{ id: 33, pp: 35 }] });
const friend = { name: 'Eco', id: 77, female: true };
const raw = (mon: PartyMon, change?: RawChange) => rawPk5(mon, change);
const wire5 = (bytes: Uint8Array) => toWire(bytes, 'pk5');
const speciesIn = (bytes: Uint8Array) => decodePartyPk5(bytes)?.species;

function rom() {
  const parts = [MAIN, OVERLAY].map(({ base, length }): Overlay => ({ base, code: new Uint8Array(length) }));
  const half = (at: number, value: number) => {
    const { base, code } = parts[at >= OVERLAY.base ? 1 : 0];
    new DataView(code.buffer).setUint16(at - base, value, true);
  };
  const code = (at: number, print: string) => fingerprint(print).forEach((h, i) => half(at + i * 2, h ?? 0));
  const jump = (at: number, to: number) => new Uint16Array(callTo(at, to).slice().buffer).forEach((h, i) => half(at + i * 2, h));
  /** `ldr rX, [pc, …]` en `at`, con su constante en `where`. */
  const literal = (at: number, register: number, where: number, value: number) => {
    half(at, 0x4800 | (register << 8) | ((where - ((at + 4) & ~3)) >> 2));
    half(where, value & 0xffff);
    half(where + 2, value >>> 16);
  };
  code(AT.tradeEvent, 'b5f0 b089 1c14 9003 6820 1c0d 9004 6866 68a7 .... .... 9005 7b61 1c38');
  for (const [name, offset] of [
    ['getFieldmap', 0x12],
    ['getMonAt', 0x1c],
    ['screenEvent', 0x9c],
    ['callEvent', 0xa4],
    ['putMon', 0xb4],
    ['getPokedex', 0xba],
    ['pokedex', 0xce],
    ['getSeason', 0xda],
    ['evolves', 0xf0],
  ] as const)
    jump(AT.tradeEvent + offset, AT[name]);
  literal(AT.tradeEvent + 0x116, 2, AT.tradeEvent + 0x168, EVOLUTION_OVERLAY);
  literal(AT.tradeEvent + 0x118, 3, AT.tradeEvent + 0x16c, EVOLUTION);
  code(CREATE_TRADE, 'b5f8 b082 1c05 1c0c 1c16 .... .... 1c07 .... .... 9000 4a0a 1c28');
  jump(CREATE_TRADE + 0x10, AT.getParty);
  jump(CREATE_TRADE + 0x1e, AT.createEvent);
  code(AT.refresh, 'b570 1c05 21a1 2200 2400 .... .... 1c02 1c28 21a0 .... .... 1c28 219d');
  code(AT.eggMemo, 'b578 b081 1c0d 1c14 1c1e .... .... a906 8809 1c22 1c33 9100');
  code(AT.landForm, 'b570 1c05 1c0e .... .... 0600 0e04 1c28 1c31 .... .... 1c06 2e01 d102');
  code(AT.saveStart, 'b510 1c04 .... .... .... .... 4804 2101 5421');
  code(AT.saveStep, 'b538 1c05 .... .... 2801 d101 2000 bd38 6828');
  code(AT.getMon, FIXED.getMon);
  code(AT.startEvent, FIXED.startEvent);
  return { main: parts[0], overlay: parts[1], half };
}

function world(mons: Uint8Array[] = [raw(graveler), raw(rattata)]) {
  const { main, overlay } = rom();
  const ram = new Uint8Array(0x400000);
  const dv = new DataView(ram.buffer);
  const stack = new Map<number, number>();
  const put = (at: number, bytes: Uint8Array) => ram.set(bytes, at - BASE);
  const get = (at: number, length = MON) => ram.slice(at - BASE, at - BASE + length);
  const w = (at: number, v: number) => void (at > STACK - 0x400 ? stack.set(at, v) : dv.setUint32(at - BASE, v >>> 0, true));
  const r = (at: number) => (at > STACK - 0x400 ? (stack.get(at) ?? 0) : dv.getUint32(at - BASE, true));
  put(main.base, main.code);
  put(overlay.base, overlay.code);
  w(program.map.freeFrom, FREE.from);
  w(program.map.freeTo, FREE.to);
  w(GAME + program.data, DATA);
  w(DATA, SAVE_CONTROL);
  w(PARTY, 6);
  w(PARTY + 4, mons.length);
  mons.forEach((m, i) => put(PARTY + 8 + i * MON, m));
  encodeText5('Blanca').forEach((c, i) => dv.setUint16(PROFILE + i * 2 - BASE, c, true));
  w(PROFILE + 0x10, 1234);
  ram[PROFILE + 0x1d - BASE] = 1;

  const memory = {
    regions: () => [{ name: 'main', base: BASE, size: ram.length }],
    read: (_: string, part = { address: BASE, length: ram.length }) => {
      const off = part.address - BASE;
      if (off < 0 || off + part.length > ram.length) return null;
      return new MemoryView({ name: 'main', base: part.address, size: part.length }, ram.slice(off, off + part.length));
    },
    write: (_: string, address: number, bytes: Uint8Array) => (put(address, bytes), true),
    writeCode: (_: string, pieces: readonly { address: number; bytes: Uint8Array }[]) => (pieces.forEach((p) => put(p.address, p.bytes)), true),
  } as unknown as Memory;

  const log: string[] = [];
  const state = { call: null as GameCall | null, saves: [2, 2], waits: 0, occupied: false, inMap: true, other: false, evolution: 0, child: false };
  const running = () => r(GAME + program.map.event);
  const calls = new Map<number, (a: Uint32Array) => number | void>([
    [
      AT.createEvent,
      (a) => {
        expect([a[0], a[1], a[3]]).toEqual([GAME, 0, 0x5c]);
        w(EVENT + 4, a[2]);
        w(EVENT + 8, 0);
        w(EVENT + 0x0c, WORK);
        w(EVENT + 0x10, GAME);
        ram.fill(0, WORK - BASE, WORK - BASE + 0x5c);
        return EVENT;
      },
    ],
    [AT.startEvent, (a) => w(a[0] + program.map.event, a[1])],
    [AT.getParty, (a) => (expect(a[0]).toBe(DATA), PARTY)],
    [AT.getFieldmap, (a) => (expect(a[0]).toBe(GAME), MAP)],
    [AT.getMonAt, (a) => a[0] + 8 + a[1] * MON],
    [AT.putMon, (a) => put(a[0] + 8 + a[1] * MON, get(a[2]))],
    [AT.getPokedex, (a) => (expect(a[0]).toBe(DATA), HEAP + 0x800)],
    [AT.pokedex, (a) => void log.push(`pokedex ${speciesIn(get(a[1]))}`)],
    [AT.getSeason, () => 3],
    [AT.refresh, () => void log.push('lo cura')],
    [AT.setMon, (a) => void log.push(`dato ${a[1]} = ${a[2]}`)],
    [AT.eggMemo, (a) => void log.push(`huevo ${a[1]} ${a[3]}`)],
    [AT.landForm, (a) => void log.push(`forma ${a[1]}`)],
    [AT.saveStart, (a) => (expect(a[0]).toBe(DATA), void log.push(`guarda ${speciesIn(get(PARTY + 8))}`))],
    [AT.saveStep, () => (state.waits-- > 0 ? 1 : ((state.waits = 1), state.saves.shift()!))],
    [
      AT.evolves,
      (a) => {
        expect([a[0], a[1], a[2], r(a[13])]).toEqual([PARTY, PARTY + 8, 1, 3]);
        log.push(`evoluciona con ${speciesIn(get(a[3]))}`);
        if (state.evolution) w(r(a[13] + 4), 5);
        return state.evolution;
      },
    ],
    [
      AT.screenEvent,
      (a) => {
        const data = r(a[13]);
        expect([a[0], a[1], a[2], a[3], r(data), r(data + 4), r(data + 12), r(data + 16)]).toEqual([
          GAME,
          MAP,
          EVOLUTION_OVERLAY,
          EVOLUTION,
          DATA,
          PARTY,
          1,
          0,
        ]);
        const packed = r(data + 8);
        log.push(`evolución a ${packed & 0xffff}, hueco ${(packed >> 16) & 0xff}, cómo ${packed >>> 24}`);
        return EVENT + 0x100;
      },
    ],
    [AT.callEvent, (a) => (expect([a[0], a[1]]).toEqual([EVENT, EVENT + 0x100]), (state.child = true), undefined)],
    [
      AT.tradeEvent,
      (a) => {
        const step = r(a[1]);
        expect([a[0], r(a[2]), r(a[2] + 4), r(a[2] + 8)]).toEqual([EVENT, GAME, DATA, PARTY]);
        const slot = ram[a[2] + 0xd - BASE];
        if (step === 0) {
          w(a[2] + 0x10, HEAP);
          w(HEAP + 0x0c, HEAP + 0x100);
          w(HEAP + 0x10, HEAP + 0x200);
        } else if (step === 1) {
          w(a[2] + 0x48, PARTY + 8 + slot * MON);
          w(a[2] + 0x4c, r(HEAP + 0x0c));
          state.child = true;
          sceneAt = a[2];
        } else if (step === 4) {
          log.push('suelta la escena');
          return 1;
        } else throw new Error('ha seguido por su cuenta: ' + step);
        w(a[1], step + 1);
        return 0;
      },
    ],
  ]);
  let sceneAt = 0;
  const run = (func: number, args: number[]) => {
    const regs = new Uint32Array(16);
    args.forEach((v, i) => (regs[i] = v));
    regs[13] = STACK - 64;
    runThumb({ r: regs, load16: (a) => dv.getUint16(a - BASE, true), load32: r, store32: w, calls }, func, 5000);
    return regs[0];
  };
  const step = () => {
    if (state.call) {
      const { args, func, onlyIf } = state.call;
      state.call = null;
      if (state.other) w(GAME + program.map.event, 0x02290f00);
      if (!onlyIf || r(onlyIf.address) === onlyIf.value) run(func, [...args]);
    }
    if (running() !== EVENT) return;
    if (state.child) {
      state.child = false; // la pantalla: una vuelta
      if (sceneAt) {
        const name = String.fromCharCode(...new Uint16Array(get(HEAP + 0x200, 6).buffer));
        log.push(`escena ${speciesIn(get(r(sceneAt + 0x48)))} por ${speciesIn(get(r(sceneAt + 0x4c)))} de ${name}`);
        sceneAt = 0;
      }
      return;
    }
    if (run(r(EVENT + 4), [EVENT, EVENT + 8, WORK]) === 1) w(GAME + program.map.event, 0);
  };
  const caller = { start: (_task: number, call: GameCall) => ((state.call = call), true), running: () => state.call !== null };
  const trade = gameTrade({
    texts: texts.es,
    memory,
    region: 'main',
    field: () =>
      state.inMap ? ({ at: MAP, game: GAME, event: running(), eventAt: GAME + program.map.event, busy: running() !== 0, playerTask: TASK } as Field) : null,
    caller,
    save: () => ({ party: PARTY, profile: PROFILE }),
    code: async () => ({ fixed: main, overlay }),
    rules: async () => ({ items: (item) => item !== 120 && item <= 626, forms: (species) => (species === 492 ? 2 : 1) }),
    occupied: () => state.occupied,
  });
  const ready = async () => (await new Promise((done) => setTimeout(done)), trade);
  const team = () => mons.map((_, i) => speciesIn(get(PARTY + 8 + i * MON)));
  const place = placeOf((a) => r(a))! - BLOCK_SIZE;
  return { ram, trade, ready, step, state, log, team, put, w, place, running };
}

const incoming = wire5(raw({ ...graveler, pid: 0x3333, nickname: 'Onix', species: 95 }));
const prepared = async (w: ReturnType<typeof world>, slot = 0, received = incoming) => {
  await w.ready();
  const ok = w.trade.prepare(slot, w.trade.party()![slot].wire, received, friend);
  w.step();
  return ok;
};
const finish = (w: ReturnType<typeof world>) => {
  for (let i = 0; i < 20 && w.trade.state() === 'trading'; i++) w.step();
};

describe('encontrar las funciones del intercambio', () => {
  test('por su huella, sin direcciones escritas', () => {
    const { main, overlay } = rom();
    const { getMon: _, ...found } = AT;
    expect(findTradeCode(main, overlay)).toEqual({ ...found, evolution: EVOLUTION, evolutionOverlay: EVOLUTION_OVERLAY });
  });
  test('si una no está, o no llama a nada donde debe, no hay intercambios', () => {
    for (const at of [AT.tradeEvent, AT.tradeEvent + 0xf0, AT.tradeEvent + 0x118, CREATE_TRADE, CREATE_TRADE + 0x1e, AT.saveStep, AT.getMon, AT.startEvent]) {
      const { main, overlay, half } = rom();
      half(at, 0);
      expect(findTradeCode(main, overlay)).toBeNull();
    }
  });
  test('ni si una de sus constantes cae fuera del trozo', () => {
    const { main, overlay, half } = rom();
    half(AT.tradeEvent + 0x116, 0x4aff);
    const code = overlay.code.slice(0, AT.tradeEvent + 0x400 - overlay.base);
    expect(findTradeCode(main, { ...overlay, code })).toBeNull();
  });
});

describe('un intercambio', () => {
  test('para el mapa sin tocar nada, y con la orden guarda, enseña la escena, guarda y vuelve', async () => {
    const w = world();
    expect(await prepared(w)).toBe(true);
    expect(w.trade.locked).toBe(true);
    for (let i = 0; i < 1000; i++) {
      expect(w.trade.state()).toBe('held'); // preguntar lo mantiene
      w.step();
    }
    expect([w.team(), w.log]).toEqual([[75, 19], []]);

    expect(w.trade.go()).toBe(true);
    w.step();
    expect(w.team()).toEqual([95, 19]);
    expect(w.log).toEqual(['lo cura', 'dato 9 = 70', 'pokedex 95', 'guarda 95']);
    w.trade.cancel(); // ya no se puede
    expect(w.trade.state()).toBe('trading');
    w.log.length = 0;
    finish(w);
    expect(w.log).toEqual(['escena 75 por 95 de Eco', 'evoluciona con 75', 'suelta la escena', 'guarda 95']);
    expect([w.trade.state(), w.trade.locked, w.running()]).toEqual(['done', false, 0]);
  });

  test('si evoluciona, lo hace antes del último guardado', async () => {
    const w = world();
    w.state.evolution = 208;
    await prepared(w);
    w.trade.state();
    w.trade.go();
    finish(w);
    expect(w.log.slice(-5)).toEqual(['escena 75 por 95 de Eco', 'evoluciona con 75', 'evolución a 208, hueco 0, cómo 5', 'suelta la escena', 'guarda 95']);
    expect(w.trade.state()).toBe('done');
  });

  test('otro detrás, en otro hueco y con el mismo bloque', async () => {
    const w = world();
    await prepared(w, 1);
    w.trade.state();
    w.trade.go();
    w.step();
    expect(w.team()).toEqual([75, 95]);
  });

  test('si el juego no guarda, lo dice; si solo falla el primero, está guardado', async () => {
    for (const [saves, end] of [
      [[2, 3], 'unsaved'],
      [[3, 2], 'done'],
    ] as const) {
      const w = world();
      w.state.saves = [...saves];
      await prepared(w);
      w.trade.state();
      w.trade.go();
      finish(w);
      expect(w.trade.state()).toBe(end);
    }
  });

  test('un huevo llega sin tocarle la amistad, que en él es lo que le falta para salir, y con que ha sido un intercambio', async () => {
    const w = world();
    await prepared(w, 0, wire5(raw({ ...rattata, egg: true })));
    w.trade.state();
    w.trade.go();
    w.step();
    expect(w.log).toEqual(['lo cura', `huevo 6 ${0x7533}`, 'pokedex 19', 'guarda 19']);
  });

  test('Shaymin vuelve a su forma de tierra', async () => {
    const w = world();
    await prepared(w, 0, wire5(raw({ ...graveler, species: 492, form: 1 })));
    w.trade.state();
    w.trade.go();
    w.step();
    expect(w.log).toContain('forma 0');
  });
});

describe('soltar el juego', () => {
  test('al cancelar', async () => {
    const w = world();
    await prepared(w);
    w.trade.cancel();
    w.step();
    expect([w.trade.state(), w.running(), w.team(), w.log]).toEqual(['idle', 0, [75, 19], []]);
  });
  test('solo, si la app deja de preguntar', async () => {
    const w = world();
    await prepared(w);
    for (let i = 0; i < 400; i++) w.step();
    expect([w.running(), w.trade.go(), w.trade.state()]).toEqual([0, false, 'idle']);
  });
  test('si otro evento del mapa se adelanta, no se queda esperando', async () => {
    const w = world();
    w.state.other = true;
    await prepared(w);
    for (let i = 0; i < 100; i++) w.trade.state();
    expect(w.trade.state()).toBe('idle');
  });
});

describe('cuándo no se puede', () => {
  const t = texts.es;
  test('fuera del mapa, con algo en marcha o en un combate', async () => {
    const w = world();
    expect(w.trade.status().busy).toBe(t.tradeBusy); // aún leyendo la ROM
    await w.ready();
    expect(w.trade.status()).toEqual({ rules: 'gen5', format: 'pk5', trainer: { name: 'Blanca', id: 1234, female: true }, busy: null });
    w.state.occupied = true;
    expect(w.trade.status().busy).toBe(t.tradeBusy);
    w.state.occupied = false;
    w.state.inMap = false;
    expect(w.trade.status().busy).toBe(t.tradeBusy);
  });
  test('si el juego no deja guardar porque el cartucho tiene otra partida', async () => {
    const w = world();
    await w.ready();
    w.w(SAVE_CONTROL, 0x0101);
    expect(w.trade.status().busy).toBe(t.tradeOtherSave);
    w.w(SAVE_CONTROL, 0x0001);
    expect(w.trade.status().busy).toBeNull();
  });
  test('con el trozo del juego sin cargar, o con nuestro sitio ocupado', async () => {
    const w = world();
    w.put(w.place + 8, Uint8Array.of(1));
    expect(await prepared(w)).toBe(false);
    w.put(AT.tradeEvent, new Uint8Array(4));
    expect(w.trade.status().busy).toBe(t.tradeBusy);
  });
});

describe('qué se puede dar y recibir', () => {
  const t = texts.es;
  test('ni con carta, ni roto, ni con lo que no existe en este juego', async () => {
    const trade = await world().ready();
    const why = (mon: Partial<PartyMon>, change?: RawChange) => trade.refuses(wire5(raw({ ...rattata, ...mon }, change)));
    expect(why({})).toBeNull();
    for (const item of [137, 148]) expect(why({ item })).toBe(t.tradeMail);
    for (const item of [120, 630]) expect(why({ item })).toBe(t.tradeItem);
    expect(why({ species: 492, form: 1 })).toBeNull();
    expect(why({ species: 646, form: 1 })).toBe(t.tradeForm);
    expect(why({}, { language: 0 })).toBe(t.tradeBroken);
  });
});
