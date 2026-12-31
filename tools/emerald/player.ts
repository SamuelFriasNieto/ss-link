// Juega solo a Pokémon Esmeralda, leyendo el mapa de la memoria: anda hasta una casilla, cruza puertas y rutas, habla y combate.
import type { Emulator, Memory } from '@ss-link/core';
import { emeraldPlay as AT } from '../engines';
import { inputState } from '../headless/input';

type Machine = Emulator & Memory;
type Direction = 'UP' | 'DOWN' | 'LEFT' | 'RIGHT';
export interface Tile {
  x: number;
  y: number;
}

/** Alrededor del mapa el juego guarda siete casillas de los de al lado; los personajes las cuentan. */
const BORDER = 7;
/** En el menú de Start, Guardar es siempre la tercera por el final. */
const SAVE_FROM_END = 3;
/** Lo que hace cada bloque del mapa: su comportamiento 2 es la hierba alta, y del 0x10 al 0x15, agua. Los de la segunda lista empiezan en el 512. */
const TILES = { primary: 0x10, attributes: 0x10, second: 512, id: 0x03ff, grass: 0x02, water: [0x10, 0x15] };
/** Lo que ocupa cada sitio que se puede mirar, y hasta qué clase son carteles: los demás son objetos escondidos y bases secretas. */
const SIGN = { size: 12, last: 4 };
const OBJECTS = { count: 16, size: 0x24 };
const STEPS: Record<Direction, readonly [number, number]> = { UP: [0, -1], DOWN: [0, 1], LEFT: [-1, 0], RIGHT: [1, 0] };
const DIRECTIONS = Object.keys(STEPS) as Direction[];
const same = (a: Tile, b: Tile) => a.x === b.x && a.y === b.y;

export class Player {
  frames = 0;
  /** La rutina que dibuja el mapa: con otra, es un combate o una pantalla que lo tapa. */
  private field = 0;

  /** `onFrame`: tras cada fotograma, para quien quiera mirar algo en todos. */
  constructor(
    private readonly emu: Machine,
    private readonly onFrame: () => void = () => {},
  ) {
    this.run(10); // antes del primer fotograma no hay memoria
  }

  private view(address: number, length: number): DataView {
    const raw = this.emu.read('main', { address, length })?.raw;
    if (!raw) throw new Error(`Nada en 0x${address.toString(16)}`);
    return new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
  }
  private u32 = (address: number) => this.view(address, 4).getUint32(0, true);

  private last = { map: 0, x: 0, y: 0 };

  /** El mapa (grupo y número) y la casilla. Sin rutina de VBlank, el juego puede estar cambiando el bloque de sitio: la de antes. */
  get place() {
    const block = this.u32(AT.block);
    if (!block || !this.u32(AT.vblank)) return this.last;
    const v = this.view(block, 6);
    return (this.last = { map: (v.getUint8(4) << 8) | v.getUint8(5), x: v.getInt16(0, true), y: v.getInt16(2, true) });
  }

  run(frames: number, ...buttons: string[]): void {
    this.emu.setInput(inputState(buttons));
    for (let i = 0; i < frames; i++) {
      this.emu.runFrame(i === frames - 1);
      this.onFrame();
    }
    this.frames += frames;
  }

  tap(button: string, after = 14): void {
    this.run(6, button);
    this.run(after);
  }

  /** Pasa el texto que haya con esa tecla, tantas veces. */
  talk(times: number, button = 'B'): void {
    for (let i = 0; i < times; i++) this.tap(button, 30);
  }

  /** Pulsa esas teclas por turnos hasta que se cumple. */
  until(what: string, done: () => boolean, keys: readonly string[], max = 30_000): void {
    const end = this.frames + max;
    for (let turn = 0; !done(); turn++) {
      if (this.frames > end) throw new Error(`No ha llegado: ${what}. Está en ${JSON.stringify(this.place)}`);
      if (keys.length) this.tap(keys[turn % keys.length]);
      else this.run(10);
    }
  }

  /** Desde aquí ya se sabe cuál es la rutina del mapa. */
  knowField(): void {
    this.field = this.u32(AT.screen);
  }

  get onField(): boolean {
    return this.u32(AT.screen) === this.field;
  }

