// La historia de una partida (ADR 0030): qué jefes ha vencido y darle los que haya vencido otra.
// Es lo único del motor que escribe en la partida a propósito, para que se quede al guardar. Por eso solo escribe con el
// mapa en marcha y libre, que es cuando el juego no está en una escena ni guardando.
import type { StoryProgram } from '../game';
import { EMULATOR, isUnavailable, MEMORY, type MemoryView, type SessionContext, unavailable, type Unavailable } from '@ss-link/core';
import { decodeText4, sameRun, type Story, type StoryBoss, type StoryGift, type StoryRun } from '@ss-link/family-pokemon';
import type { FieldWatch } from '../overworld/field-watch';
import type { LocateBlock } from '../save-block';
import type { Boss, Changes, Condition } from './bosses';
import { lastSaved } from './cartridge';
import type { StoryTables } from './tables';

/** Las medallas, todas seguidas: cada región tiene su byte en el perfil. */
export const readBadges = ({ badges }: Pick<StoryProgram, 'badges'>, read: (offset: number) => number) =>
  badges.reduce((bits, offset, i) => bits | (read(offset) << (8 * i)), 0);

/** Las marcas de la historia, en el bloque de la partida: también las lee `Duel` (ADR 0057). */
export const flagsAt = ({ varsFlags }: Pick<StoryProgram, 'varsFlags'>) => varsFlags.at + varsFlags.vars * 2;

type Pocket = StoryProgram['itemPocket'];
/** MT y MO, por su número de objeto. */
const isMachine = (item: number) => item >= 328 && item <= 427;
/** Las Balls corrientes (objetos 1 a 16), por si un jefe da una: las de siempre. */
const isBall = (item: number) => item >= 1 && item <= 16;
const QUANTITY_MAX = 99;
const BALLS_MAX = 999;
const EOS = 0xffff;

interface Slot {
  item: number;
  quantity: number;
}
const byNumber = (slots: Slot[]) => slots.sort((a, b) => a.item - b.item);

/**
 * Dónde está cada cosa dentro del bloque de la partida. Como el resto del bloque, es del programa y no de cada versión
 * (ADR 0018): son las partes `PlayerProfile`, `Bag` y `SaveVarsFlags` de pret, cada una seguida de su control. Los
 * bolsillos se comprobaron con lo que hay en una partida de verdad, no solo sumando tamaños: en HG/SS, antes van el equipo
 * y los efectos de los zumos de Bonguri, que son 32 bytes fáciles de olvidar. Coinciden con PKHeX.
 */
function layoutOf(program: StoryProgram, { bosses }: StoryTables) {
  const { profile, varsFlags, itemPocket, keyPocket, tmPocket, ballPocket, keyItems } = program;
  const flags = flagsAt(program);
  const flagBytes = varsFlags.flags / 8;
  return {
    program,
    flags,
    /** Lo que se lee y se escribe de la partida: del principio del bloque al final de las marcas. */
    size: flags + flagBytes,
    /** Los trozos que se pueden cambiar: se escribe de vuelta solo el que haya cambiado, entero. */
    parts: [
      [profile.at, profile.size],
      ...[itemPocket, keyPocket, tmPocket, ...(ballPocket ? [ballPocket] : [])].map((p) => [p.at, p.slots * 4] as const),
      [varsFlags.at, varsFlags.vars * 2 + flagBytes],
    ] as const,
    /** La partida de cada juego lleva su número. Otro valor: no es una partida de este programa. */
    editions: new Map(Object.entries(program.version).map(([key, value]) => [value, key])),
    isKeyItem: (item: number) => item >= keyItems.from && item <= keyItems.to,
    /** Los objetos clave que puede dar un jefe. */
    given: new Set(bosses.flatMap((b) => [...(b.steps ?? []), b, ...Object.values(b.editions ?? {})]).flatMap((c: Changes) => (c.items ?? []).map((i) => i.item))),
  };
}
type Layout = ReturnType<typeof layoutOf>;

/** Una copia de la partida tal como está ahora en la memoria. Se cambia la copia, y `commit` lleva los cambios al juego. */
class Save {
  private readonly before: Uint8Array;
  private readonly bytes: Uint8Array;
  private readonly dv: DataView;

  constructor(
    view: MemoryView,
    readonly block: number,
    private readonly at: Layout,
  ) {
    this.before = view.bytes(block, at.size)?.slice() ?? new Uint8Array();
    this.bytes = this.before.slice();
    this.dv = new DataView(this.bytes.buffer);
  }

