// La historia de una partida de Blanco o Negro (ADR 0030): dónde está cada dato y cómo se escribe. Cuándo se da un jefe y qué
// cambia lo decide `gameStory`, de la familia.
import { EMULATOR, MEMORY, type SessionContext, unavailable } from '@ss-link/core';
import { decodeText5, gameStory, nameBosses, type Story, type StoryRun, type StorySave } from '@ss-link/family-pokemon';
import { program } from '../game';
import type { LiveMap } from '../overworld/overworld';
import { memoryReader, saveIn } from '../readers';
import type { VersionData } from '../versions';
import { BOSSES } from './bosses';
import { lastSaved } from './cartridge';
import { TRAINERS } from './trainers';
import { texts } from '../texts';

const { profile, badges, card, vars, bag, editions, id: storyId } = program.story;
const { flags } = program.save;
/** Lo que se lee y se escribe de la partida: de la mochila a las medallas. */
const FROM = bag.at;
const SIZE = badges + 1 - FROM;

const EOS = 0xffff;
const ONE_KIND_MAX = 999;

/** El orden de las MT y MO en su bolsillo: MT01 a MT92, MT93 a MT95 y las MO. Null, si no es una. */
function machineOrder(item: number): number | null {
  if (item >= 328 && item <= 419) return item - 328;
  if (item >= 618 && item <= 620) return 92 + item - 618;
  return item >= 420 && item <= 425 ? 95 + item - 420 : null;
}
const isMachine = (item: number) => machineOrder(item) !== null;
const isBerry = (item: number) => item >= 149 && item <= 212;

type Pocket = (typeof bag)['machines'];
interface Slot {
  item: number;
  quantity: number;
}

/** Los trozos que se pueden cambiar: se escribe de vuelta solo el que haya cambiado, entero. */
const PARTS: readonly (readonly [number, number])[] = [
  ...[bag.items, bag.key, bag.machines, bag.medicine, bag.berries].map((p) => [p.at, p.slots * 4] as const),
  [card.at, card.size],
  [vars.at, flags + program.items.flags / 8 - vars.at],
  [badges, 1],
];

/** Segundos desde el año 2000 en la hora de aquí, como los cuenta la consola. */
const consoleSeconds = (now: Date) =>
  (Date.UTC(now.getFullYear(), now.getMonth(), now.getDate(), now.getHours(), now.getMinutes(), now.getSeconds()) - Date.UTC(2000, 0, 1)) / 1000;

class Save implements StorySave {
  private readonly before: Uint8Array;
  private readonly bytes: Uint8Array;
  private readonly dv: DataView;

  /** `bytes`: la partida desde `FROM`. `write`: lleva un trozo al juego, por su sitio en la partida. */
  constructor(
    bytes: Uint8Array,
    private readonly write: (at: number, bytes: Uint8Array) => void = () => {},
  ) {
    this.before = bytes;
    this.bytes = bytes.slice();
    this.dv = new DataView(this.bytes.buffer);
  }

  private u8 = (at: number) => this.bytes[at - FROM];
  private u16 = (at: number) => this.dv.getUint16(at - FROM, true);
  private put8 = (at: number, value: number) => void (this.bytes[at - FROM] = value);
  private put16 = (at: number, value: number) => this.dv.setUint16(at - FROM, value, true);

  commit(): void {
    for (const [at, size] of PARTS) {
      const now = this.bytes.slice(at - FROM, at - FROM + size);
      if (now.some((x, i) => x !== this.before[at - FROM + i])) this.write(at, now);
    }
  }

  run(): StoryRun | null {
    if (this.edition() === undefined) return null;
    const units = Array.from({ length: profile.nameChars }, (_, i) => this.u16(profile.name + i * 2));
    const name = units.includes(EOS) ? decodeText5(Uint16Array.from(units)) : '';
    return name ? { story: storyId, name, trainerId: this.dv.getUint32(profile.trainerId - FROM, true) } : null;
  }

  edition = (): string | undefined => editions[this.u8(profile.edition)];

  badges = () => this.u8(badges);
  /** Con la fecha, que enseña la tarjeta de entrenador, y el brillo con el que sale la medalla nueva. */
  giveBadge(bit: number): void {
    const now = new Date();
    this.put8(badges, this.badges() | (1 << bit));
    [now.getFullYear() - 2000, now.getMonth() + 1, now.getDate()].forEach((x, i) => this.put8(card.dates + bit * 4 + i, x));
    this.put16(card.shine + bit * 2, card.newShine);
    this.dv.setUint32(card.last - FROM, consoleSeconds(now), true);
    this.dv.setUint32(card.last + 4 - FROM, 0, true);
  }