  /** Lo que ocupa cada personaje, sin contar al protagonista, que es el primero. */
  people(): Tile[] {
    const v = this.view(AT.objects, OBJECTS.count * OBJECTS.size);
    return Array.from({ length: OBJECTS.count - 1 }, (_, i) => (i + 1) * OBJECTS.size)
      .filter((at) => v.getUint8(at) & 1)
      .map((at) => ({ x: v.getInt16(at + 0x10, true) - BORDER, y: v.getInt16(at + 0x12, true) - BORDER }));
  }

  /** Los carteles del mapa. */
  signs(): Tile[] {
    const events = this.u32(AT.header + 4);
    const count = this.view(events, 4).getUint8(3);
    if (!count) return [];
    const v = this.view(this.u32(events + 16), count * SIGN.size);
    return Array.from({ length: count }, (_, i) => i * SIGN.size)
      .filter((at) => v.getUint8(at + 5) <= SIGN.last)
      .map((at) => ({ x: v.getUint16(at, true), y: v.getUint16(at + 2, true) }));
  }

  /** Que ningún entrenador de los que hay alrededor lo vea. */
  unseen(): void {
    for (let i = 1; i < OBJECTS.count; i++) this.emu.write('main', AT.objects + i * OBJECTS.size + 7, Uint8Array.of(0));
  }

  /** Las puertas del mapa y adónde llevan. */
  private doors(): (Tile & { to: number })[] {
    const events = this.u32(AT.header + 4);
    const count = this.view(events, 2).getUint8(1);
    if (!count) return [];
    const v = this.view(this.u32(events + 8), count * 8);
    return Array.from({ length: count }, (_, i) => i * 8).map((at) => ({
      x: v.getInt16(at, true),
      y: v.getInt16(at + 2, true),
      to: (v.getUint8(at + 7) << 8) | v.getUint8(at + 6),
    }));
  }

  /** Las casillas del mapa, con las siete de alrededor, que son de los de al lado: su tamaño y si en una se puede pisar. */
  ground() {
    const layout = this.view(AT.layout, 12);
    const [width, height] = [layout.getInt32(0, true), layout.getInt32(4, true)];
    const blocks = this.view(layout.getUint32(8, true), width * height * 2);
    const at = ({ x, y }: Tile) => blocks.getUint16(((y + BORDER) * width + x + BORDER) * 2, true);
    const lists = [0, 4].map((next) => this.u32(this.u32(this.u32(AT.header) + TILES.primary + next) + TILES.attributes));
    const behavior = (t: Tile) => {
      const id = at(t) & TILES.id;
      const list = id < TILES.second ? lists[0] : lists[1] - TILES.second * 2;
      return this.view(list + id * 2, 1).getUint8(0);
    };
    const isGrass = (t: Tile) => behavior(t) === TILES.grass;
    const isWater = (b: number) => b >= TILES.water[0] && b <= TILES.water[1];
    const walkable = (t: Tile) => !(at(t) & 0x0c00) && !isWater(behavior(t));
    return { w: width - 2 * BORDER - 1, h: height - 2 * BORDER, walkable, isGrass, isWater: (t: Tile) => !(at(t) & 0x0c00) && isWater(behavior(t)) };
  }

  /** El camino más corto hasta una casilla que valga, o null. A las de `through` se puede entrar aunque sean pared: son puertas. */
  private path(goal: (t: Tile) => boolean, through: readonly Tile[] = []): Direction[] | null {
    const { w, h, walkable } = this.ground();
    const people = this.people();
    const doors = this.doors();
    const open = (t: Tile) =>
      t.x >= 0 &&
      t.y >= 0 &&
      t.x < w &&
      t.y < h &&
      !people.some((p) => same(p, t)) &&
      (through.some((d) => same(d, t)) || (!doors.some((d) => same(d, t)) && walkable(t)));
    const start = this.place;
    const seen = new Set([start.y * w + start.x]);
    let front: { at: Tile; way: Direction[] }[] = [{ at: start, way: [] }];
    while (front.length) {
      const hit = front.find((f) => goal(f.at));
      if (hit) return hit.way;
      front = front.flatMap(({ at, way }) =>
        DIRECTIONS.flatMap((d) => {
          const next = { x: at.x + STEPS[d][0], y: at.y + STEPS[d][1] };
          const key = next.y * w + next.x;
          if (seen.has(key) || !open(next)) return [];
          seen.add(key);
          return [{ at: next, way: [...way, d] }];
        }),
      );
    }
    return null;
  }

