// Una partida de Sinnoh de mentira para probar su historia: la misma en Platino y en Diamante, cada una con sus posiciones.
import { type Emulator, EMULATOR, isUnavailable, MEMORY, PortRegistry } from '@ss-link/core';
import { encodeText4, type Story } from '@ss-link/family-pokemon';
import { vi } from 'vitest';
import { hasMap, hasStory, type Program } from '../game';
import { watchField } from '../overworld/field-watch';
import { blockAt } from '../save-block';
import { createStory } from '../story/story';
import { storyTables } from '../story/tables';
import { FakeGame } from './fake-game';
import { texts } from '../texts';

const POINTER = 0x021c0994;
export const BLOCK = 0x02270000;

/** Dónde está cada cosa en el bloque de la partida. Va escrito en cada prueba, aparte de los datos, para no repetir sus errores. */
export interface Layout {
  party: number;
  profile: number;
  vars: number;
  keyItems: number;
  tms: number;
  balls: number;
  location: number;
}

export const trainerFlag = (n: number) => 1360 + n;

/** Pone en marcha la historia de ese programa, con el jugador en `map`. Pide relojes de mentira. */
export function sinnohStory(program: Program, layout: Layout, { map, version }: { map: number; version: number }) {
  const tables = storyTables(program, texts.es);
  if (!tables || !hasMap(program) || !hasStory(program)) throw new Error('Faltan los datos o las tablas de la historia');
  const PROFILE = BLOCK + layout.profile;
  const VARS = BLOCK + layout.vars;
  const FLAGS = VARS + 288 * 2;
  const game = new FakeGame(12, { program });
  const u8 = (at: number, v: number) => (game.ram[at - 0x02000000] = v);
  const dv = new DataView(game.ram.buffer);
  const u16 = (at: number, v: number) => dv.setUint16(at - 0x02000000, v, true);
  game.w(POINTER, BLOCK);
  game.w(BLOCK + layout.party, 6);
  [...encodeText4('MAYA'), 0xffff].forEach((c, i) => u16(PROFILE + i * 2, c));
  game.w(PROFILE + 16, 0x374cacc9);
  u8(PROFILE + 28, version);
  game.enterMap(map, 201, 750);
  const goTo = (to: number) => game.w(BLOCK + layout.location, to);
  goTo(map);
  const at = (f: number) => FLAGS + (f >> 3) - 0x02000000;
  const flag = (f: number) => (game.ram[at(f)] >> (f & 7)) & 1;
  const setFlag = (f: number) => (game.ram[at(f)] |= 1 << (f & 7));
  const variable = (v: number) => dv.getUint16(VARS + 2 * (v - 0x4000) - 0x02000000, true);
  const setVar = (v: number, x: number) => u16(VARS + 2 * (v - 0x4000), x);
  const badges = () => game.ram[PROFILE + 26 - 0x02000000];
  const setBadges = (bits: number) => u8(PROFILE + 26, bits);
  const tms = () => Array.from({ length: 100 }, (_, i) => game.r(BLOCK + layout.tms + 4 * i) & 0xffff).filter((x) => x);
  /** Los objetos de un bolsillo, con cuántos hay de cada uno. */
  const pocket = (at: number, slots: number) =>
    Array.from({ length: slots }, (_, i) => game.r(at + 4 * i))
      .filter((x) => x)
      .map((x) => [x & 0xffff, x >>> 16]);
  const balls = () => pocket(BLOCK + layout.balls, 15);
  const fill = (at: number, items: [number, number][]) => items.forEach(([item, n], i) => game.w(at + 4 * i, item | (n << 16)));
  const ports = new PortRegistry();
  ports.set(MEMORY, game.memory);
  ports.set(EMULATOR, { saveRam: () => new Uint8Array(0x80000) } as Partial<Emulator> as Emulator);
  const story: Story = createStory(
    { locale: 'es', ports, memory: () => game.memory.read('main') },
    blockAt(POINTER, texts.es),
    program,
    tables,
    watchField(game.memory, 'main', program),
  );
  // Unos fotogramas, para que el motor encuentre el mapa del juego.
  for (let i = 0; i < 3; i++) {
    story.run();
    vi.advanceTimersByTime(1000);
  }
  /** Pone la partida en el punto en que el juego ya enfrentaría a ese jefe. */
  const readyFor = (key: string) => {
    for (const r of tables.bosses.find((b) => b.key === key)!.ready ?? []) {
      if ('var' in r) setVar(r.var, Math.max(r.min, variable(r.var)));
      if ('flag' in r) setFlag(r.flag);
    }
  };
  const beaten = () => {
    const list = story.beaten();
    if (isUnavailable(list)) throw new Error(list.reason);
    return list.map((b) => b.key);
  };
  return {
    game,
    story,
    goTo,
    balls,
    fill,
    flag,
    setFlag,
    variable,
    setVar,
    badges,
    setBadges,
    tms,
    readyFor,
    beaten,
    putKeyItem: (item: number) => game.w(BLOCK + layout.keyItems, item | (1 << 16)),
  };
}