  private u8 = (offset: number) => this.bytes[offset];
  private u16 = (offset: number) => this.dv.getUint16(offset, true);
  private put8 = (offset: number, value: number) => void (this.bytes[offset] = value);
  private put16 = (offset: number, value: number) => this.dv.setUint16(offset, value, true);

  /** Escribe en el juego los trozos que han cambiado. */
  commit(write: (address: number, bytes: Uint8Array) => boolean): void {
    for (const [at, size] of this.at.parts) {
      const now = this.bytes.subarray(at, at + size);
      if (now.some((x, i) => x !== this.before[at + i])) write(this.block + at, now.slice());
    }
  }

  /** Cabe entera en la copia que se tiene. */
  fits(): boolean {
    return this.bytes.length === this.at.size;
  }

  run(): StoryRun | null {
    if (!this.edition()) return null;
    const { profile, storyId } = this.at.program;
    const units: number[] = [];
    for (let i = 0; i < profile.nameChars; i++) {
      const unit = this.u16(profile.at + profile.name + i * 2);
      if (unit === EOS) break;
      units.push(unit);
    }
    const name = decodeText4(Uint16Array.from(units));
    if (units.length === 0 || units.length === profile.nameChars || name.length === 0) return null;
    return { story: storyId, name, trainerId: this.dv.getUint32(profile.at + profile.id, true) };
  }

  edition(): string | undefined {
    const { profile } = this.at.program;
    return this.at.editions.get(this.u8(profile.at + profile.version));
  }

  badges = () => readBadges(this.at.program, (offset) => this.u8(this.at.program.profile.at + offset));
  giveBadge(bit: number): void {
    const { badges, profile } = this.at.program;
    const offset = badges[bit >> 3];
    if (offset === undefined) return;
    this.put8(profile.at + offset, this.u8(profile.at + offset) | (1 << (bit & 7)));
  }

  flag = (flag: number) => (this.u8(this.at.flags + (flag >> 3)) >> (flag & 7)) & 1;
  setFlag(flag: number, on = true): void {
    if (flag <= 0 || flag >= this.at.program.varsFlags.flags) return;
    const at = this.at.flags + (flag >> 3);
    const bit = 1 << (flag & 7);
    this.put8(at, on ? this.u8(at) | bit : this.u8(at) & ~bit);
  }

  /** La marca de entrenador vencido. */
  beat = (trainer: number, on = true) => this.setFlag(this.trainerFlag(trainer), on);
  hasBeaten = (trainer: number) => this.flag(this.trainerFlag(trainer)) === 1;
  private trainerFlag = (trainer: number) => this.at.program.trainerFlagBase + trainer;

