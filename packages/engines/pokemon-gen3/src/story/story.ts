// La historia de una partida de Esmeralda (ADR 0030): dónde está cada dato y cómo se escribe. Cuándo se da un jefe y qué
// cambia lo decide `gameStory`, de la familia.
import { EMULATOR, type PortRegistry, unavailable } from '@ss-link/core';
import { decodeText3, gameStory, nameBosses, type Story, type StoryRun, type StorySave, TMS_GEN3 } from '@ss-link/family-pokemon';
import { program } from '../game';
import { readField } from '../overworld/field';
import { type Game, steady, u32, view } from '../readers';
import { BOSSES } from './bosses';
import { lastSaved } from './saved-game';
import { TRAINERS } from './trainers';

const { profile, bag, vars, trainerFlag, badgeFlag, most, pcItems } = program.story;
const { flags } = program.items;
const BADGES = 8;
/** Lo que se lee del primer bloque: de los objetos del PC a las variables. */
const FROM = pcItems.at;
const SIZE = vars.at + vars.count * 2 - FROM;

type PocketName = keyof typeof bag;
/** En qué bolsillo va cada objeto, por su número: los tramos, del último al primero. */
const POCKET_OF: readonly (readonly [number, PocketName])[] = [
  [347, 'key'],
  [289, 'machines'],
  [259, 'key'],
  [176, 'items'],
  [133, 'berries'],
  [13, 'items'],
  [1, 'balls'],
];
const pocketOf = (item: number) => POCKET_OF.find(([from]) => item >= from)![1];

/** Los trozos que se pueden cambiar: se escribe de vuelta solo el que haya cambiado, entero. */
const PARTS: readonly (readonly [number, number])[] = [
  ...Object.values(bag).map((p) => [p.at, p.slots * 4] as const),
  [flags.at, flags.size],
  [vars.at, vars.count * 2],
];

class Save implements StorySave {
  private readonly before: Uint8Array;
  private readonly bytes: Uint8Array;
  private readonly dv: DataView;
  private readonly profile: DataView;
  /** Las cantidades de la bolsa van con esto por encima. */
  private readonly key: number;

  /** `one`: el primer bloque, desde `FROM`; `two`, el principio del segundo. `write`: lleva un trozo al juego, por su sitio en el primero. */
  constructor(
    one: Uint8Array,
    private readonly two: Uint8Array,
    private readonly write: (at: number, bytes: Uint8Array) => void = () => {},
  ) {
    this.before = one;
    this.bytes = one.slice();
    this.dv = new DataView(this.bytes.buffer);
    this.profile = new DataView(two.buffer, two.byteOffset, two.byteLength);
    this.key = this.profile.getUint16(profile.key, true);
  }

  private u16 = (at: number) => this.dv.getUint16(at - FROM, true);
  private put16 = (at: number, value: number) => this.dv.setUint16(at - FROM, value, true);

  commit(): void {
    for (const [at, size] of PARTS) {
      const now = this.bytes.slice(at - FROM, at - FROM + size);
      if (now.some((x, i) => x !== this.before[at - FROM + i])) this.write(at, now);
    }
  }

  run(): StoryRun | null {
    const name = decodeText3(this.two.subarray(profile.name, profile.name + profile.nameSize));
    return name ? { story: program.world, name, trainerId: this.profile.getUint32(profile.trainerId, true) } : null;
  }
  /** Lo que cambia es de quién es la casa del rival. */
  edition = () => (this.two[profile.gender] === 1 ? 'female' : 'male');

  flag = (flag: number) => ((this.bytes[flags.at + (flag >> 3) - FROM] >> (flag & 7)) & 1) === 1;
  setFlag(flag: number, on = true): void {
    const at = flags.at + (flag >> 3) - FROM;
    const bit = 1 << (flag & 7);
    this.bytes[at] = on ? this.bytes[at] | bit : this.bytes[at] & ~bit;
  }
  badges = () => Array.from({ length: BADGES }, (_, i) => +this.flag(badgeFlag + i) << i).reduce((a, b) => a | b);
  giveBadge = (bit: number) => this.setFlag(badgeFlag + bit);
  hasBeaten = (trainer: number) => this.flag(trainerFlag + trainer);
  beat = (trainer: number, on = true) => this.setFlag(trainerFlag + trainer, on);

