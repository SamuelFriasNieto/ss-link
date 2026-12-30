// Lo que viaja de una partida a la otra: cuadraditos sueltos por encima de la página.
import type { Color } from './moments';

export interface Point {
  x: number;
  y: number;
}

const COLORS: Record<Color, string> = { gold: '#f0c25a', silver: '#a9c3f5' };

function square(size: number, color: Color): HTMLElement {
  const el = document.createElement('i');
  el.className = 'spark';
  el.style.cssText = `width: ${size}px; height: ${size}px; background: ${COLORS[color]}`;
  document.body.append(el);
  return el;
}

/**
 * Una estela de ocho, cada vez más pequeños, en curva de `a` a `b`: pasa por `via` o, si no, por encima de los dos.
 * `pixel`: lo que mide en la página un píxel de la consola.
 */
export function spark(a: Point, b: Point, color: Color, pixel: number, via?: Point): void {
  const middle = via ?? { x: (a.x + b.x) / 2, y: Math.min(a.y, b.y) - innerHeight * 0.09 };
  const pull = { x: 2 * middle.x - (a.x + b.x) / 2, y: 2 * middle.y - (a.y + b.y) / 2 };
  const largest = Math.max(6, pixel * 5);
  for (let i = 0; i < 8; i++) {
    const size = largest * (1 - i * 0.095);
    const el = square(size, color);
    const path = Array.from({ length: 17 }, (_, step) => {
      const u = step / 16;
      const v = 1 - u;
      const at = (p: 'x' | 'y') => v * v * a[p] + 2 * v * u * pull[p] + u * u * b[p] - size / 2;
      return { transform: `translate(${at('x')}px, ${at('y')}px)` };
    });
    el.animate(path, { duration: 430, delay: i * 22, easing: 'cubic-bezier(.4, 0, .3, 1)', fill: 'both' }).onfinish = () => el.remove();
  }
}

/** Diez que salen disparados de un punto, al llegar. */
export function burst(at: Point, color: Color, pixel: number): void {
  const size = Math.max(6, pixel * 4);
  for (let i = 0; i < 10; i++) {
    const el = square(size, color);
    const angle = (i / 10) * 2 * Math.PI;
    const far = size * (4 + (i % 3) * 2.2);
    el.animate(
      [
        { transform: `translate(${at.x}px, ${at.y}px)` },
        { transform: `translate(${at.x + Math.cos(angle) * far}px, ${at.y + Math.sin(angle) * far}px) scale(0)` },
      ],
      { duration: 520, easing: 'cubic-bezier(.1, .7, .3, 1)', fill: 'both' },
    ).onfinish = () => el.remove();
  }
}