  private varAt = (id: number) => this.at.program.varsFlags.at + 2 * (id - this.at.program.varsFlags.varBase);
  variable = (id: number) => this.u16(this.varAt(id));
  setVar(id: number, value: number): void {
    const { varBase, vars } = this.at.program.varsFlags;
    if (id < varBase || id >= varBase + vars) return;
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

  /** El bolsillo de lo que hace falta para seguir: el de las MT y MO o el de los objetos clave. */
  private pocketOf = (item: number) => (isMachine(item) ? this.at.program.tmPocket : this.at.program.keyPocket);
  hasItem = (item: number) => this.pocket(this.pocketOf(item)).some((s) => s.item === item);
  /** Caben todos: ninguno está ya, así que cada uno pide un hueco. */
  fitsItems = (items: number[]) =>
    [this.at.program.keyPocket, this.at.program.tmPocket].every((p) => this.pocket(p).length + items.filter((i) => this.pocketOf(i) === p).length <= p.slots);
  /** Mete un objeto clave detrás de los que hay, como el juego: ese bolsillo no se ordena. Una MO, por su número. */
  addItem(item: number): void {
    if (isMachine(item)) this.addTm(item);
    else this.fill(this.at.program.keyPocket, [...this.pocket(this.at.program.keyPocket), { item, quantity: 1 }]);
  }

  /** Suma una Ball a las que haya o la pone detrás, como el juego. False si no cabe. */
  addBall(item: number): boolean {
    const { ballPocket } = this.at.program;
    if (!ballPocket) return false;
    const balls = this.pocket(ballPocket);
    const same = balls.find((s) => s.item === item);
    if (same ? same.quantity >= BALLS_MAX : balls.length >= ballPocket.slots) return false;
    if (same) same.quantity++;
    else balls.push({ item, quantity: 1 });
    this.fill(ballPocket, balls);
    return true;
  }

  /** En cada bolsillo hay lo que tiene que haber. Si no, es que no están donde creemos, y no se toca la mochila. */
  bagLooksRight = () => {
    const { keyPocket, tmPocket, ballPocket } = this.at.program;
    return this.pocket(keyPocket).every((s) => this.at.isKeyItem(s.item)) && this.pocket(tmPocket).every((s) => isMachine(s.item)) && (!ballPocket || this.pocket(ballPocket).every((s) => isBall(s.item)));
  };

  /**
   * Devuelve a su bolsillo lo que las versiones 0.3.14 a 0.3.17 de la app dejaron fuera: escribían 32 bytes antes. Al
   * recibir una MT, las ocho primeras quedaban entre los objetos clave y desaparecían de la mochila; y los objetos clave
   * recibidos quedaban al final de los objetos corrientes. Nada se borró: basta con recolocarlo.
   */
  repairBag(): void {
    const { itemPocket, keyPocket, tmPocket } = this.at.program;
    const { isKeyItem, given } = this.at;
    const [items, keys, tms] = [itemPocket, keyPocket, tmPocket].map(this.pocket);
    const lostMachines = keys.filter((s) => isMachine(s.item));
    const lostKeys = [...tms.filter((s) => isKeyItem(s.item)), ...items.filter((s) => given.has(s.item))];
    if (lostMachines.length === 0 && lostKeys.length === 0) return;
    // Corre sola, en la partida de cualquiera: con algo que no se reconoce, no se toca nada.
    if (![...keys, ...tms].every((s) => isMachine(s.item) || isKeyItem(s.item))) return;
    const machines = new Map<number, number>();
    for (const s of [...tms.filter((x) => isMachine(x.item)), ...lostMachines]) machines.set(s.item, Math.min(QUANTITY_MAX, (machines.get(s.item) ?? 0) + s.quantity));
    const kept = keys.filter((s) => !isMachine(s.item));
    for (const s of lostKeys) if (!kept.some((k) => k.item === s.item)) kept.push({ item: s.item, quantity: 1 });
    if (machines.size > tmPocket.slots || kept.length > keyPocket.slots) return;
    this.fill(tmPocket, byNumber([...machines].map(([item, quantity]) => ({ item, quantity }))));
    this.fill(keyPocket, kept);
    if (items.some((s) => given.has(s.item))) this.fill(itemPocket, items.filter((s) => !given.has(s.item)));
  }

  holds(c: Condition): boolean {
    if ('badge' in c) return ((this.badges() >> c.badge) & 1) === 1;
    if ('item' in c) return this.hasItem(c.item);
    return 'flag' in c ? this.flag(c.flag) === 1 : this.variable(c.var) >= c.min;
  }

  /** Mete una MT en su bolsillo como el juego: si ya hay, suma; si no, entra; y lo ordena por número. False si no cabe. */
  addTm(item: number): boolean {
    const { tmPocket } = this.at.program;
    const tms = this.pocket(tmPocket);
    const same = tms.find((s) => s.item === item);
    if (same ? same.quantity >= QUANTITY_MAX : tms.length >= tmPocket.slots) return false;
    if (same) same.quantity++;
    else tms.push({ item, quantity: 1 });
    this.fill(tmPocket, byNumber(tms));
    return true;
  }
}

const bossOf = (b: Boss): StoryBoss => ({ key: b.key, name: b.name });

/**
 * Cuenta como vencido en esta partida. Un líder, solo cuando tiene la medalla: Blanca y Débora la dan más tarde, y una
 * victoria a medias no debe llegar a la pareja (ni volver de ella adelantando la medalla).
 */
const beatenIn = (save: Save, b: Boss) => save.holds(b.badge ? { badge: b.badge.bit } : b.done!);

/** Los cambios que le tocan a esta partida: los pasos que le falten, lo del jefe y lo de su juego. */
const changesFor = (save: Save, b: Boss): Changes[] =>
  [...(b.steps ?? []).filter((step) => !save.holds(step.unless) && (!step.when || save.holds(step.when))), b, b.editions?.[save.edition()!] ?? {}];
const newItems = (save: Save, b: Boss) => changesFor(save, b).flatMap((c) => c.items ?? []).filter(({ item }) => !save.hasItem(item));

/** ¿Se le puede dar ya? Los objetos clave y las MO tienen que caber: sin ellos, la historia se atascaría. */
const readyIn = (save: Save, b: Boss, map: number | null) =>
  save.bagLooksRight() &&
  (b.ready ?? []).every((c) => save.holds(c)) && !(map !== null && b.awayFrom.includes(map)) && save.fitsItems(newItems(save, b).map((i) => i.item));

function apply(save: Save, c: Changes): void {
  for (const f of c.set ?? []) save.setFlag(f);
  for (const f of c.clear ?? []) save.setFlag(f, false);
  for (const [id, value] of c.vars ?? []) if (save.variable(id) < value) save.setVar(id, value);
  for (const id of c.add ?? []) save.setVar(id, save.variable(id) + 1);
  if (c.then && save.variable(c.then.if[0]) === c.then.if[1]) save.setVar(...c.then.set);
}

/** Lo que falta por preparar de un jefe dado: la escena de la puerta de su sitio, si aún no se ha entrado en él. */
const pendingIn = (save: Save, b: Boss) => (b.exit && beatenIn(save, b) && save.hasBeaten(b.exit.leader) ? b.exit : null);

/** Le da a la partida lo que trae haber vencido al jefe, y dice qué. */
function grant(save: Save, b: Boss): string[] {
  const got: string[] = [];
  if (b.badge) {
    save.giveBadge(b.badge.bit);
    got.push(`la ${b.badge.name}`);
  }
  for (const t of b.gym ?? []) save.beat(t);
  if (b.exit) save.beat(b.exit.leader);
  const items = newItems(save, b);
  for (const c of changesFor(save, b)) apply(save, c);
  for (const { item, name } of items) {
    save.addItem(item);
    got.push(name);
  }
  if (b.tm && !save.flag(b.tm.flag) && save.addTm(b.tm.item)) {
    save.setFlag(b.tm.flag);
    got.push(`la ${b.tm.name}`);
  }
  if (b.bonus && save.addBall(b.bonus.item)) got.push(b.bonus.name);
  return got;
}

/**
 * `watch`: el mapa en marcha, compartido con los amigos del mapa; sin él (no hay memoria donde escribir) nunca se da nada.
 */
export function createStory(ctx: Pick<SessionContext, 'ports' | 'memory'>, locate: LocateBlock, program: StoryProgram, tables: StoryTables, watch: FieldWatch | null): Story {
  const layout = layoutOf(program, tables);
  const trainersIn = (save: Save) => [...tables.trainers].filter(save.hasBeaten);
  const bossesIn = (save: Save) => tables.bosses.filter((b) => beatenIn(save, b)).map(bossOf);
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
    const save = new Save(view, block, layout);
    if (!save.fits() || !save.run()) return unavailable('La partida aún no ha empezado o no es de este juego');
    return { save, map: view.u32(block + program.saveLayout.location) };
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
      const view = lastSaved(sram, program);
      const save = view && new Save(view, 0, layout);
      const run = save?.run();
      // Una partida nueva sin guardar: lo que hay en el cartucho es de otra.
      if (!save || !run || !sameRun(run, opened.save.run()!)) return { beaten: [], trainers: [] };
      return { beaten: bossesIn(save), trainers: trainersIn(save) };
    },
    pending() {
      const opened = open();
      if (isUnavailable(opened)) return opened;
      return tables.bosses.flatMap((b) => {
        const exit = pendingIn(opened.save, b);
        return exit ? [{ boss: bossOf(b), place: exit.place }] : [];
      });
    },
    boss(key) {
      const b = tables.bosses.find((x) => x.key === key);
      return b ? bossOf(b) : null;
    },
    catchUp(keys, trainers = []) {
      const field = watch?.read();
      if (!field || field.busy) return [];
      const opened = open();
      if (isUnavailable(opened) || !memory || region === undefined) return [];
      const { save, map } = opened;
      if (tables.repairBag) save.repairBag();
      for (const t of trainers) if (tables.trainers.has(t)) save.beat(t);
      const gifts: StoryGift[] = [];
      for (const b of tables.bosses) {
        if (!keys.includes(b.key) || beatenIn(save, b) || !readyIn(save, b, map)) continue;
        gifts.push({ boss: bossOf(b), got: grant(save, b) });
      }
      for (const b of tables.bosses) {
        const exit = pendingIn(save, b);
        if (!exit || exit.map !== map) continue;
        apply(save, exit);
        save.beat(exit.leader, false);
      }
      save.commit((address, bytes) => memory.write(region, address, bytes));
      return gifts;
    },
  };
}