  variable = (id: number) => this.u16(vars.at + 2 * (id - vars.first));
  setVar = (id: number, value: number) => this.put16(vars.at + 2 * (id - vars.first), value);

  /** Los huecos de un bolsillo, también los vacíos: el juego los rellena, y ordena al abrir la bolsa. */
  private slots(name: PocketName) {
    const { at, slots } = bag[name];
    return Array.from({ length: slots }, (_, i) => ({ at: at + 4 * i, item: this.u16(at + 4 * i), quantity: this.u16(at + 4 * i + 2) ^ this.key }));
  }
  private put(at: number, item: number, quantity: number): void {
    this.put16(at, item);
    this.put16(at + 2, quantity ^ this.key);
  }

  hasItem = (item: number) =>
    this.slots(pocketOf(item)).some((s) => s.item === item) || Array.from({ length: pcItems.slots }, (_, i) => this.u16(pcItems.at + 4 * i)).includes(item);
  fitsItems = (items: number[]) =>
    (Object.keys(bag) as PocketName[]).every((name) => items.filter((i) => pocketOf(i) === name).length <= this.slots(name).filter((s) => !s.item).length);
  addItem = (item: number) => void this.addBonus(item, 1);
  removeItem(item: number): void {
    for (const s of this.slots(pocketOf(item))) if (s.item === item) this.put(s.at, 0, 0);
  }
  /** Las MT se gastan: si ya hay, se suma otra. */
  addTm = (item: number) => this.addBonus(item, 1);
  addBonus(item: number, quantity: number): boolean {
    const name = pocketOf(item);
    const max = name === 'berries' ? most.berries : most.other;
    const slots = this.slots(name);
    const at = slots.find((s) => s.item === item && s.quantity + quantity <= max) ?? slots.find((s) => !s.item);
    // Las MT y las bayas solo ocupan un hueco cada una.
    if (!at || (!at.item && (name === 'machines' || name === 'berries') && slots.some((s) => s.item === item))) return false;
    this.put(at.at, item, (at.item ? at.quantity : 0) + quantity);
    return true;
  }

  /** Cada cosa en su bolsillo, y en cantidades que caben: también dice que la clave es la buena. */
  bagLooksRight = () =>
    (Object.keys(bag) as PocketName[]).every((name) =>
      this.slots(name).every((s) => !s.item || (pocketOf(s.item) === name && s.quantity > 0 && s.quantity <= (name === 'berries' ? most.berries : most.other))),
    );
}

export function createStory(game: Game, ports: PortRegistry): Story {
  const { memory, region, version, texts } = game;
  /** Sin rutina de VBlank, el juego puede estar cambiando los bloques de sitio. */
  const settled = () => u32(game, version.main + program.vblank) !== 0;
  const open = steady<{ save: Save; map: number }>(game, () => {
    const [one, two] = [u32(game, version.saveBlock1), u32(game, version.saveBlock2)];
    const now = one && two ? view(game, one, FROM + SIZE)?.raw : null;
    const who = now && view(game, two, profile.size)?.raw;
    if (!now || !who) return unavailable(texts.cannotRead);
    const save = new Save(now.slice(FROM), who, (at, bytes) => void memory.write(region, one + at, bytes));
    const { place } = program;
    return save.run() ? { save, map: (now[place.group] << 8) | now[place.map] } : unavailable(texts.notStarted);
  });

  return gameStory(
    { bosses: nameBosses(BOSSES, texts.story, TMS_GEN3), trainers: TRAINERS },
    {
      open,
      saved() {
        const sram = ports.get(EMULATOR)?.saveRam();
        if (!sram) return unavailable(texts.unreadableSavedGame);
        const last = lastSaved(sram);
        return last && new Save(last.block1.slice(FROM, FROM + SIZE), last.block2);
      },
      free() {
        const field = settled() ? readField(game) : null;
        return field !== null && !field.busy;
      },
    },
  );
}
