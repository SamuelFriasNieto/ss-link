// Busca un sprite dentro de una imagen del juego (tools/sprites/cli.ts).
interface Picture {
  width: number;
  height: number;
  rgba: ArrayLike<number>;
}

/** Los colores de la DS son de 5 bits y cada quien los pasa a 8 a su manera: un paso de diferencia es el mismo color. */
const SAME = 8;

/** El sitio donde mejor encaja, con cuántos de sus píxeles visibles no coinciden (0: está entero). */
export function findSprite(image: Picture, sprite: Picture): { x: number; y: number; missed: number; visible: number } {
  // De cada píxel visible, dónde cae desde la esquina y su color: con todo ya calculado, en QuickJS tarda una fracción.
  const dots: number[] = [];
  for (let i = 0; i < sprite.width * sprite.height; i++) {
    const [r, g, b, alpha] = [0, 1, 2, 3].map((c) => sprite.rgba[i * 4 + c]);
    if (alpha) dots.push((Math.floor(i / sprite.width) * image.width + (i % sprite.width)) * 4, r, g, b);
  }
  const { rgba } = image;
  let best = { x: 0, y: 0, missed: Infinity, visible: dots.length / 4 };
  for (let y = 0; y <= image.height - sprite.height; y++)
    for (let x = 0; x <= image.width - sprite.width; x++) {
      const corner = (y * image.width + x) * 4;
      let missed = 0;
      for (let d = 0; d < dots.length; d += 4) {
        const at = corner + dots[d];
        const off = Math.abs(rgba[at] - dots[d + 1]) > SAME || Math.abs(rgba[at + 1] - dots[d + 2]) > SAME || Math.abs(rgba[at + 2] - dots[d + 3]) > SAME;
        if (off && ++missed >= best.missed) break;
      }
      if (missed < best.missed) best = { ...best, x, y, missed };
    }
  return best;
}
