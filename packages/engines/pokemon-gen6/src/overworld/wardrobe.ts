// La ropa de los amigos en X e Y (#582): qué conjuntos hay cargados, cuáles hay que cargar o soltar, y si caben. Los
// personajes los crea y los quita `overworld.ts`. Casi todo se lee del juego en cada fotograma: un estado guardado puede
// traer cualquier cosa.
import type { Actor } from '@ss-link/family-pokemon';
import { largestFree, moduleSegment } from '@ss-link/system-3ds';
import { program } from '../game';
import { bytes, follow, type Game, modules } from '../readers';
import type { MapCommands } from './commands';
import type { Field } from './field';
import { lookOf, type Outfit, outfitBytes, outfitOf, readOutfit } from './outfit';

const { slots: SLOTS, loader: LOADER, outfit: OUTFIT, heaps: HEAPS, general: GENERAL, graphics: GRAPHICS } = program.dress;
const KB = 1024;
/**
 * Lo que gasta como mucho cada conjunto, contando a quien lo lleva, y lo que tiene que quedar después, medido en el juego (#581).
 * Con menos de 535 KB en el montón general, el juego se para al pasar andando a otra zona. La primera chica gasta de más.
 */
const NEEDS = { general: { each: 60 * KB, spare: 540 * KB }, graphics: { each: 500 * KB, firstGirl: 850 * KB, spare: 512 * KB } };
/** Huecos de ropa que se le dejan al juego: el jugador usa uno, y otro más al cambiarse. */
const SPARE_SLOTS = 2;
/** Lo que se espera a que empiece a cargar uno pedido, cuántas veces se pide y lo que se espera a que esté. */
const [ASK_FRAMES, ASK_TIMES, LOAD_FRAMES] = [60, 3, 600];
/** Entre quitar a un personaje y soltar su ropa: aún la usa un poco, y si se suelta a la vez el juego se cuelga. */
const AFTER_REMOVING = 60;

type State = 'loading' | 'loaded' | 'dropping';

export class Wardrobe {
  /** Los conjuntos que hay en los huecos del juego, y cuántos huecos quedan. */
  private rack = new Map<Outfit, State>();
  private free = 0;
  /** El jugador se está cambiando. */
  private playerBusy = false;
  /** Qué conjunto sale de cada ropa, y la que se está pasando ahora. */
  private readonly known = new Map<string, Outfit>();
  private converting: { key: string; actor: Actor } | null = null;
  /** Los que hemos pedido: cuándo por última vez y cuántas veces. */
  private readonly asked = new Map<Outfit, { at: number; times: number }>();
  private readonly wornAt = new Map<Outfit, number>();
  /** Los amigos que no se han podido vestir, y con qué ropa: hasta que cambien de ropa o el mapa se vuelva a cargar. */
  private readonly plain = new Map<number, string>();
  private functions: ReturnType<MapCommands['findInField']> | undefined;
  private frame = 0;

  constructor(private readonly game: Game) {}

  /** Ya no hay mapa: al volver, el juego ha soltado toda la ropa. */
  forget(): void {
    for (const known of [this.rack, this.asked, this.wornAt, this.plain]) known.clear();
    this.converting = null;
  }

  /** Mira cómo está todo. Llámalo en cada fotograma, antes que nada. */
  look(f: Field, commands: MapCommands | null, frame: number): void {
    this.frame = frame;
    this.rack.clear();
    [this.free, this.playerBusy] = [0, false];
    const all = f.system ? bytes(this.game, f.system + SLOTS.at, SLOTS.count * SLOTS.size) : null;
    for (let i = 0; all && i < SLOTS.count; i++) {
      const at = i * SLOTS.size;
      const [ask, state] = [all[at], all[at + 1]];
      if (!ask && state === SLOTS.state.free) this.free++;
      else {
        const now: State = ask === SLOTS.ask.drop || state === SLOTS.state.dropping ? 'dropping' : ask || state !== SLOTS.state.loaded ? 'loading' : 'loaded';
        const outfit = readOutfit(this.game, new DataView(all.buffer, all.byteOffset + at + SLOTS.outfit, OUTFIT.size));
        if (outfit) this.rack.set(outfit, now);
        else if (now !== 'loaded') this.playerBusy = true;
      }
    }
    for (const { worn } of f.characters) if (worn) this.wornAt.set(worn, frame);
    if (this.rack.size > 0 && commands?.loader) this.giveBack(commands.loader);
  }

