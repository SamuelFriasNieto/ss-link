// La historia de una partida de X o Y (ADR 0030): dónde está cada dato y cómo se escribe. Cuándo se da un jefe y qué cambia lo
// decide `gameStory`, de la familia.
import { unavailable } from '@ss-link/core';
import { decodeName6, gameStory, nameBosses, type Story, type StoryRun, type StorySave } from '@ss-link/family-pokemon';
import { mapItems, program } from '../game';
import { readField } from '../overworld/field';
import { bytes, follow, type Game, running } from '../readers';
import { hasBlocks } from '../save-file';
import { BOSSES } from './bosses';
import { TRAINERS } from './trainers';

const { blocks, id: storyId, profile, badges, vars, flags, trainerFlag, pockets } = program.story;
type Name = keyof typeof blocks;
const NAMES = Object.keys(blocks) as Name[];

const ONE_KIND_MAX = 999;

/** Las MT (01 a 92, 93 a 95 y 96 a 100) y las MO. */
const MACHINES = [
  [328, 425],
  [618, 620],
  [690, 694],
] as const;
const isMachine = (item: number) => MACHINES.some(([from, to]) => item >= from && item <= to);
const isBerry = (item: number) => (item >= 149 && item <= 212) || (item >= 686 && item <= 688);
/** De lo que regalan los jefes, lo que va con las medicinas. */
const isMedicine = (item: number) => item >= 17 && item <= 54;

type Pocket = (typeof pockets)[keyof typeof pockets];
interface Slot {
  item: number;
  quantity: number;
}

class Save implements StorySave {
  private readonly parts: Record<Name, DataView>;

  /** `part`: cada bloque, entero. `write`: lleva un trozo de un bloque al juego. */
  constructor(
    private readonly part: (name: Name) => Uint8Array,
    private readonly write: (name: Name, at: number, bytes: Uint8Array) => void = () => {},
  ) {
    this.parts = Object.fromEntries(NAMES.map((name) => [name, new DataView(Uint8Array.from(part(name)).buffer)])) as Record<Name, DataView>;
  }

  commit(): void {
    for (const name of NAMES) {
      const [before, now] = [this.part(name), new Uint8Array(this.parts[name].buffer)];
      const from = now.findIndex((x, i) => x !== before[i]);
      const last = now.findLastIndex((x, i) => x !== before[i]);
      if (from >= 0) this.write(name, from, now.slice(from, last + 1));
    }
  }

  run(): StoryRun | null {
    const { trainer } = this.parts;
    const name = decodeName6(Uint16Array.from({ length: profile.nameChars }, (_, i) => trainer.getUint16(profile.name + i * 2, true)));
    return name ? { story: storyId, name, trainerId: trainer.getUint32(profile.trainerId, true) } : null;
  }
  /** Lo que deja un jefe es igual en los dos juegos. */
  edition = () => undefined;

  badges = () => this.parts.misc.getUint8(badges);
  giveBadge = (bit: number) => this.parts.misc.setUint8(badges, this.badges() | (1 << bit));

  private isFlag = (flag: number) => flag > 0 && flag < mapItems.flags.count;
  flag = (flag: number) => this.isFlag(flag) && ((this.parts.events.getUint8(flags + (flag >> 3)) >> (flag & 7)) & 1) === 1;
  setFlag(flag: number, on = true): void {
    if (!this.isFlag(flag)) return;
    const [at, bit] = [flags + (flag >> 3), 1 << (flag & 7)];
    const now = this.parts.events.getUint8(at);
    this.parts.events.setUint8(at, on ? now | bit : now & ~bit);
  }
  hasBeaten = (trainer: number) => this.flag(trainerFlag + trainer);
  beat = (trainer: number, on = true) => this.setFlag(trainerFlag + trainer, on);

  variable = (id: number) => this.parts.events.getUint16(2 * (id - vars.first), true);
  setVar(id: number, value: number): void {
    const at = 2 * (id - vars.first);
    if (at >= 0 && at < flags) this.parts.events.setUint16(at, value, true);
  }

