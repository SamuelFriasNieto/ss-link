import { type Memory, MemoryView } from '@ss-link/core';
import { decodePartyPk4, encodeText4, fromWire, type PartyMon, toWire } from '@ss-link/family-pokemon';
import { partyMon, rawPk4 } from '@ss-link/family-pokemon/testing';
import { callTo, fingerprint, type GameCall, type Overlay } from '@ss-link/system-nds';
import { runThumb } from '@ss-link/system-nds/testing';
import { describe, expect, test } from 'vitest';
import { PRINTS } from '../duo-battle/functions';
import { dataFor, hasTrade, type TradeProgram } from '../game';
import type { Field } from '../overworld/field';
import { texts } from '../texts';
import { findSaveGame, findTradeCode, FROM_END } from './code';
import { GameTrade } from './trade';

const BASE = 0x02000000;
const FREE = { from: 0x023c00f8, to: 0x023e0000 };
const [FIELD, SAVE, TASK, HEAP, STACK] = [0x022a0000, 0x0227c000, 0x022b0000, 0x022c0000, 0x027e3000];
const [PARTY, PROFILE] = [SAVE + 0xa0, SAVE + 0x74];

const programOf = (id: string): TradeProgram => {
  const data = dataFor(id);
  if (!hasTrade(data)) throw new Error('sin intercambios: ' + id);
  return data;
};
const HGSS = 'heart-gold';
/** Lo que es distinto en el código de cada juego: la huella de unas funciones, y dónde llaman a las demás. */
const CODE = {
  hgss: {
    wireless: 'b5f0 b08b 1c06 .... .... 1c05 1c30 .... .... 1c04 6820 2807',
    getMon: 0x18c,
    copyMon: 0x194,
    pokedex: 'b5f8 1c0e 1c05 1c30 214c 2200 .... .... 2800 d11e 1c30 2105',
    memo: 'b5f8 1c04 1c0f 1c1d 9e06 2a07 d900 .... 1892',
    capsule: 'b518 b087 1c04 2000 a900 7008 a900 3101 2218 .... .... 1c20 21a2 aa00',
    save: 'b510 1c04 .... .... 68e0 .... .... 2802 d101 2001 bd10 2000 bd10',
  },
  pt: {
    wireless: 'b5f0 b08d 1c06 .... .... 1c05 1c30 .... .... 1c04 6820 2807',
    getMon: 0x198,
    copyMon: 0x1a0,
    pokedex: 'b5f8 1c0c 1c05 1c20 214c 2200 .... .... 2800 d11d 1c28 .... .... 1c06 1c28 .... .... 1c07 1c20 2105',
    memo: 'b5f8 1c04 1c0f 1c1d 9e06 2a06 d900 .... 1892 447a',
    capsule: 'b518 b087 1c04 2000 a900 7008 a900 3101 2218 .... .... 1c20 21a2 aa00',
    save: 'b510 1c04 .... .... 68e0 .... .... 2802 d101 2001 bd10 2000 bd10',
  },
  dp: {
    wireless: 'b5f0 b08d 1c06 .... .... 1c05 1c30 .... .... 1c04 6820 2807',
    getMon: 0x198,
    copyMon: 0x1a0,
    pokedex: 'b5f8 1c0c 1c05 1c20 214c 2200 .... .... 2800 d11d 1c28 .... .... 1c06 1c28 .... .... 1c07 1c20 2105',
    memo: 'b5f8 1c04 1c0f 1c1d 9e06 2a06 d900 .... 1892 447a',
    capsule: 'b518 b087 1c04 2000 a900 7008 a900 3101 2218 .... .... 1c20 21a1 aa00',
    save: 'b510 1c04 .... .... 1c20 2104 2200 .... .... 6ba0',
  },
};
const OVERLAY = 0x021e5800;
const SAVE_GAME = OVERLAY + 0x40;
const MON = 236;

