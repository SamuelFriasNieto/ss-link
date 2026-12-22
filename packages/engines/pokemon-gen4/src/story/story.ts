// La historia de una partida de HeartGold/SoulSilver (ADR 0030): qué jefes ha vencido y darle los que haya vencido otra.
// Es lo único del motor que escribe en la partida a propósito, para que se quede al guardar. Por eso solo escribe con el
// mapa en marcha y libre, que es cuando el juego no está en una escena ni guardando.
import { BADGE_BYTES } from '../tables';
import { game } from '../game';
import { EMULATOR, isUnavailable, MEMORY, type MemoryView, type SessionContext, unavailable, type Unavailable } from '@ss-link/core';
import { decodeText4, sameRun, type Story, type StoryBoss, type StoryGift, type StoryRun } from '@ss-link/family-pokemon';
import type { FieldWatch } from '../overworld/field-watch';
import type { LocateBlock } from '../save-block';
import type { SaveLayout } from '../versions';
import { type Boss, BOSSES, type Changes, type Condition } from './bosses';
import { lastSaved } from './cartridge';
import { ORDINARY_TRAINERS } from './trainers';

/**
 * Dónde está cada cosa dentro del bloque de la partida. Como el resto del bloque, es del juego y no de cada versión
 * (ADR 0018): son las partes `PlayerProfile`, `Bag` y `SaveVarsFlags` de pret, cada una seguida de 4 bytes de control.
 * Comprobado con una partida de SoulSilver España.
 */
export const readBadges = (read: (offset: number) => number) =>
  BADGE_BYTES.reduce((bits, offset, i) => bits | (read(offset) << (8 * i)), 0);

export const PROFILE_AT = game.profile.at;
export const PROFILE = game.profile;
const VARS_FLAGS = game.varsFlags;
/** Las marcas, en el bloque de la partida: también las lee `Duel` (ADR 0057). */
export const FLAGS_AT = VARS_FLAGS.at + VARS_FLAGS.vars * 2;
const VARS_FLAGS_SIZE = VARS_FLAGS.vars * 2 + VARS_FLAGS.flags / 8;
/**
 * Los bolsillos de la mochila. Comprobado con lo que hay en una partida de verdad, no solo sumando tamaños: antes del
 * +0x654 van el equipo y los efectos de los zumos de Bonguri, que son 32 bytes fáciles de olvidar. Coinciden con PKHeX.
 */
const ITEM_POCKET = game.itemPocket;
const KEY_POCKET = game.keyPocket;
const TM_POCKET = game.tmPocket;
type Pocket = typeof ITEM_POCKET;
/** MT y MO, por su número de objeto. */
const isMachine = (item: number) => item >= 328 && item <= 427;
/** Los objetos clave de HG/SS van después de las MO. */
const isKeyItem = (item: number) => item >= 428 && item <= 536;
/** Los objetos clave que puede dar un jefe. */
const OUR_KEY_ITEMS = new Set(BOSSES.flatMap((b) => [...(b.steps ?? []), b, b.hg ?? {}, b.ss ?? {}]).flatMap((c: Changes) => (c.items ?? []).map((i) => i.item)));
/** La partida de cada juego lleva su número. Otro valor: no es una partida de HG/SS. */
const VERSION = game.version;
const VERSIONS = Object.values(VERSION);
const TRAINER_FLAG_BASE = game.trainerFlagBase;
const QUANTITY_MAX = 99;
const EOS = 0xffff;

export const STORY_ID = game.storyId;

const trainerFlag = (trainer: number) => TRAINER_FLAG_BASE + trainer;

interface Slot {
  item: number;
  quantity: number;
}
const byNumber = (slots: Slot[]) => slots.sort((a, b) => a.item - b.item);

/** Lo que se lee y se escribe de la partida: del principio del bloque al final de las marcas. */
const SAVE_SIZE = FLAGS_AT + VARS_FLAGS.flags / 8;
/** Los trozos que se pueden cambiar: se escribe de vuelta solo el que haya cambiado, entero. */
const PARTS = [
  [PROFILE.at, PROFILE.size],
  [ITEM_POCKET.at, ITEM_POCKET.slots * 4],
  [KEY_POCKET.at, KEY_POCKET.slots * 4],
  [TM_POCKET.at, TM_POCKET.slots * 4],
  [VARS_FLAGS.at, VARS_FLAGS_SIZE],
] as const;