  flag = (flag: number) => ((this.u8(flags + (flag >> 3)) >> (flag & 7)) & 1) === 1;
  setFlag(flag: number, on = true): void {
    if (flag <= 0 || flag >= program.items.flags) return;
    const at = flags + (flag >> 3);
    const bit = 1 << (flag & 7);
    this.put8(at, on ? this.u8(at) | bit : this.u8(at) & ~bit);
  }
  hasBeaten = (trainer: number) => this.flag(program.story.trainerFlag + trainer);
  beat = (trainer: number, on = true) => this.setFlag(program.story.trainerFlag + trainer, on);

  private varAt = (id: number) => vars.at + 2 * (id - vars.first);
  variable = (id: number) => this.u16(this.varAt(id));
  setVar(id: number, value: number): void {
    if (id >= vars.first && this.varAt(id) < flags) this.put16(this.varAt(id), value);
  }

  private pocket = ({ at, slots }: Pocket): Slot[] =>
    Array.from({ length: slots }, (_, i) => ({ item: this.u16(at + 4 * i), quantity: this.u16(at + 4 * i + 2) })).filter((s) => s.item !== 0);
  /** Escribe un bolsillo sin huecos en medio, como los deja el juego. */
  private fill({ at, slots }: Pocket, content: Slot[]): void {
    for (let i = 0; i < slots; i++) {
      this.put16(at + 4 * i, content[i]?.item ?? 0);
      this.put16(at + 4 * i + 2, content[i]?.quantity ?? 0);
    }
  }

  /** Lo que un jefe da y hace falta para seguir son MO: van con las MT. */
  hasItem = (item: number) => this.pocket(bag.machines).some((s) => s.item === item);
  fitsItems = (items: number[]) => items.every(isMachine) && this.pocket(bag.machines).length + items.length <= bag.machines.slots;
  addItem = (item: number) => void this.addTm(item);
  addTm(item: number): boolean {
    const machines = this.pocket(bag.machines);
    if (!isMachine(item) || this.hasItem(item) || machines.length >= bag.machines.slots) return false;
    this.fill(
      bag.machines,
      [...machines, { item, quantity: 1 }].sort((a, b) => machineOrder(a.item)! - machineOrder(b.item)!),
    );
    return true;
  }

  /** Bayas y medicinas. Como el juego: las bayas quedan por su número, y una medicina nueva va delante. */
  addBonus(item: number, quantity: number): boolean {
    const pocket = isBerry(item) ? bag.berries : bag.medicine;
    const slots = this.pocket(pocket);
    const same = slots.find((s) => s.item === item);
    if (same ? same.quantity + quantity > ONE_KIND_MAX : slots.length >= pocket.slots) return false;
    if (same) same.quantity += quantity;
    else slots.unshift({ item, quantity });
    this.fill(pocket, isBerry(item) ? slots.sort((a, b) => a.item - b.item) : slots);
    return true;
  }

  bagLooksRight = () => {
    const all = (pocket: Pocket, fits: (item: number) => boolean) => this.pocket(pocket).every((s) => fits(s.item));
    const other = (item: number) => !isMachine(item) && !isBerry(item);
    return all(bag.machines, isMachine) && all(bag.berries, isBerry) && [bag.items, bag.key, bag.medicine].every((p) => all(p, other));
  };
}

/** `watch`: el mapa en marcha, el mismo que vigilan los amigos. */
export function createStory(
  ctx: Pick<SessionContext, 'ports' | 'locale'>,
  version: VersionData,
  watch: { read: LiveMap['field']; unknown: LiveMap['unknown'] },
): Story {
  const t = texts[ctx.locale];
  const memory = ctx.ports.get(MEMORY);
  const region = memory?.regions()[0]?.name;
  if (!memory || region === undefined) throw new Error(t.noMemory);
  const { bytes, u32 } = memoryReader(memory, region);

  return gameStory(
    { bosses: nameBosses(BOSSES, t.story), trainers: TRAINERS },
    {
      // Si no se podrá escribir en la partida, no se ofrece: emparejarse no serviría.
      open() {
        // El vigilante solo sabe lo que ha mirado, y sin amigos en el mapa nadie más lo haría.
        watch.read();
        if (watch.unknown()) return unavailable(t.cannotWriteSave);
        const at = saveIn(u32, version);
        if (at === null) return unavailable(t.noMemory);
        const now = bytes(at + FROM, SIZE);
        const save = now && new Save(now, (offset, data) => void memory.write(region, at + offset, data));
        if (!save?.run()) return unavailable(t.notStartedOrOther);
        const game = u32(version.gamePointer);
        return { save, map: game === null ? null : u32(game + program.location) };
      },
      saved() {
        const sram = ctx.ports.get(EMULATOR)?.saveRam();
        if (!sram) return unavailable(t.unreadableSavedGame);
        const last = lastSaved(sram);
        return last && new Save(last.slice(FROM, FROM + SIZE));
      },
      free() {
        const field = watch.read();
        return field !== null && !field.busy;
      },
    },
  );
}