/** Dónde pone este juego de mentira cada función, y las grandes de las que salen las demás. */
const AT = {
  getField: 0x02050000,
  fadeOut: 0x02050100,
  leaveMap: 0x02050200,
  restoreMap: 0x02050300,
  fadeIn: 0x02050400,
  alloc: 0x02050500,
  call: 0x02050600,
  initArgs: 0x02050700,
  getMon: 0x02050800,
  copyMon: 0x02050900,
  getParty: 0x02050a00,
  wireless: 0x02051000,
  pokedex: 0x02052000,
  memo: 0x02053000,
  removeCapsule: 0x02054000,
  createFieldTask: 0x02055000,
  setMon: 0x02056000,
};
const NPC_TRADE = 0x02057000;
const CALL_NPC = 0x02058000;

const graveler = partyMon({ pid: 0x1111, nickname: 'GRAVELER', species: 75, level: 30, hp: 50, maxHp: 60, moves: [{ id: 33, pp: 35 }] });
const rattata = partyMon({ pid: 0x2222, nickname: 'RATTATA', species: 19, level: 4, hp: 15, maxHp: 15, moves: [{ id: 33, pp: 35 }] });
const friend = { name: 'Eco', id: 77, female: true };

const raw = (mon: PartyMon, o?: Parameters<typeof rawPk4>[1]) => rawPk4(mon, o);

