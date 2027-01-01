// La ropa de los amigos en X e Y (#582): qué conjuntos hay cargados, cuáles hay que cargar o soltar, y si caben. Los
// personajes los crea y los quita `overworld.ts`. Casi todo se lee del juego en cada fotograma: un estado guardado puede
// traer cualquier cosa.
import type { Actor } from '@ss-link/family-pokemon';
import { freeBlocks, moduleSegment } from '@ss-link/system-3ds';
import { program } from '../game';
import { bytes, follow, type Game, modules } from '../readers';
import type { MapCommands } from './commands';
import type { Field } from './field';
import { lookOf, type Outfit, outfitBytes, outfitOf, readOutfit } from './outfit';

const { slots: SLOTS, loader: LOADER, outfit: OUTFIT, heaps: HEAPS, general: GENERAL, graphics: GRAPHICS } = program.dress;
const KB = 1024;
/**
 * Lo que gasta como mucho cada conjunto, contando a quien lo lleva (`worn`: solo crearle, con la ropa ya cargada), y lo que
 * tiene que quedar después en un solo trozo, medido en el juego (#581 y #582). Con menos de 535 KB en el montón general, el
 * juego se para al pasar andando a otra zona. En el de los gráficos se ha visto ir bien con 380 KB.
 */
const NEEDS = { general: { each: 60 * KB, worn: 48 * KB, spare: 540 * KB }, graphics: { each: 500 * KB, worn: 200 * KB, spare: 380 * KB } };
/**
 * Lo que gasta el modelo de los vestidos que no es el del jugador (medido con el de la chica) y cada uno de los que van sin
 * vestir: un solo trozo, la primera vez, que el juego se queda mientras dure el mapa. A los segundos se les guarda sitio
 * siempre: quien no quepa vestido tiene que caber sin vestir, y si no hay sitio el juego se para.
 */
const [BODY_MODEL, PLAIN_MODEL] = [850 * KB, 250 * KB];
/**
 * La ropa son piezas pequeñas (de 9 KB como mucho en el montón general y de 55 KB en el otro), y van primero a los huecos que
 * haya entre lo demás. Solo se cuenta con los huecos más grandes que cualquier pieza, y no con todo lo que miden.
 */
const HOLE = { general: 16 * KB, graphics: 64 * KB };
const OF_HOLE = 0.75;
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
  /** Los modelos que el juego tiene cargados, y con qué sistema se sabe: tras una puerta es otro. */
  private readonly models = new Set<number>();
  private system = 0;
  private functions: ReturnType<MapCommands['findInField']> | undefined;
  private frame = 0;

  constructor(private readonly game: Game) {}

  /** Ya no hay mapa: al volver, el juego ha soltado toda la ropa. */
  forget(): void {
    for (const known of [this.rack, this.asked, this.wornAt, this.plain, this.models]) known.clear();
    this.converting = null;
  }

  /** Mira cómo está todo. Llámalo en cada fotograma, antes que nada. */
  look(f: Field, commands: MapCommands | null, frame: number): void {
    this.frame = frame;
    // Tras cargar un estado no vale nada de lo que se sabía. De los modelos se cuentan de más los que no se vean.
    if (commands && !commands.continues()) {
      for (const known of [this.asked, this.wornAt, this.plain, this.models]) known.clear();
      this.converting = null;
    }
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
    // La que hay sin haberla pedido viene de un estado guardado, y también hay que soltarla. Quien la llevaba puede acabar de
    // irse. No es del juego: la suya lleva la marca del jugador, y `readOutfit` no la da.
    for (const outfit of this.rack.keys()) {
      if (this.asked.has(outfit)) continue;
      this.asked.set(outfit, { at: frame, times: 1 });
      this.wornAt.set(outfit, frame);
    }
    for (const [outfit, at] of this.wornAt) if (frame - at > AFTER_REMOVING && !this.rack.has(outfit)) this.wornAt.delete(outfit);
    if (f.system !== this.system) this.models.clear();
    this.system = f.system;
    for (const [outfit, asked] of this.asked) if (this.isLoaded(outfit)) asked.times = 0;
    for (const { model, bare } of f.characters) if (!bare) this.models.add(model);
    if (this.rack.size > 0 && commands?.loader) this.giveBack(commands.loader);
  }

  /** Si no hay ningún conjunto cargado que no sea del jugador. */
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
    if (!this.game.version.program.dress || !outfitBytes(actor.outfit) || this.plain.get(id) === key || !commands?.loader || this.functions === null)
      return null;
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
    const cost = this.isLoaded(outfit) ? 'worn' : 'each';
    const spent = (of: { each: number; worn: number }) => of[cost] + of.each * others.length;
    const { dressed, models } = program.map;
    const bodies = new Set(pending.map((o) => dressed[lookOf(o)]).filter((model) => !this.models.has(model))).size * BODY_MODEL;
    const plain = Object.values(models).filter((model) => !this.models.has(model)).length * PLAIN_MODEL;
    const heap = follow(this.game, f.system + HEAPS.general);
    const general = heap ? freeBlocks(memory, region, heap + GENERAL.from, GENERAL.id) : null;
    const graphics = freeBlocks(memory, region, program.map.heaps.root, GRAPHICS);
    const fits =
      left(general, spent(NEEDS.general), HOLE.general) >= NEEDS.general.spare &&
      left(graphics, spent(NEEDS.graphics), HOLE.graphics) - bodies - plain >= NEEDS.graphics.spare;
    // La memoria de los que se acaban de ir tarda un poco en volver.
    const leaving = [...this.wornAt.values()].some((at) => at !== this.frame && this.frame - at < AFTER_REMOVING);
    return fits ? 'yes' : leaving || others.length > 0 || [...this.rack.values()].includes('dropping') ? 'later' : 'no';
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
        if (this.isStuck(outfit)) this.giveUp(id, actor);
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

/** Lo que quedará en el trozo más grande de un montón después de gastar eso en piezas pequeñas. */
function left(blocks: readonly number[] | null, spent: number, hole: number): number {
  const [largest = 0, ...rest] = [...(blocks ?? [])].sort((a, b) => b - a);
  const holes = rest.filter((size) => size >= hole).reduce((sum, size) => sum + size, 0);
  return largest - Math.max(0, spent - holes * OF_HOLE);
}

const keyOf = ({ look, outfit }: Actor) => `${look}:${outfit}`;
const isWorn = (worn: ReadonlySet<Outfit | null>, outfit: Outfit | 'soon' | null) => outfit !== null && outfit !== 'soon' && worn.has(outfit);