  /** Da un paso. Si no se mueve, hay alguien hablando: pasa el texto con B. */
  private step(direction: Direction): void {
    const before = this.place;
    for (let i = 0; i < 5; i++) {
      this.run(8, direction);
      if (!same(before, this.place) || before.map !== this.place.map) break;
    }
    this.run(10);
    if (same(before, this.place) && before.map === this.place.map) this.tap('B');
  }

  /** Va hasta una casilla que valga. Lo que salga por el camino lo resuelve: combates, textos y gente que se cruza. */
  private go(what: string, goal: (t: Tile) => boolean, arrived: () => boolean, through?: readonly Tile[], last?: Direction): void {
    const end = this.frames + 12_000;
    while (!arrived()) {
      if (this.frames > end) throw new Error(`No ha llegado: ${what}. Está en ${JSON.stringify(this.place)}`);
      if (!this.onField) this.tap('A');
      else {
        const way = this.path(goal, through);
        const next = way?.[0] ?? (way ? last : undefined);
        if (next) this.step(next);
        else this.tap('B');
      }
    }
  }

  to(x: number, y: number): void {
    this.go(
      `${x},${y}`,
      (t) => t.x === x && t.y === y,
      () => same(this.place, { x, y }),
    );
  }

  /** A la hierba alta más cercana. */
  toGrass(): void {
    const { isGrass } = this.ground();
    this.go('la hierba', isGrass, () => isGrass(this.place));
  }

  /** Va y viene por la hierba alta hasta que se cumple: que salga un salvaje, por ejemplo. */
  stroll(what: string, done: () => boolean, max = 30_000): void {
    const end = this.frames + max;
    this.toGrass();
    for (let turn = 0; !done(); turn++) {
      if (this.frames > end) throw new Error(`No ha llegado: ${what}. Está en ${JSON.stringify(this.place)}`);
      this.wander(turn);
    }
  }

  /** Un paso por la hierba alta, sin salir de ella. */
  wander(turn: number): void {
    const { isGrass, walkable } = this.ground();
    const near = DIRECTIONS.filter((d) => {
      const next = { x: this.place.x + STEPS[d][0], y: this.place.y + STEPS[d][1] };
      return isGrass(next) && walkable(next);
    });
    if (this.onField && near.length) this.step(near[turn % near.length]);
    else this.run(10);
  }

  /** En qué opción está el cursor del menú de Start. */
  get menu(): number {
    return this.view(AT.menu, 1).getUint8(0);
  }

  /** Guarda en el juego, y devuelve la partida. */
  save(): Uint8Array {
    const before = this.emu.saveRam()!.slice();
    this.tap('START', 30);
    this.until('Guardar, en el menú', () => this.menu === this.view(AT.menu + 1, 1).getUint8(0) - SAVE_FROM_END, ['DOWN'], 1_000);
    this.until('guardar', () => Buffer.compare(before, this.emu.saveRam()!) !== 0, ['A'], 2_000);
    this.run(600); // escribe por partes, y luego lo dice
    this.talk(4);
    return this.emu.saveRam()!.slice();
  }

  /** Al lado de esa casilla, y mirándola. */
  nextTo(target: Tile): void {
    const near = (t: Tile) => Math.abs(t.x - target.x) + Math.abs(t.y - target.y) === 1;
    this.go(`junto a ${target.x},${target.y}`, near, () => near(this.place));
    const look = DIRECTIONS.find((d) => same({ x: this.place.x + STEPS[d][0], y: this.place.y + STEPS[d][1] }, target))!;
    this.run(4, look);
    this.run(16);
  }

  /** Por la puerta que lleva a ese mapa. En las alfombras y las escaleras hay que empujar hacia `push`. */
  enter(map: number, push: Direction): void {
    const doors = this.doors().filter((d) => d.to === map);
    if (!doors.length) throw new Error(`Desde ${JSON.stringify(this.place)} no hay puerta al mapa ${map}`);
    this.go(
      `la puerta al mapa ${map}`,
      (t) => doors.some((d) => same(d, t)),
      () => this.place.map === map,
      doors,
      push,
    );
    this.run(90);
  }

  /** Al mapa de al lado, por el borde. */
  cross(map: number, side: Direction): void {
    const { w, h, walkable } = this.ground();
    const edge = (t: Tile) => {
      const beyond = { x: t.x + STEPS[side][0], y: t.y + STEPS[side][1] };
      return (beyond.x < 0 || beyond.y < 0 || beyond.x >= w || beyond.y >= h) && walkable(beyond);
    };
    this.go(`el mapa ${map}`, edge, () => this.place.map === map, undefined, side);
    this.run(30);
  }
}