function world(mons: Uint8Array[] = [raw(graveler), raw(rattata)], id = HGSS) {
  const program = programOf(id);
  const own = CODE[program.storyId as keyof typeof CODE];
  const ram = new Uint8Array(0x400000);
  const dv = new DataView(ram.buffer);
  const stack = new Map<number, number>();
  const put = (at: number, bytes: Uint8Array) => ram.set(bytes, at - BASE);
  const half = (at: number, v: number) => dv.setUint16(at - BASE, v, true);
  const w = (at: number, v: number) => (at > STACK - 0x400 ? stack.set(at, v) : dv.setUint32(at - BASE, v >>> 0, true));
  const r = (at: number) => (at > STACK - 0x400 ? (stack.get(at) ?? 0) : dv.getUint32(at - BASE, true));
  const code = (at: number, print: string) => fingerprint(print).forEach((h, i) => half(at + i * 2, h ?? 0));
  const jump = (at: number, to: number) => put(at, callTo(at, to));

  code(NPC_TRADE, 'b570 b082 1c05 .... .... 1c06 1c28 .... .... 1c04 6860 2806');
  for (const [name, offset] of [
    ['getField', 0x06],
    ['fadeOut', 0x5e],
    ['leaveMap', 0x6c],
    ['restoreMap', 0x88],
    ['fadeIn', 0x96],
  ] as const)
    jump(NPC_TRADE + offset, AT[name]);
  code(CALL_NPC, 'b5f8 1c07 1c0d 1c18 212c 1c16 9300 .... .... 2100 222c 1c04');
  jump(CALL_NPC + 0x0e, AT.alloc);
  jump(CALL_NPC + 0x3a, AT.call);
  code(AT.wireless, own.wireless);
  jump(AT.wireless + 0x52, AT.initArgs);
  jump(AT.wireless + own.getMon, AT.getMon);
  jump(AT.wireless + own.copyMon, AT.copyMon);
  jump(AT.initArgs + 0x10, AT.getParty);
  code(AT.pokedex, own.pokedex);
  code(AT.memo, own.memo);
  code(AT.removeCapsule, own.capsule);
  code(AT.createFieldTask, PRINTS.createFieldTask[0].print);
  code(AT.setMon, PRINTS.setMon[0].print);
  const overlay: Overlay = { base: OVERLAY, code: new Uint8Array(0x100) };
  fingerprint(own.save).forEach((h, i) => new DataView(overlay.code.buffer).setUint16(0x40 + i * 2, h ?? 0, true));
  put(OVERLAY, overlay.code);

  w(program.freeFrom, FREE.from);
  w(program.freeTo, FREE.to);
  w(FIELD + program.field.save, SAVE);
  w(PARTY, 6);
  w(PARTY + 4, mons.length);
  mons.forEach((m, i) => put(PARTY + 8 + i * MON, m));
  encodeText4('Lira').forEach((c, i) => half(PROFILE + i * 2, c));
  w(PROFILE + 16, 1234);
  ram[PROFILE + 24 - BASE] = 1;

  const memory: Memory = {
    regions: () => [{ name: 'main', base: BASE, size: ram.length }],
    read: (_: string, part = { address: BASE, length: ram.length }) => {
      const off = part.address - BASE;
      if (off < 0 || off + part.length > ram.length) return null;
      return new MemoryView({ name: 'main', base: part.address, size: part.length }, ram.subarray(off, off + part.length));
    },
    write: (_: string, address: number, bytes: Uint8Array) => (put(address, bytes), true),
    writeCode: (_: string, pieces: readonly { address: number; bytes: Uint8Array }[]) => (pieces.forEach((p) => put(p.address, p.bytes)), true),
  } as never;

  const log: string[] = [];
  /** Las tareas del mapa, una llamada desde otra: corre la última. */
  const tasks: { func: number; env: number }[] = [];
  const state = { call: null as GameCall | null, saves: [1, 1], occupied: false, inMap: true, blockTask: false, map: 60 };
  const speciesAt = (at: number) => decodePartyPk4(ram.slice(at - BASE, at - BASE + MON))?.species;
  const calls = new Map<number, (a: Uint32Array) => number | void>([
    [AT.getField, () => FIELD],
    [AT.fadeOut, () => void log.push('fadeOut')],
    [AT.leaveMap, () => void log.push('leaveMap')],
    [AT.restoreMap, () => void log.push('restoreMap')],
    [AT.fadeIn, () => void log.push('fadeIn')],
    [AT.alloc, (a) => (ram.fill(0xaa, HEAP - BASE, HEAP - BASE + a[1]), HEAP)],
    [
      AT.initArgs,
      (a) => {
        for (const [offset, at] of [
          [program.trade.profile, 0x400],
          [program.trade.mine, 0x500],
          [program.trade.received, 0x600],
        ])
          w(HEAP + offset, HEAP + at);
        log.push(`args ${a[0] - HEAP}`);
      },
    ],
    [AT.call, (a) => void tasks.push({ func: a[1], env: a[2] })],
    [AT.getParty, (a) => (expect(a[0]).toBe(SAVE), PARTY)],
    [AT.getMon, (a) => a[0] + 8 + a[1] * MON],
    [AT.copyMon, (a) => put(a[1], ram.slice(a[0] - BASE, a[0] - BASE + MON))],
    [AT.setMon, (a) => void log.push(`dato ${a[1]} = ${r(a[2])}`)],
    [AT.memo, (a) => void log.push(`memo ${a[2]} ${a[3]} ${r(a[13])} de ${r(a[1] + 16)}`)],
    [AT.removeCapsule, () => void log.push('sin sellos')],
    [AT.pokedex, (a) => void log.push(`pokedex ${speciesAt(a[1])}`)],
    [SAVE_GAME, () => (log.push(`guarda ${speciesAt(PARTY + 8)}`), state.saves.shift())],
    [
      AT.wireless,
      () => {
        const step = r(HEAP);
        if (step === program.trade.finish) return 1;
        if (step === program.trade.scene) {
          log.push(
            `escena ${speciesAt(r(HEAP + program.trade.mine))} por ${speciesAt(r(HEAP + program.trade.received))}, hueco ${r(HEAP + program.trade.slot)}`,
          );
          w(HEAP, program.trade.after);
        } else throw new Error('ha abierto la pantalla de elegir');
        return 0;
      },
    ],
  ]);
  const step = () => {
    if (state.call) {
      const { args, func } = state.call;
      state.call = null;
      expect(func).toBe(AT.createFieldTask);
      if (!state.blockTask) tasks.push({ func: args[1], env: args[2] });
    }
    const task = tasks.at(-1);
    if (!task) return;
    const regs = new Uint32Array(16);
    [regs[0], regs[13]] = [TASK, STACK - 64];
    runThumb({ r: regs, load16: (a) => dv.getUint16(a - BASE, true), load32: r, store32: w, calls }, task.func, 5000);
    if (regs[0] === 1) tasks.splice(tasks.indexOf(task), 1);
  };
  const caller = { start: (_task: number, call: GameCall) => ((state.call = call), true), running: () => state.call !== null };
  const trade = new GameTrade({
    program,
    texts: texts.es,
    memory,
    region: 'main',
    field: () => (state.inMap ? ({ at: FIELD, map: state.map, busy: tasks.length > 0, playerTask: TASK } as Field) : null),
    caller: caller as never,
    save: () => ({ party: PARTY, profile: PROFILE }),
    saveCode: async () => overlay,
    occupied: () => state.occupied,
  });
  const ready = async () => (await Promise.resolve(), await Promise.resolve(), trade);
  const team = () => mons.map((_, i) => speciesAt(PARTY + 8 + i * MON));
  return { ram, trade, ready, step, state, log, tasks, team, memory, put, half };
}

