// La historia de una partida (ADR 0030): dónde está cada dato y cómo se escribe. Cuándo se da un jefe y qué cambia lo
// decide `gameStory`, de la familia.
import { unavailable } from '@ss-link/core';
import { decodeName6, gameStory, nameBosses, type Story, type StoryRun, type StorySave } from '@ss-link/family-pokemon';
import { mapItems } from '../game';
import { readField } from '../overworld/field';
import type { ProgramData } from '../programs';
import { bytes, follow, type Game, running } from '../readers';
import { hasBlocks } from '../save-file';
import { BOSSES } from './bosses';
import { ORAS_BOSSES, ORAS_TRAINERS } from './oras';
import { TRAINERS } from './trainers';

type Layout = ProgramData['program']['story'];
type Name = keyof Layout['blocks'];
const NAMES: readonly Name[] = ['bag', 'misc', 'trainer', 'events'];
/** Los jefes y los entrenadores corrientes de cada programa. */
const TABLES = { xy: { bosses: BOSSES, trainers: TRAINERS }, oras: { bosses: ORAS_BOSSES, trainers: ORAS_TRAINERS } } as const;

const ONE_KIND_MAX = 999;

/** Las MT (01 a 92, 93 a 95 y 96 a 100) y las MO; la última, Buceo, solo está en Rubí Omega y Zafiro Alfa. */
const MACHINES = [
  [328, 425],
  [618, 620],
  [690, 694],
  [737, 737],
] as const;
const isMachine = (item: number) => MACHINES.some(([from, to]) => item >= from && item <= to);
const isBerry = (item: number) => (item >= 149 && item <= 212) || (item >= 686 && item <= 688);
/** El Prisma Rojo y el Azul. */
const isOrb = (item: number) => item === 534 || item === 535;
/** De lo que regalan los jefes, lo que va con las medicinas. */
const isMedicine = (item: number) => item >= 17 && item <= 54;

type Pocket = Layout['pockets'][keyof Layout['pockets']];
interface Slot {
  item: number;
  quantity: number;
}

class Save implements StorySave {
  private readonly parts: Record<Name, DataView>;

  /** `part`: cada bloque, entero. `write`: lleva un trozo de un bloque al juego. */
  constructor(
    private readonly layout: Layout,
    /** De qué juego es, con la clave de `Boss.editions`. */
    private readonly gameId: string,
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
    const { id: story, profile } = this.layout;
    const name = decodeName6(Uint16Array.from({ length: profile.nameChars }, (_, i) => trainer.getUint16(profile.name + i * 2, true)));
    return name ? { story, name, trainerId: trainer.getUint32(profile.trainerId, true) } : null;
  }
  edition = () => this.gameId;

  badges = () => this.parts.misc.getUint8(this.layout.badges);
  giveBadge = (bit: number) => this.parts.misc.setUint8(this.layout.badges, this.badges() | (1 << bit));

  private isFlag = (flag: number) => flag > 0 && flag < mapItems.flags.count;
  flag = (flag: number) => this.isFlag(flag) && ((this.parts.events.getUint8(this.layout.flags + (flag >> 3)) >> (flag & 7)) & 1) === 1;
  setFlag(flag: number, on = true): void {
    if (!this.isFlag(flag)) return;
    const [at, bit] = [this.layout.flags + (flag >> 3), 1 << (flag & 7)];
    const now = this.parts.events.getUint8(at);
    this.parts.events.setUint8(at, on ? now | bit : now & ~bit);
  }
  hasBeaten = (trainer: number) => this.flag(this.layout.trainerFlag + trainer);
  beat = (trainer: number, on = true) => this.setFlag(this.layout.trainerFlag + trainer, on);

  variable = (id: number) => this.parts.events.getUint16(2 * (id - this.layout.vars.first), true);
  setVar(id: number, value: number): void {
    const at = 2 * (id - this.layout.vars.first);
    if (at >= 0 && at < this.layout.flags) this.parts.events.setUint16(at, value, true);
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

  /** Lo que un jefe da y hace falta para seguir: una MO, un objeto clave o un prisma, que el juego guarda con los objetos. */
  private needed(item: number): Pocket {
    const { machines, items, key } = this.layout.pockets;
    return isMachine(item) ? machines : isOrb(item) ? items : key;
  }
  hasItem = (item: number) => this.content(this.needed(item)).some((s) => s.item === item);
  fitsItems = (items: number[]) =>
    [this.layout.pockets.machines, this.layout.pockets.items, this.layout.pockets.key].every(
      (p) => this.content(p).length + items.filter((item) => this.needed(item) === p).length <= p.slots,
    );
  addItem = (item: number) => void this.put(this.needed(item), { item, quantity: 1 });
  removeItem(item: number): void {
    const pocket = this.needed(item);
    this.fill(
      pocket,
      this.content(pocket).filter((s) => s.item !== item),
    );
  }
  addTm = (item: number) => isMachine(item) && !this.hasItem(item) && this.put(this.layout.pockets.machines, { item, quantity: 1 });

  addBonus(item: number, quantity: number): boolean {
    const pocket = isMedicine(item) ? this.layout.pockets.medicine : this.layout.pockets.items;
    const content = this.content(pocket);
    const same = content.find((s) => s.item === item);
    if (!same) return this.put(pocket, { item, quantity });
    if (same.quantity + quantity > ONE_KIND_MAX) return false;
    same.quantity += quantity;
    this.fill(pocket, content);
    return true;
  }

  bagLooksRight = () => {
    const { pockets } = this.layout;
    const all = (pocket: Pocket, fits: (item: number) => boolean) => this.content(pocket).every((s) => fits(s.item));
    const other = (item: number) => !isMachine(item) && !isBerry(item);
    return all(pockets.machines, isMachine) && all(pockets.berries, isBerry) && [pockets.items, pockets.key, pockets.medicine].every((p) => all(p, other));
  };
}

/** `file`: el archivo de la partida, con lo último que ha guardado el juego (`Emulator.saveRam`). */
export function createStory(game: Game, file: () => Uint8Array | null): Story {
  const { cannotRead, notStarted, story } = game.texts;
  const { gameId, program, programId, saveFile } = game.version;
  const { blocks } = program.story;
  const { bosses, trainers } = TABLES[programId];
  return gameStory(
    { bosses: nameBosses(bosses, story), trainers },
    {
      open() {
        const at = running(game);
        if (typeof at !== 'number') return at;
        const data = follow(game, at + program.gameData);
        const parts = data && NAMES.map((name) => bytes(game, data + blocks[name].memory, blocks[name].size));
        if (!parts || parts.includes(null)) return unavailable(cannotRead);
        const save = new Save(
          program.story,
          gameId,
          (name) => parts[NAMES.indexOf(name)]!,
          (name, offset, now) => void game.memory.write(game.region, data + blocks[name].memory + offset, now),
        );
        return save.run() ? { save, map: readField(game)?.map ?? null } : unavailable(notStarted);
      },
      saved() {
        const now = file();
        if (!now) return unavailable(cannotRead);
        if (!hasBlocks(now, Object.values(blocks), saveFile)) return null;
        return new Save(program.story, gameId, (name) => now.subarray(blocks[name].at, blocks[name].at + blocks[name].size));
      },
      free: () => readField(game)?.busy === false,
    },
  );
}
