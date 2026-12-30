// Una GBA de mentira: su RAM, con la partida de Esmeralda puesta a mano, y una ROM con lo justo para reconocerla.
import { MEMORY, type Memory, MemoryView, PortRegistry, ROM, type RomInfo, type RomReader, romBytes, type Session, startSession } from '@ss-link/core';
import { encodePartyPk3, type PartyMon } from '@ss-link/family-pokemon';
import { gbaSystem } from '@ss-link/system-gba';
import { gen3Engine } from '../index';
import { type Address, type GameVersion, loadVersions } from '../versions';

const ZONES = [
  { base: 0x0200_0000, size: 0x4_0000 },
  { base: 0x0300_0000, size: 0x8000 },
];
/** Donde los deja el juego al empezar. Después los va cambiando de sitio. */
export const BLOCK1 = 0x0202_5a48;
export const BLOCK2 = 0x0202_4a9c;
const PARTY_BYTES = 100;

export class FakeGame {
  protected readonly zones = ZONES.map(({ base, size }) => ({ base, data: new Uint8Array(size) }));
  readonly memory: Memory;
  /** Si el emulador ya ha dado un fotograma: antes no hay memoria. */
  on = true;
  /** Cuántas veces se ha cambiado el código. */
  codeWrites = 0;

  constructor(readonly version: GameVersion = loadVersions()[0]) {
    const region = gbaSystem.memoryMap[0];
    this.memory = {
      regions: () => [region],
      read: (_name, part) => {
        const zone = part && this.zones.find((z) => part.address >= z.base && part.address + part.length <= z.base + z.data.length);
        if (!zone || !this.on) return null;
        const at = part.address - zone.base;
        return new MemoryView({ name: region.name, base: part.address, size: part.length }, zone.data.slice(at, at + part.length));
      },
      write: (_name, address, bytes) => {
        this.set(address, bytes);
        return true;
      },
      writeCode: (_name, pieces) => {
        this.codeWrites++;
        pieces.forEach((p) => this.set(p.address, p.bytes));
        return true;
      },
      checkpoint: () => null,
    };
  }

  /** Con la ROM a la vista, vacía: para lo que cambia el código. */
  cartridge(): this {
    this.zones.push({ base: 0x0800_0000, data: new Uint8Array(0x0100_0000).fill(0xff) });
    return this;
  }

  set(address: number, bytes: ArrayLike<number>): void {
    const zone = this.zones.find((z) => address >= z.base && address < z.base + z.data.length)!;
    zone.data.set(bytes, address - zone.base);
  }

  word(address: number, value: number): void {
    this.set(address, new Uint8Array(Uint32Array.of(value).buffer));
  }

  /** En la pantalla de título, con la partida del cartucho ya cargada. */
  title(): this {
    this.word(this.version.mapHeader, 0);
    this.vblank(true);
    this.blocks(BLOCK1, BLOCK2);
    return this;
  }

  /** En la partida, en ese mapa y esa casilla. */
  playing(group: number, map: number, x: number, y: number): this {
    this.title().word(this.version.mapHeader, 0x0844_681c);
    this.place(BLOCK1, group, map, x, y);
    return this;
  }

  blocks(one: number, two = BLOCK2): void {
    this.word(this.version.saveBlock1, one);
    this.word(this.version.saveBlock2, two);
  }

  place(block: number, group: number, map: number, x: number, y: number): void {
    this.set(block, new Uint8Array(Int16Array.of(x, y).buffer));
    this.set(block + 4, [group, map]);
  }

  /** El juego se queda sin esa rutina mientras cambia los bloques de sitio, y en algunas cargas. */
  vblank(on: boolean): void {
    this.word(this.version.main + 0x0c, on ? 0x0808_63a5 : 0);
  }

  party(mons: readonly (PartyMon | Uint8Array)[], count = mons.length): void {
    this.set(this.version.partyCount, [count]);
    mons.forEach((m, i) => this.set(this.version.party + i * PARTY_BYTES, m instanceof Uint8Array ? m : encodePartyPk3(m)));
  }