const incoming = toWire(raw({ ...graveler, pid: 0x3333, nickname: 'ONIX', species: 95 }));
const prepared = async (w: ReturnType<typeof world>, slot = 0, received = incoming) => {
  await w.ready();
  const ok = w.trade.prepare(slot, w.trade.party()![slot].wire, received, friend);
  w.step();
  return ok;
};

describe('encontrar las funciones del intercambio', () => {
  test.each([HGSS, 'platinum', 'diamond', 'pearl'])('por su huella, sin direcciones escritas: %s', (id) => {
    const w = world(undefined, id);
    expect(findTradeCode(w.memory.read('main')!)).toEqual(AT);
  });
  test('si una no está, o no llama a nada donde debe, no hay intercambios', async () => {
    for (const at of [NPC_TRADE, CALL_NPC, AT.wireless, AT.memo, NPC_TRADE + 0x5e, AT.initArgs + 0x10]) {
      const w = world();
      w.half(at, 0);
      expect(findTradeCode(w.memory.read('main')!)).toBeNull();
      expect((await w.ready()).status().busy).toBe(texts.es.noTrade);
    }
  });
  test('la de guardar, en el trozo del mapa', () => {
    expect(findSaveGame({ base: OVERLAY, code: new Uint8Array(0x100) })).toBeNull();
  });
});

