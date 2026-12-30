// Cómo encajan los mapas de Esmeralda. Cada uno cuenta sus casillas desde cero, y la ROM dice cuáles se tocan y por dónde.
// Con eso se numeran seguidas las de una zona entera (ADR 0028), y un amigo se ve también en la ruta de al lado.
import type { Memory } from '@ss-link/core';

const HEADER = { size: 0x1c, layout: 0x00, connections: 0x0c, kind: 0x17 };
const CONNECTION = { size: 12, side: 0, offset: 4, group: 8, map: 9 };
/** Hacia dónde está el otro mapa. Los demás valores son bajar y subir buceando, que no siguen la cuadrícula. */
const SIDE = { down: 1, up: 2, left: 3, right: 4 };
const MAX_CONNECTIONS = 16;
/** Más que los mapas de cualquier zona: con más, es que se está leyendo otra cosa. */
const MAX_MAPS = 256;
const UNDERWATER = 5;
const ROM = 0x0800_0000;

interface Tile {
  x: number;
  y: number;
}
interface MapShape {
  width: number;
  height: number;
  underwater: boolean;
  /** Los que lo tocan, y dónde cae su esquina en las casillas de este. */
  beside: ReadonlyMap<number, Tile>;
}

export class Grid {
  private readonly shapes = new Map<number, MapShape | null>();
  /** De cada mapa de una zona, su esquina en la cuenta seguida. */
  private readonly corners = new Map<number, Tile & { area: number }>();

  /** `tableAt`: el sitio del código que nombra la tabla de mapas. */
  constructor(
    private readonly memory: Memory,
    private readonly region: string,
    private readonly tableAt: number,
  ) {}

  /** Dónde empieza ese mapa en la cuenta de su zona, o null si no toca a ninguno (un interior). Solo con un mapa del juego. */
  corner(map: number): (Tile & { area: number }) | null {
    if (!this.corners.has(map) && this.shape(map)?.beside.size) this.number(map);
    return this.corners.get(map) ?? null;
  }

  /**
   * Una casilla de otro mapa de la zona, contada desde el tuyo, o null si no es de ella. Entre dos que se tocan va por
   * donde se tocan: la cuenta seguida da la vuelta a Hoenn, y en un sitio no cierra por dos casillas.
   */
  from(mine: number, { mapId, x, y, area }: Tile & { mapId: number; area?: number }): Tile | null {
    const here = this.corner(mine);
    const there = here && area === here.area ? this.corners.get(mapId) : undefined;
    if (!here || !there || there.area !== area) return null;
    const next = mapId === mine ? { x: 0, y: 0 } : (this.shape(mine)!.beside.get(mapId) ?? { x: there.x - here.x, y: there.y - here.y });
    return { x: x - there.x + next.x, y: y - there.y + next.y };
  }

  underwater = (map: number): boolean => this.shape(map)?.underwater ?? false;

  /** Numera la zona de ese mapa. Empieza siempre por el mismo, para que a dos jugadores les salga igual. */
  private number(map: number): void {
    const reached = this.walk(map);
    const first = Math.min(...reached.keys());
    const placed = this.walk(first);
    const [left, top] = [Math.min(...[...placed.values()].map((t) => t.x)), Math.min(...[...placed.values()].map((t) => t.y))];
    for (const [id, { x, y }] of placed) this.corners.set(id, { x: x - left, y: y - top, area: first });
  }

  private walk(start: number): Map<number, Tile> {
    const seen = new Map<number, Tile>([[start, { x: 0, y: 0 }]]);
    for (const [map, at] of seen) {
      for (const [next, by] of this.shape(map)?.beside ?? []) {
        if (!seen.has(next) && seen.size < MAX_MAPS) seen.set(next, { x: at.x + by.x, y: at.y + by.y });
      }
    }
    return seen;
  }

  private view = (address: number, length: number): DataView | null => {
    const raw = address >= ROM ? this.memory.read(this.region, { address, length })?.raw : null;
    return raw ? new DataView(raw.buffer, raw.byteOffset, length) : null;
  };
  private pointer = (address: number) => this.view(address, 4)?.getUint32(0, true) ?? 0;
  private header = (map: number) => this.view(this.pointer(this.pointer(this.pointer(ROM + this.tableAt) + (map >> 8) * 4) + (map & 0xff) * 4), HEADER.size);

  private size(map: number): { width: number; height: number } | null {
    const layout = this.view(this.header(map)?.getUint32(HEADER.layout, true) ?? 0, 8);
    return layout && { width: layout.getInt32(0, true), height: layout.getInt32(4, true) };
  }

  private shape(map: number): MapShape | null {
    if (!this.shapes.has(map)) this.shapes.set(map, this.read(map));
    return this.shapes.get(map)!;
  }

  private read(map: number): MapShape | null {
    const header = this.header(map);
    const size = this.size(map);
    if (!header || !size) return null;
    const beside = new Map<number, Tile>();
    const list = this.view(header.getUint32(HEADER.connections, true), 8);
    const count = Math.min(list?.getInt32(0, true) ?? 0, MAX_CONNECTIONS);
    const rows = count > 0 ? this.view(list!.getUint32(4, true), count * CONNECTION.size) : null;
    for (let at = 0; rows && at < count * CONNECTION.size; at += CONNECTION.size) {
      const [side, offset] = [rows.getUint8(at + CONNECTION.side), rows.getInt32(at + CONNECTION.offset, true)];
      const next = (rows.getUint8(at + CONNECTION.group) << 8) | rows.getUint8(at + CONNECTION.map);
      const other = this.size(next);
      if (!other) continue;
      if (side === SIDE.down) beside.set(next, { x: offset, y: size.height });
      else if (side === SIDE.up) beside.set(next, { x: offset, y: -other.height });
      else if (side === SIDE.left) beside.set(next, { x: -other.width, y: offset });
      else if (side === SIDE.right) beside.set(next, { x: size.width, y: offset });
    }
    return { ...size, underwater: header.getUint8(HEADER.kind) === UNDERWATER, beside };
  }
}
