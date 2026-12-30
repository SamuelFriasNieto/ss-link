// Los dibujos de la consola: baldosas de 8×8 a medio byte por píxel, y colores de 15 bits.
const TILE = 8;
const TILE_BYTES = 32;

export type Rgb = readonly [red: number, green: number, blue: number];

/** Un color de la consola, con 8 bits por componente. */
export function rgb15(color: number): Rgb {
  const to8 = (c: number) => (c << 3) | (c >>> 2);
  return [to8(color & 31), to8((color >>> 5) & 31), to8((color >>> 10) & 31)];
}

/** Dibuja baldosas seguidas, en filas de ese ancho en píxeles, como RGBA. El color 0 es transparente. */
export function drawTiles(tiles: Uint8Array, colors: readonly Rgb[], width: number): Uint8Array {
  const rgba = new Uint8Array(tiles.length * 2 * 4);
  for (let i = 0; i < tiles.length * 2; i++) {
    const color = (tiles[i >> 1] >> ((i & 1) * 4)) & 0xf;
    if (!color) continue;
    const tile = Math.floor(i / (TILE_BYTES * 2));
    const [column, row] = [tile % (width / TILE), Math.floor(tile / (width / TILE))];
    const [x, y] = [column * TILE + (i % TILE), row * TILE + (Math.floor(i / TILE) % TILE)];
    rgba.set([...colors[color], 255], (y * width + x) * 4);
  }
  return rgba;
}