  /** En un combate. `field`: el hueco de cada combatiente (el tuyo, el rival, tu segundo y su segundo), o null si aún no lo ha puesto. */
  battle({
    flags = 0,
    foes,
    field = [0, 0],
    opponents = [0, 0],
  }: {
    flags?: number;
    foes: readonly (PartyMon | Uint8Array | null)[];
    field?: readonly (number | null)[];
    opponents?: readonly [number, number];
  }): this {
    const { version } = this;
    const half = (values: readonly number[]) => new Uint8Array(Uint16Array.from(values).buffer);
    this.inBattle(true);
    this.word(version.battleFlags, flags);
    this.set(version.enemyParty, new Uint8Array(6 * PARTY_BYTES));
    foes.forEach((m, i) => m && this.set(version.enemyParty + i * PARTY_BYTES, m instanceof Uint8Array ? m : encodePartyPk3(m)));
    this.set(
      version.battlerPositions,
      [0, 1, 2, 3].map((i) => (field[i] == null ? 0xff : i)),
    );
    this.set(version.battlerSlots, half([0, 1, 2, 3].map((i) => field[i] ?? 0)));
    this.set(version.opponents, half(opponents));
    // Los datos de cada uno llegan algo después que su puesto: hasta entonces siguen los de antes.
    [0, 2].forEach((i) => field[i] != null && this.word(version.battlers + i * 0x58 + 0x48, this.pidAt(version.party + field[i]! * PARTY_BYTES)));
    return this;
  }

  private pidAt(address: number): number {
    return this.memory.read('main', { address, length: 4 })!.u32(address)!;
  }

  /** Al acabar, el juego solo cambia esto: lo demás se queda como estaba. */
  inBattle(on: boolean): void {
    this.set(this.version.main + 0x439, [on ? 2 : 0]);
  }

  /** Escribe en el primer bloque de la partida, o en el segundo. */
  saved(at: number, bytes: ArrayLike<number>, block: 1 | 2 = 1): void {
    this.set((block === 1 ? BLOCK1 : BLOCK2) + at, bytes);
  }

  /** `caught` y `seen`: números de la Pokédex nacional. */
  dex(caught: readonly number[], seen: readonly number[]): void {
    for (const [at, list] of [
      [0x28, caught],
      [0x5c, seen],
    ] as const) {
      const bits = new Uint8Array(52);
      for (const n of list) bits[(n - 1) >> 3] |= 1 << ((n - 1) & 7);
      this.set(BLOCK2 + at, bits);
    }
  }
}

export const romInfo = (version: GameVersion, change: Partial<RomInfo> = {}): RomInfo => ({
  sha1: version.sha1,
  systemId: gbaSystem.id,
  header: { title: 'POKEMON EMER', gameCode: version.gameCode },
  ...change,
});

/** Una ROM de ese código, con el programa de la versión o con `moved` en otra dirección. */
export function fakeRom(version: GameVersion, moved?: Address) {
  const rom = new Uint8Array(0x17_0000);
  const dv = new DataView(rom.buffer);
  rom.set(
    [...('POKEMON EMER' + version.gameCode)].map((c) => c.charCodeAt(0)),
    0xa0,
  );
  rom[0xb2] = 0x96;
  for (const [name, at] of Object.entries(version.usedAt) as [Address, number][]) dv.setUint32(at, version[name] + (name === moved ? 0x20 : 0), true);
  return romBytes(rom);
}

export function sessionOf(game: FakeGame | null, info = romInfo(game?.version ?? loadVersions()[0]), rom?: RomReader): Session {
  const ports = new PortRegistry();
  if (game) ports.set(MEMORY, game.memory);
  if (rom) ports.set(ROM, rom);
  return startSession({ rom: info, match: gen3Engine.identify(info) }, { systems: [gbaSystem], families: [], engines: [gen3Engine], features: [] }, ports);
}