/** Una copia de la partida tal como está ahora en la memoria. Se cambia la copia, y `commit` lleva los cambios al juego. */
class Save {
  private readonly before: Uint8Array;
  private readonly bytes: Uint8Array;
  private readonly dv: DataView;

  constructor(
    view: MemoryView,
    readonly block: number,
  ) {
    this.before = view.bytes(block, SAVE_SIZE)?.slice() ?? new Uint8Array();
    this.bytes = this.before.slice();
    this.dv = new DataView(this.bytes.buffer);
  }

  private u8 = (offset: number) => this.bytes[offset];
  private u16 = (offset: number) => this.dv.getUint16(offset, true);
  private put8 = (offset: number, value: number) => void (this.bytes[offset] = value);
  private put16 = (offset: number, value: number) => this.dv.setUint16(offset, value, true);

  /** Escribe en el juego los trozos que han cambiado. */
  commit(write: (address: number, bytes: Uint8Array) => boolean): void {
    for (const [at, size] of PARTS) {
      const now = this.bytes.subarray(at, at + size);
      if (now.some((x, i) => x !== this.before[at + i])) write(this.block + at, now.slice());
    }
  }

  /** Cabe entera en la copia que se tiene. */
  fits(): boolean {
    return this.bytes.length === SAVE_SIZE;
  }

  run(): StoryRun | null {
    if (!VERSIONS.includes(this.u8(PROFILE.at + PROFILE.version))) return null;
    const units: number[] = [];
    for (let i = 0; i < PROFILE.nameChars; i++) {
      const unit = this.u16(PROFILE.at + PROFILE.name + i * 2);
      if (unit === EOS) break;
      units.push(unit);
    }
    const name = decodeText4(Uint16Array.from(units));
    if (units.length === 0 || units.length === PROFILE.nameChars || name.length === 0) return null;
    return { story: STORY_ID, name, trainerId: this.dv.getUint32(PROFILE.at + PROFILE.id, true) };
  }

  isHeartGold = () => this.u8(PROFILE.at + PROFILE.version) === VERSION.heartGold;

  badges = () => readBadges(offset => this.u8(PROFILE.at + offset));
  giveBadge(bit: number): void {
    const offset = BADGE_BYTES[bit >> 3];
    if (offset === undefined) return;
    const mask = 1 << (bit & 7);
    this.put8(PROFILE.at + offset, this.u8(PROFILE.at + offset) | mask);
  }

  flag = (flag: number) => (this.u8(FLAGS_AT + (flag >> 3)) >> (flag & 7)) & 1;
  setFlag(flag: number, on = true): void {
    if (flag <= 0 || flag >= VARS_FLAGS.flags) return;
    const at = FLAGS_AT + (flag >> 3);
    const bit = 1 << (flag & 7);
    this.put8(at, on ? this.u8(at) | bit : this.u8(at) & ~bit);
  }

