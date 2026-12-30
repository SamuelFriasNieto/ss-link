// La historia de una partida (ADR 0030): dónde está cada dato y cómo se escribe. Cuándo se da un jefe y qué cambia lo decide
// `gameStory`, de la familia.
// Es lo único del motor que escribe en la partida a propósito, para que se quede al guardar. Por eso solo escribe con el
// mapa en marcha y libre, que es cuando el juego no está en una escena ni guardando.
import type { StoryProgram } from '../game';
import { EMULATOR, MEMORY, type MemoryView, type SessionContext, unavailable, type Unavailable } from '@ss-link/core';
import { decodeText4, gameStory, type Story, type StoryRun, type StorySave } from '@ss-link/family-pokemon';
import type { FieldWatch } from '../overworld/field-watch';
import type { LocateBlock } from '../save-block';
import type { Changes } from './bosses';
import { lastSaved } from './cartridge';
import type { StoryTables } from './tables';
import { texts } from '../texts';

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
    given: new Set(
      bosses.flatMap((b) => [...(b.steps ?? []), b, ...Object.values(b.editions ?? {})]).flatMap((c: Changes) => (c.items ?? []).map((i) => i.item)),
    ),
  };
}
type Layout = ReturnType<typeof layoutOf>;

/** Una copia de la partida tal como está ahora en la memoria. Se cambia la copia, y `commit` lleva los cambios al juego. */
class Save implements StorySave {
  private readonly before: Uint8Array;
  private readonly bytes: Uint8Array;
  private readonly dv: DataView;

  constructor(
    view: MemoryView,
    readonly block: number,
    private readonly at: Layout,
    private readonly write: (address: number, bytes: Uint8Array) => boolean = () => false,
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
  commit(): void {
    for (const [at, size] of this.at.parts) {
      const now = this.bytes.subarray(at, at + size);
      if (now.some((x, i) => x !== this.before[at + i])) this.write(this.block + at, now.slice());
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

  flag = (flag: number) => ((this.u8(this.at.flags + (flag >> 3)) >> (flag & 7)) & 1) === 1;
  setFlag(flag: number, on = true): void {
    if (flag <= 0 || flag >= this.at.program.varsFlags.flags) return;
    const at = this.at.flags + (flag >> 3);
    const bit = 1 << (flag & 7);
    this.put8(at, on ? this.u8(at) | bit : this.u8(at) & ~bit);
  }

  /** La marca de entrenador vencido. */
  beat = (trainer: number, on = true) => this.setFlag(this.trainerFlag(trainer), on);
  hasBeaten = (trainer: number) => this.flag(this.trainerFlag(trainer));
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

  /** Lo único que da un jefe sin que haga falta son Balls: se suman a las que haya o van detrás, como en el juego. */
  addBonus(item: number, quantity: number): boolean {
    const { ballPocket } = this.at.program;
    if (!ballPocket) return false;
    const balls = this.pocket(ballPocket);
    const same = balls.find((s) => s.item === item);
    if (same ? same.quantity + quantity > BALLS_MAX : balls.length >= ballPocket.slots) return false;
    if (same) same.quantity += quantity;
    else balls.push({ item, quantity });
    this.fill(ballPocket, balls);
    return true;
  }

  /** En cada bolsillo hay lo que tiene que haber. Si no, es que no están donde creemos, y no se toca la mochila. */
  bagLooksRight = () => {
    const { keyPocket, tmPocket, ballPocket } = this.at.program;
    return (
      this.pocket(keyPocket).every((s) => this.at.isKeyItem(s.item)) &&
      this.pocket(tmPocket).every((s) => isMachine(s.item)) &&
      (!ballPocket || this.pocket(ballPocket).every((s) => isBall(s.item)))
    );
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
    for (const s of [...tms.filter((x) => isMachine(x.item)), ...lostMachines])
      machines.set(s.item, Math.min(QUANTITY_MAX, (machines.get(s.item) ?? 0) + s.quantity));
    const kept = keys.filter((s) => !isMachine(s.item));
    for (const s of lostKeys) if (!kept.some((k) => k.item === s.item)) kept.push({ item: s.item, quantity: 1 });
    if (machines.size > tmPocket.slots || kept.length > keyPocket.slots) return;
    this.fill(tmPocket, byNumber([...machines].map(([item, quantity]) => ({ item, quantity }))));
    this.fill(keyPocket, kept);
    if (items.some((s) => given.has(s.item)))
      this.fill(
        itemPocket,
        items.filter((s) => !given.has(s.item)),
      );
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

/**
 * `watch`: el mapa en marcha, compartido con los amigos del mapa; sin él (no hay memoria donde escribir) nunca se da nada.
 */
export function createStory(
  ctx: Pick<SessionContext, 'ports' | 'memory' | 'locale'>,
  locate: LocateBlock,
  program: StoryProgram,
  tables: StoryTables,
  watch: FieldWatch | null,
): Story {
  const t = texts[ctx.locale];
  const layout = layoutOf(program, tables);
  const memory = ctx.ports.get(MEMORY);
  const region = memory?.regions()[0]?.name;
  const write = (address: number, bytes: Uint8Array) => memory !== undefined && region !== undefined && memory.write(region, address, bytes);

  return gameStory(tables, {
    // Si no se podrá escribir en la partida, no se ofrece: emparejarse no serviría.
    open(): { save: Save; map: number | null } | Unavailable {
      // El vigilante solo sabe lo que ha mirado: sin pareja ni amigos en el mapa, nadie más lo haría, y no se sabría nunca
      // si esta versión se reconoce, o se quedaría con la duda de un mapa a medio cargar.
      watch?.read();
      if (!watch || watch.unknown()) return unavailable(t.cannotWriteSave);
      const view = ctx.memory();
      if (!view) return unavailable(t.noMemory);
      const block = locate(view);
      if (typeof block !== 'number') return block;
      const save = new Save(view, block, layout, write);
      if (!save.fits() || !save.run()) return unavailable(t.notStartedOrOther);
      return { save, map: view.u32(block + program.saveLayout.location) };
    },
    saved() {
      const sram = ctx.ports.get(EMULATOR)?.saveRam();
      if (!sram) return unavailable(t.unreadableSavedGame);
      const view = lastSaved(sram, program);
      return view && new Save(view, 0, layout);
    },
    free() {
      const field = watch?.read();
      return !!field && !field.busy;
    },
    ...(tables.repairBag ? { repair: (save) => (save as Save).repairBag() } : {}),
  });
}
