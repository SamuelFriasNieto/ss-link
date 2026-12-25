// La luz de detrás de las ventanas: la propia escena, pintada en un lienzo de 48×18 que style.css difumina y aquí se estira.
import type { Picture } from './clips';
import { SCREEN } from './scenes';

/** Cada cuánto se renueva, en milisegundos. No cambia de golpe: cada vez se mezcla un poco con lo que había. */
const EVERY = 60;
const BLEND = 0.28;

export class Light {
  private readonly pen: CanvasRenderingContext2D;
  private last = 0;

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.pen = canvas.getContext('2d')!;
  }

  hide(): void {
    this.canvas.style.opacity = '0';
  }

  /** La pone detrás de las dos ventanas, con los colores de lo que enseñan. */
  follow(t: number, picture: Picture | null, a: DOMRect, b: DOMRect): void {
    const { canvas, pen } = this;
    canvas.style.opacity = 'var(--light)';
    if (picture && t - this.last > EVERY) {
      this.last = t;
      const { image, scale } = picture;
      const [w, h] = [SCREEN.width * scale, SCREEN.height * scale];
      const half = canvas.width / 2;
      pen.globalAlpha = BLEND;
      pen.drawImage(image, 0, 0, w, h, 0, 0, half, canvas.height);
      pen.drawImage(image, w, 0, w, h, half, 0, half, canvas.height);
    }
    const [left, right] = [Math.min(a.left, b.left), Math.max(a.right, b.right)];
    const [top, bottom] = [Math.min(a.top, b.top), Math.max(a.bottom, b.bottom)];
    const w = (right - left) * 1.42;
    const h = (bottom - top) * 1.7;
    canvas.style.transform = `translate(${(left + right - w) / 2}px, ${(top + bottom - h) / 2}px) scale(${w / canvas.width}, ${h / canvas.height})`;
  }
}