  private varAt = (id: number) => VARS_FLAGS.at + 2 * (id - VARS_FLAGS.varBase);
  variable = (id: number) => this.u16(this.varAt(id));
  setVar(id: number, value: number): void {
    if (id < VARS_FLAGS.varBase || id >= VARS_FLAGS.varBase + VARS_FLAGS.vars) return;
    this.put16(this.varAt(id), value);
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

  hasKeyItem = (item: number) => this.pocket(KEY_POCKET).some((s) => s.item === item);
  roomForKeyItems = () => KEY_POCKET.slots - this.pocket(KEY_POCKET).length;
  /** Mete un objeto clave detrás de los que hay, como el juego: ese bolsillo no se ordena. */
  addKeyItem(item: number): void {
    this.fill(KEY_POCKET, [...this.pocket(KEY_POCKET), { item, quantity: 1 }]);
  }

  /** En cada bolsillo hay lo que tiene que haber. Si no, es que no están donde creemos, y no se toca la mochila. */
  bagLooksRight = () => this.pocket(KEY_POCKET).every((s) => isKeyItem(s.item)) && this.pocket(TM_POCKET).every((s) => isMachine(s.item));

  /**
   * Devuelve a su bolsillo lo que las versiones 0.3.14 a 0.3.17 de la app dejaron fuera: escribían 32 bytes antes. Al
   * recibir una MT, las ocho primeras quedaban entre los objetos clave y desaparecían de la mochila; y los objetos clave
   * recibidos quedaban al final de los objetos corrientes. Nada se borró: basta con recolocarlo.
   */
  repairBag(): void {
    const [items, keys, tms] = [ITEM_POCKET, KEY_POCKET, TM_POCKET].map(this.pocket);
    const lostMachines = keys.filter((s) => isMachine(s.item));
    const lostKeys = [...tms.filter((s) => isKeyItem(s.item)), ...items.filter((s) => OUR_KEY_ITEMS.has(s.item))];
    if (lostMachines.length === 0 && lostKeys.length === 0) return;
    // Corre sola, en la partida de cualquiera: con algo que no se reconoce, no se toca nada.
    if (![...keys, ...tms].every((s) => isMachine(s.item) || isKeyItem(s.item))) return;
    const machines = new Map<number, number>();
    for (const s of [...tms.filter((x) => isMachine(x.item)), ...lostMachines]) machines.set(s.item, Math.min(QUANTITY_MAX, (machines.get(s.item) ?? 0) + s.quantity));
    const kept = keys.filter((s) => !isMachine(s.item));
    for (const s of lostKeys) if (!kept.some((k) => k.item === s.item)) kept.push({ item: s.item, quantity: 1 });
    if (machines.size > TM_POCKET.slots || kept.length > KEY_POCKET.slots) return;
    this.fill(TM_POCKET, byNumber([...machines].map(([item, quantity]) => ({ item, quantity }))));
    this.fill(KEY_POCKET, kept);
    if (items.some((s) => OUR_KEY_ITEMS.has(s.item))) this.fill(ITEM_POCKET, items.filter((s) => !OUR_KEY_ITEMS.has(s.item)));
  }

  holds(c: Condition): boolean {
    if ('badge' in c) return ((this.badges() >> c.badge) & 1) === 1;
    return 'flag' in c ? this.flag(c.flag) === 1 : this.variable(c.var) >= c.min;
  }

  /** Mete una MT en su bolsillo como el juego: si ya hay, suma; si no, entra; y lo ordena por número. False si no cabe. */
  addTm(item: number): boolean {
    const tms = this.pocket(TM_POCKET);
    const same = tms.find((s) => s.item === item);
    if (same ? same.quantity >= QUANTITY_MAX : tms.length >= TM_POCKET.slots) return false;
    if (same) same.quantity++;
    else tms.push({ item, quantity: 1 });
    this.fill(TM_POCKET, byNumber(tms));
    return true;
  }
}

const trainersIn = (save: Save) => [...ORDINARY_TRAINERS].filter((t) => save.flag(trainerFlag(t)) === 1);

const bossOf = (b: Boss): StoryBoss => ({ key: b.key, name: b.name });

/**
 * Cuenta como vencido en esta partida. Un líder, solo cuando tiene la medalla: Blanca y Débora la dan más tarde, y una
 * victoria a medias no debe llegar a la pareja (ni volver de ella adelantando la medalla).
 */
const beatenIn = (save: Save, b: Boss) => save.holds(b.badge ? { badge: b.badge.bit } : b.done!);

const bossesIn = (save: Save) => BOSSES.filter((b) => beatenIn(save, b)).map(bossOf);

/** Los cambios que le tocan a esta partida: los pasos que le falten, lo del jefe y lo de su juego. */
const changesFor = (save: Save, b: Boss): Changes[] =>
  [...(b.steps ?? []).filter((step) => !save.holds(step.unless) && (!step.when || save.holds(step.when))), b, (save.isHeartGold() ? b.hg : b.ss) ?? {}];
const newItems = (save: Save, b: Boss) => changesFor(save, b).flatMap((c) => c.items ?? []).filter(({ item }) => !save.hasKeyItem(item));

/** ¿Se le puede dar ya? Los objetos clave tienen que caber: sin ellos, la historia se atascaría. */
const readyIn = (save: Save, b: Boss, map: number | null) =>
  save.bagLooksRight() &&
  (b.ready ?? []).every((c) => save.holds(c)) && !(map !== null && b.awayFrom.includes(map)) && newItems(save, b).length <= save.roomForKeyItems();

/** Le da a la partida lo que trae haber vencido al jefe, y dice qué. */
function grant(save: Save, b: Boss): string[] {
  const got: string[] = [];
  if (b.badge) {
    save.giveBadge(b.badge.bit);
    got.push(`la ${b.badge.name}`);
  }
  for (const t of b.gym ?? []) save.setFlag(trainerFlag(t));
  const items = newItems(save, b);
  for (const c of changesFor(save, b)) {
    for (const f of c.set ?? []) save.setFlag(f);
    for (const f of c.clear ?? []) save.setFlag(f, false);
    for (const [id, value] of c.vars ?? []) if (save.variable(id) < value) save.setVar(id, value);
    for (const id of c.add ?? []) save.setVar(id, save.variable(id) + 1);
    if (c.then && save.variable(c.then.if[0]) === c.then.if[1]) save.setVar(...c.then.set);
  }
  for (const { item, name } of items) {
    save.addKeyItem(item);
    got.push(name);
  }
  if (b.tm && !save.flag(b.tm.flag) && save.addTm(b.tm.item)) {
    save.setFlag(b.tm.flag);
    got.push(`la ${b.tm.name}`);
  }
  return got;
}

/**
 * `watch`: el mapa en marcha, compartido con los amigos del mapa; sin él (no hay memoria donde escribir) nunca se da nada.
 * `layout`: dónde está la posición del jugador.
 */
export function createStory(ctx: Pick<SessionContext, 'ports' | 'memory'>, locate: LocateBlock, layout: SaveLayout, watch: FieldWatch | null): Story {
  const memory = ctx.ports.get(MEMORY);
  const region = memory?.regions()[0]?.name;

  /** La partida, y en qué mapa está el jugador. Si no se podrá escribir en ella, no se ofrece: emparejarse no serviría. */
  const open = (): { save: Save; map: number | null } | Unavailable => {
    // El vigilante solo sabe lo que ha mirado: sin pareja ni amigos en el mapa, nadie más lo haría, y no se sabría nunca
    // si esta versión se reconoce, o se quedaría con la duda de un mapa a medio cargar.
    watch?.read();
    if (!watch || watch.unknown()) return unavailable('En esta versión del juego no se puede escribir en la partida');
    const view = ctx.memory();
    if (!view) return unavailable('No hay memoria del juego');
    const block = locate(view);
    if (typeof block !== 'number') return block;
    const save = new Save(view, block);
    if (!save.fits() || !save.run()) return unavailable('La partida aún no ha empezado o no es de HeartGold/SoulSilver');
    return { save, map: view.u32(block + layout.location) };
  };

  return {
    run() {
      const opened = open();
      return isUnavailable(opened) ? opened : opened.save.run()!;
    },
    beaten() {
      const opened = open();
      return isUnavailable(opened) ? opened : bossesIn(opened.save);
    },
    trainers() {
      const opened = open();
      return isUnavailable(opened) ? opened : trainersIn(opened.save);
    },
    saved() {
      const opened = open();
      if (isUnavailable(opened)) return opened;
      const sram = ctx.ports.get(EMULATOR)?.saveRam();
      if (!sram) return unavailable('No se puede leer la partida guardada');
      const view = lastSaved(sram);
      const save = view && new Save(view, 0);
      const run = save?.run();
      // Una partida nueva sin guardar: lo que hay en el cartucho es de otra.
      if (!save || !run || !sameRun(run, opened.save.run()!)) return { beaten: [], trainers: [] };
      return { beaten: bossesIn(save), trainers: trainersIn(save) };
    },
    boss(key) {
      const b = BOSSES.find((x) => x.key === key);
      return b ? bossOf(b) : null;
    },
    catchUp(keys, trainers = []) {
      const field = watch?.read();
      if (!field || field.busy) return [];
      const opened = open();
      if (isUnavailable(opened) || !memory || region === undefined) return [];
      const { save, map } = opened;
      save.repairBag();
      for (const t of trainers) if (ORDINARY_TRAINERS.has(t)) save.setFlag(trainerFlag(t));
      const gifts: StoryGift[] = [];
      for (const b of BOSSES) {
        if (!keys.includes(b.key) || beatenIn(save, b) || !readyIn(save, b, map)) continue;
        gifts.push({ boss: bossOf(b), got: grant(save, b) });
      }
      save.commit((address, bytes) => memory.write(region, address, bytes));
      return gifts;
    },
  };
}