describe('un intercambio', () => {
  test.each([HGSS, 'platinum', 'diamond'])('para el mapa sin tocar nada, y con la orden guarda, enseña la escena, guarda y vuelve: %s', async (id) => {
    const w = world(undefined, id);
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
    expect(w.log).toEqual(['dato 9 = 70', 'memo 5 0 11 de 77', 'sin sellos', 'pokedex 95', 'guarda 95', 'fadeOut']);
    w.trade.cancel(); // ya no se puede
    expect(w.trade.state()).toBe('trading');
    w.log.length = 0;
    for (let i = 0; i < 12 && w.trade.state() === 'trading'; i++) w.step();
    expect(w.log).toEqual(['leaveMap', 'args 4', 'escena 75 por 95, hueco 0', 'restoreMap', 'guarda 95', 'fadeIn']);
    expect([w.trade.state(), w.trade.locked, w.tasks.length]).toEqual(['done', false, 0]);
  });

  test('otro detrás, con el mismo bloque', async () => {
    const w = world();
    await prepared(w);
    w.trade.state();
    w.trade.go();
    for (let i = 0; i < 12; i++) w.step();
    expect(w.trade.state()).toBe('done');
    w.state.saves.push(1, 1);
    expect(await prepared(w, 1)).toBe(true);
    expect(w.trade.state()).toBe('held');
    w.trade.go();
    for (let i = 0; i < 12; i++) w.step();
    expect([w.trade.state(), w.team()]).toEqual(['done', [95, 95]]);
  });

  test('si falla el primer guardado y el último sale bien, está guardado', async () => {
    const w = world();
    w.state.saves = [0, 1];
    await prepared(w);
    w.trade.state();
    w.trade.go();
    for (let i = 0; i < 12; i++) w.step();
    expect(w.trade.state()).toBe('done');
  });

  test('si el juego no guarda, lo dice', async () => {
    const w = world();
    w.state.saves = [1, 0];
    await prepared(w);
    w.trade.state();
    w.trade.go();
    for (let i = 0; i < 12; i++) w.step();
    expect(w.trade.state()).toBe('unsaved');
  });

  test('un huevo llega sin tocarle la amistad, que en él es lo que le falta para salir', async () => {
    const w = world();
    await prepared(w, 0, toWire(raw({ ...rattata, egg: true })));
    w.trade.state();
    w.trade.go();
    w.step();
    expect(w.log.some((l) => l.startsWith('dato'))).toBe(false);
  });
});

describe('soltar el juego', () => {
  test('al cancelar', async () => {
    const w = world();
    await prepared(w);
    w.trade.cancel();
    w.step();
    expect([w.trade.state(), w.tasks.length, w.team(), w.log]).toEqual(['idle', 0, [75, 19], []]);
  });
  test('solo, si la app deja de preguntar', async () => {
    const w = world();
    await prepared(w);
    for (let i = 0; i < 400; i++) w.step();
    expect(w.tasks).toHaveLength(0);
    expect(w.trade.go()).toBe(false);
    expect(w.trade.state()).toBe('idle');
  });
  test('si otra tarea del mapa se adelanta, no se queda esperando', async () => {
    const w = world();
    w.state.blockTask = true;
    await prepared(w);
    expect(w.trade.state()).toBe('holding');
    for (let i = 0; i < 100; i++) w.trade.state();
    expect(w.trade.state()).toBe('idle');
  });
  test('si reinician la consola en marcha, no se sabe cómo ha acabado', async () => {
    const w = world();
    await prepared(w);
    w.trade.state();
    w.trade.go();
    w.ram.fill(0, FREE.to - FROM_END - BASE, FREE.to - BASE);
    expect([w.trade.state(), w.trade.locked]).toEqual(['failed', false]);
  });
});

describe('cuándo no se puede', () => {
  test('fuera del mapa, con algo en marcha o en un combate', async () => {
    const w = world();
    expect(w.trade.status().busy).toBe(texts.es.tradeBusy); // aún leyendo la ROM
    await w.ready();
    expect(w.trade.status()).toEqual({ rules: 'gen4', format: 'pk4', trainer: { name: 'Lira', id: 1234, female: true }, busy: null });
    w.state.occupied = true;
    expect(w.trade.status().busy).toBe(texts.es.tradeBusy);
    w.state.occupied = false;
    w.state.inMap = false;
    expect(w.trade.status().busy).toBe(texts.es.tradeBusy);
  });
  test('en el Subsuelo de Sinnoh, donde el juego ya usa la conexión', async () => {
    const w = world(undefined, 'platinum');
    const t = await w.ready();
    expect(t.status().busy).toBeNull();
    w.state.map = 2;
    expect(t.status().busy).toBe(texts.es.tradeUnderground);
    expect(await prepared(w)).toBe(false);
  });
  test('con el sitio ocupado por otra cosa', async () => {
    const w = world();
    w.put(FREE.to - FROM_END + 8, Uint8Array.of(1));
    expect(await prepared(w)).toBe(false);
  });
  test('si el Pokémon ya no es el que se ofreció', async () => {
    const w = world();
    const t = await w.ready();
    const { wire } = t.party()![0];
    w.put(PARTY + 8, raw({ ...graveler, hp: 1 }));
    expect(t.prepare(0, wire, incoming, friend)).toBe(false);
    expect(t.prepare(5, wire, incoming, friend)).toBe(false);
  });
});