  /** Si hay algún conjunto cargado que no sea del jugador. */
  get empty(): boolean {
    return this.rack.size === 0;
  }
  /** Si no queda ninguno de los nuestros por soltar. */
  get done(): boolean {
    return this.asked.size === 0;
  }
  isLoaded = (outfit: Outfit) => this.rack.get(outfit) === 'loaded';

  /** Con qué conjunto hay que ver a ese amigo; null, sin vestir; `soon`, aún no se sabe. */
  outfitFor(id: number, actor: Actor, commands: MapCommands | null): Outfit | 'soon' | null {
    const key = keyOf(actor);
    if (!outfitBytes(actor.outfit) || this.plain.get(id) === key || !commands?.loader || this.functions === null) return null;
    return this.known.get(key) ?? 'soon';
  }

  /** No se le puede vestir: va con el aspecto de siempre. */
  giveUp = (id: number, actor: Actor) => void this.plain.set(id, keyOf(actor));

  /**
   * Si cabe quien lleve ese conjunto, ya cargado o no. `later`: ahora no se sabe, porque hay otros a medias, y lo que van a
   * gastar aún no se ve en los montones.
   */
  room(f: Field, outfit: Outfit): 'yes' | 'later' | 'no' {
    const { memory, region } = this.game;
    const drawn = new Set(f.characters.filter((c) => c.ready && !c.bare).map((c) => c.worn));
    // Uno que ya está cargado solo compite con lo que se esté cargando: a los otros se les mira cuando les toca.
    const others = [...this.asked.keys()].filter((o) => o !== outfit && !drawn.has(o) && !this.isStuck(o) && !(this.isLoaded(outfit) && this.isLoaded(o)));
    const pending = [outfit, ...others];
    const girl = (o: Outfit | null) => o !== null && lookOf(o) === 'girl';
    const firstGirl = pending.some(girl) && ![...drawn].some(girl);
    const heap = follow(this.game, f.system + HEAPS.general);
    const general = heap && largestFree(memory, region, heap + GENERAL.from, GENERAL.id);
    const graphics = largestFree(memory, region, program.map.heaps.root, GRAPHICS);
    const fits =
      (general ?? 0) >= NEEDS.general.spare + NEEDS.general.each * pending.length &&
      (graphics ?? 0) >= NEEDS.graphics.spare + NEEDS.graphics.each * pending.length + (firstGirl ? NEEDS.graphics.firstGirl : 0);
    return fits ? 'yes' : others.length > 0 || [...this.rack.values()].includes('dropping') ? 'later' : 'no';
  }
  /** Se pidió hace mucho y no está: no se cuenta más con él. */
  private isStuck = (outfit: Outfit) => !this.isLoaded(outfit) && this.frame - (this.asked.get(outfit)?.at ?? this.frame) > LOAD_FRAMES;

