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
  const dots: number[] = [];
  for (let i = 0; i < sprite.width * sprite.height; i++) if (sprite.rgba[i * 4 + 3]) dots.push(i);
  let best = { x: 0, y: 0, missed: Infinity, visible: dots.length };
  for (let y = 0; y <= image.height - sprite.height; y++)
    for (let x = 0; x <= image.width - sprite.width; x++) {
      let missed = 0;
      for (const i of dots) {
        const at = ((y + Math.floor(i / sprite.width)) * image.width + x + (i % sprite.width)) * 4;
        if ([0, 1, 2].some((c) => Math.abs(image.rgba[at + c] - sprite.rgba[i * 4 + c]) > SAME) && ++missed >= best.missed) break;
      }
      if (missed < best.missed) best = { ...best, x, y, missed };
    }
  return best;
}