describe('qué se puede dar y recibir', () => {
  const t = texts.es;
  test('nunca el último que puede luchar', async () => {
    const mons = [raw(graveler), raw({ ...rattata, hp: 0 }), raw({ ...rattata, egg: true })];
    expect((await world(mons).ready()).party()!.map((m) => m.blocked)).toEqual([t.tradeLast, null, null]);
  });
  test('ni con carta, ni roto, ni el Pichu de la oreja picuda', async () => {
    const trade = await world().ready();
    const why = (mon: Partial<PartyMon>, o?: Parameters<typeof rawPk4>[1]) => trade.refuses(toWire(raw({ ...rattata, ...mon }, o)));
    expect(why({})).toBeNull();
    expect(why({ item: 137 })).toBe(t.tradeMail);
    expect(why({ item: 148 })).toBe(t.tradeMail);
    expect(why({ species: 172, form: 1 })).toBe(t.tradePichu);
    expect(why({ species: 172 })).toBeNull();
    expect(why({}, { language: 0 })).toBe(t.tradeBroken);
    expect(trade.refuses({ protocol: 1, format: 'pk4', data: 'AAAA' })).toBe(t.tradeBroken);
    expect(trade.refuses({ ...toWire(raw(rattata)), format: 'pk5' })).toBe(t.tradeBroken);
  });
  test('ni lo que no existe en este juego: cada uno tiene los suyos', async () => {
    const [ORB, SECRET_KEY, SPORT_BALL, UNUSED] = [112, 467, 499, 120];
    const why = async (id: string, mon: Partial<PartyMon>) => (await world(undefined, id).ready()).refuses(toWire(raw({ ...rattata, ...mon })));
    for (const id of [HGSS, 'platinum', 'diamond', 'pearl']) {
      expect(await why(id, { item: 229 }), id).toBeNull();
      expect(await why(id, { item: UNUSED }), id).toBe(t.tradeItem);
      expect(await why(id, { item: 600 }), id).toBe(t.tradeItem);
      for (const species of [479, 487, 492]) expect(await why(id, { species }), id).toBeNull();
    }
    expect([await why(HGSS, { item: SPORT_BALL }), await why('platinum', { item: SPORT_BALL })]).toEqual([null, t.tradeItem]);
    expect([await why('platinum', { item: SECRET_KEY }), await why('diamond', { item: SECRET_KEY })]).toEqual([null, t.tradeItem]);
    expect([await why('platinum', { item: ORB }), await why('diamond', { item: ORB }), await why('pearl', { item: ORB })]).toEqual([
      null,
      t.tradeItem,
      t.tradeItem,
    ]);
    // Rotom, Giratina y Shaymin cambian de forma desde Platino.
    for (const species of [479, 487, 492]) {
      expect(await why(HGSS, { species, form: 1 })).toBeNull();
      expect(await why('platinum', { species, form: 1 })).toBeNull();
      expect(await why('diamond', { species, form: 1 })).toBe(t.tradeForm);
    }
    expect(await why('diamond', { species: 201, form: 5 })).toBeNull(); // Unown
  });
  test('el que el juego tiene a medio descifrar sigue como estaba', async () => {
    const w = world();
    const t = await w.ready();
    const before = t.party();
    w.ram.fill(3, PARTY + 8 + 8 - BASE, PARTY + 8 + 40 - BASE);
    expect(t.party()).toEqual(before);
    expect(decodePartyPk4(fromWire(before![0].wire))?.species).toBe(75);
  });
});