  /** Lo siguiente que haga falta: soltar, saber qué conjunto es una ropa o cargarlo. True si se le ha pedido algo al juego. */
  step(f: Field, commands: MapCommands, friends: ReadonlyMap<number, Actor>, mayLoad: boolean): boolean {
    if (this.converting) {
      const { key, actor } = this.converting;
      const body = commands.converted();
      if (body) this.known.set(key, outfitOf(actor.look, body));
      this.converting = null;
    }
    const wanted = [...friends].map(([id, actor]) => ({ id, actor, outfit: this.outfitFor(id, actor, commands) }));
    const keys = new Set(wanted.map(({ actor }) => keyOf(actor)));
    for (const key of this.known.keys()) if (!keys.has(key)) this.known.delete(key);
    if (this.asked.size === 0 && wanted.every(({ outfit }) => outfit === null)) return false;

    const code = this.code();
    if (code && this.functions === undefined) this.functions = commands.findInField(code);
    if (!code || !this.functions) return false;

    const wearing = new Set(wanted.map(({ outfit }) => outfit));
    const idle = [...this.asked.keys()].filter((o) => !wearing.has(o));
    for (const outfit of idle) {
      if (!this.rack.has(outfit)) this.asked.delete(outfit);
      else if (this.isLoaded(outfit) && this.frame - (this.wornAt.get(outfit) ?? -Infinity) >= AFTER_REMOVING)
        return commands.release(f.system, code.address + this.functions.release, outfit);
    }

    const unknown = wanted.find(({ outfit }) => outfit === 'soon');
    if (unknown) {
      const { actor } = unknown;
      const started = commands.convert(actor.look, outfitBytes(actor.outfit)!);
      if (started) this.converting = { key: keyOf(actor), actor };
      return started;
    }

    // Primero los que ya están en el mapa: al volver de un combate, su sitio es suyo.
    const worn = new Set(f.characters.map((c) => c.worn));
    for (const { id, actor, outfit } of wanted.sort((a, b) => Number(isWorn(worn, b.outfit)) - Number(isWorn(worn, a.outfit)))) {
      if (outfit === null || outfit === 'soon' || this.isLoaded(outfit)) continue;
      const asked = this.asked.get(outfit);
      const waiting = this.frame - (asked?.at ?? -Infinity);
      if (this.rack.has(outfit)) {
        if (!asked) this.asked.set(outfit, { at: this.frame, times: 1 });
        else if (this.isStuck(outfit)) this.giveUp(id, actor);
        continue;
      }
      if (waiting < ASK_FRAMES || !mayLoad || this.playerBusy || this.free <= SPARE_SLOTS) continue;
      const room = this.room(f, outfit);
      if (room === 'no' || (asked && asked.times >= ASK_TIMES)) this.giveUp(id, actor);
      else if (room === 'yes') {
        if (!commands.wear(f.system, code.address + this.functions.request, outfit)) return false;
        this.asked.set(outfit, { at: this.frame, times: (asked?.times ?? 0) + 1 });
        return true;
      }
    }
    return false;
  }

  private code() {
    const field = modules(this.game).get(program.fieldModule);
    return field === undefined ? null : moduleSegment(this.game.memory, this.game.region, field, 'code');
  }

  /** Devuelve el hueco del jugador en los que ya han cargado: si no, al soltarlos se vaciaría. También los de un estado guardado. */
  private giveBack(loader: number): void {
    const { load: LOAD } = LOADER;
    const at = follow(this.game, loader);
    const list = at && follow(this.game, at + LOADER.list);
    const loads = list ? bytes(this.game, list + LOADER.first, LOADER.count * 4) : null;
    if (!loads) return;
    const pointers = new DataView(loads.buffer, loads.byteOffset, loads.byteLength);
    for (let i = 0; i < LOADER.count; i++) {
      const one = pointers.getUint32(i * 4, true);
      const load = one ? bytes(this.game, one, LOAD.size) : null;
      if (load?.[LOAD.state] !== LOAD.loaded || load[LOAD.outfit + OUTFIT.mark] !== 0 || load[LOAD.place] !== 1) continue;
      this.game.memory.write(this.game.region, one + LOAD.place, new Uint8Array(4).fill(0xff));
    }
  }
}

const keyOf = ({ look, outfit }: Actor) => `${look}:${outfit}`;
const isWorn = (worn: ReadonlySet<Outfit | null>, outfit: Outfit | 'soon' | null) => outfit !== null && outfit !== 'soon' && worn.has(outfit);