  private content = ({ at, slots }: Pocket): Slot[] =>
    Array.from({ length: slots }, (_, i) => ({
      item: this.parts.bag.getUint16(at + 4 * i, true),
      quantity: this.parts.bag.getUint16(at + 4 * i + 2, true),
    })).filter((s) => s.item !== 0);
  /** Escribe un bolsillo sin huecos en medio, como los deja el juego. */
  private fill({ at, slots }: Pocket, content: Slot[]): void {
    for (let i = 0; i < slots; i++) {
      this.parts.bag.setUint16(at + 4 * i, content[i]?.item ?? 0, true);
      this.parts.bag.setUint16(at + 4 * i + 2, content[i]?.quantity ?? 0, true);
    }
  }
  /** Mete algo que no estaba. Como el juego: detrás de lo que haya, también las MT. False si no cabe. */
  private put(pocket: Pocket, slot: Slot): boolean {
    const content = this.content(pocket);
    if (content.length >= pocket.slots) return false;
    this.fill(pocket, [...content, slot]);
    return true;
  }

  /** Lo que un jefe da y hace falta para seguir: una MO o un objeto clave. */
  private needed = (item: number) => (isMachine(item) ? pockets.machines : pockets.key);
  hasItem = (item: number) => this.content(this.needed(item)).some((s) => s.item === item);
  fitsItems = (items: number[]) =>
    [pockets.machines, pockets.key].every((p) => this.content(p).length + items.filter((item) => this.needed(item) === p).length <= p.slots);
  addItem = (item: number) => void this.put(this.needed(item), { item, quantity: 1 });
  addTm = (item: number) => isMachine(item) && !this.hasItem(item) && this.put(pockets.machines, { item, quantity: 1 });

  addBonus(item: number, quantity: number): boolean {
    const pocket = isMedicine(item) ? pockets.medicine : pockets.items;
    const content = this.content(pocket);
    const same = content.find((s) => s.item === item);
    if (!same) return this.put(pocket, { item, quantity });
    if (same.quantity + quantity > ONE_KIND_MAX) return false;
    same.quantity += quantity;
    this.fill(pocket, content);
    return true;
  }

  bagLooksRight = () => {
    const all = (pocket: Pocket, fits: (item: number) => boolean) => this.content(pocket).every((s) => fits(s.item));
    const other = (item: number) => !isMachine(item) && !isBerry(item);
    return all(pockets.machines, isMachine) && all(pockets.berries, isBerry) && [pockets.items, pockets.key, pockets.medicine].every((p) => all(p, other));
  };
}

/** `file`: el archivo de la partida, con lo último que ha guardado el juego (`Emulator.saveRam`). */
export function createStory(game: Game, file: () => Uint8Array | null): Story {
  const { cannotRead, notStarted, story } = game.texts;
  return gameStory(
    { bosses: nameBosses(BOSSES, story), trainers: TRAINERS },
    {
      open() {
        const at = running(game);
        if (typeof at !== 'number') return at;
        const data = follow(game, at + program.gameData);
        const parts = data && NAMES.map((name) => bytes(game, data + blocks[name].memory, blocks[name].size));
        if (!parts || parts.includes(null)) return unavailable(cannotRead);
        const save = new Save(
          (name) => parts[NAMES.indexOf(name)]!,
          (name, offset, now) => void game.memory.write(game.region, data + blocks[name].memory + offset, now),
        );
        return save.run() ? { save, map: readField(game)?.map ?? null } : unavailable(notStarted);
      },
      saved() {
        const now = file();
        if (!now) return unavailable(cannotRead);
        if (!hasBlocks(now, Object.values(blocks))) return null;
        return new Save((name) => now.subarray(blocks[name].at, blocks[name].at + blocks[name].size));
      },
      free: () => readField(game)?.busy === false,
    },
  );
}
