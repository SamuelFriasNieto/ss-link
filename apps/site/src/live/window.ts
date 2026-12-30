// Una de las dos ventanas que viajan: una copia de la de la portada con un lienzo en lugar de la foto. En él se pinta la mitad de
// la escena que le toca, el mosaico con el que cambia y lo que la app dibuja encima.
import type { Clips } from './clips';
import type { Rect } from './layout';
import { clamp } from './math';
import { TOGETHER } from './moments';
import { mosaicAt, transition } from './mosaic';
import { type Bubble, bubbleSize, drawBubble, drawFollow } from './overlay';
import { gameAt, SCENES, SCREEN, type SceneId, type Side } from './scenes';
import type { Motion } from './spring';
import { texts } from '../texts';

const { width: W, height: H } = SCREEN;
const FLASH = 380;
/** Lo que tarda de sobra la ventana del combate en volver a enseñar una sola pantalla. */
const SHRINK = 1200;

export class MovingWindow {
  readonly el: HTMLElement;
  readonly screen: HTMLElement;
  /** Lo que se mueve entre capítulo y capítulo, o null si acaba de llegar y se pone en su sitio de golpe. */
  motion: Motion | null = null;
  /** Lo que mide de ancho la pantalla, en la página. */
  width = 1;
  scene: SceneId = 'towns';
  previous: SceneId | null = null;
  private changedAt = -Infinity;
  private flashedAt = -Infinity;
  /** El rótulo que dice de qué juego es. */
  private readonly label: HTMLElement;
  private readonly texts = texts();
  private readonly canvas = document.createElement('canvas');
  private readonly pen = this.canvas.getContext('2d', { alpha: false })!;
  /** El lienzo diminuto del que sale el mosaico. */
  private readonly tiny = document.createElement('canvas');
  private readonly tinyPen = this.tiny.getContext('2d')!;
  /** Píxeles del lienzo por píxel de la consola. */
  private k = 0;
  private css = '';

  constructor(
    readonly side: Side,
    still: HTMLElement,
    private readonly clips: Clips,
  ) {
    this.el = still.cloneNode(true) as HTMLElement;
    this.el.classList.add('moving');
    this.screen = this.el.querySelector<HTMLElement>('.screen')!;
    this.screen.replaceChildren(this.canvas);
    this.label = this.el.querySelector<HTMLElement>('figcaption span')!;
    // Lo que se lee son las quietas, que siguen en su sitio con su descripción.
    for (const part of this.el.children) part.setAttribute('aria-hidden', 'true');
  }

  /** Ajusta el lienzo a lo que ocupa: de 2 a 4 píxeles por cada uno de la consola. Al cambiarlo se borra: hay que pintarlo ya. */
  private fit(): void {
    const width = this.screen.clientWidth;
    if (!width) return;
    this.width = width;
    const k = clamp(Math.ceil((width * devicePixelRatio) / W), 2, 4);
    if (k === this.k) return;
    this.k = k;
    this.canvas.width = W * k;
    this.canvas.height = 2 * H * k;
  }

  /** Llena el hueco en el que esté. */
  fill(): void {
    this.css = '';
    this.el.removeAttribute('style');
    this.crop(0);
  }

  /** La pone en ese sitio de la mesa o de la página. */
  place(r: Rect, front: boolean): void {
    const px = (n: number) => `${n.toFixed(1)}px`;
    const css = `inset: auto; left: 0; top: 0; width: ${px(r.w)}; height: ${px(r.h)}; transform: translate3d(${px(r.x)}, ${px(r.y)}, 0); z-index: ${front ? 2 : 1}`;
    if (css === this.css) return;
    this.css = css;
    this.el.style.cssText = css;
  }

  /** Sube la imagen dentro de su hueco. */
  crop(shift: number): void {
    this.canvas.style.marginTop = shift ? `${shift}px` : '';
  }

  /** Enseña una escena de golpe. */
  show(scene: SceneId): void {
    this.scene = scene;
    this.previous = null;
  }

  /** Pasa a otra escena con el mosaico. */
  change(scene: SceneId, t: number): void {
    this.previous = this.scene;
    this.scene = scene;
    this.changedAt = t;
  }

  /** ¿Se ve todavía la escena de antes? */
  changing(t: number): boolean {
    return this.previous !== null && transition(t - this.changedAt) !== null;
  }

  flash(t: number): void {
    this.flashedAt = t;
  }

  /** Un punto de la pantalla de la consola, en la página. Un poco más arriba: a la altura de la cabeza de quien esté ahí. */
  point([x, y]: readonly [number, number]): { x: number; y: number } {
    const box = this.canvas.getBoundingClientRect();
    return { x: box.left + (x / W) * box.width, y: box.top + ((y - 8) / W) * box.width };
  }

  /** Pinta una escena entre dos alturas de la consola, en bloques de `block` píxeles. false: no hay de dónde. */
  private draw(id: SceneId, from: number, to: number, block = 1): boolean {
    const picture = this.clips.picture(id);
    if (!picture) return false;
    if (to <= from) return true;
    const { pen, k, tiny } = this;
    const { image, scale } = picture;
    const source = [this.side === 'ana' ? W * scale : 0, from * scale, W * scale, (to - from) * scale] as const;
    const target = [0, from * k, W * k, (to - from) * k] as const;
    pen.imageSmoothingEnabled = false;
    if (block > 1.4) {
      tiny.width = Math.max(9, Math.round(W / block));
      tiny.height = Math.round((tiny.width * (to - from)) / W);
      this.tinyPen.drawImage(image, ...source, 0, 0, tiny.width, tiny.height);
      pen.drawImage(tiny, 0, 0, tiny.width, tiny.height, ...target);
    } else pen.drawImage(image, ...source, ...target);
    return true;
  }

  /**
   * Pinta lo que toca ahora. `curtain`: a qué altura pasa la franja dorada, si está pasando. Devuelve false si aún no ha llegado
   * ni el clip ni la foto.
   */
  paint(t: number, curtain: number | null, bubbles: readonly Bubble[]): boolean {
    this.fit();
    const { clips, pen, k, scene, previous } = this;
    let painted: boolean;
    /** La escena que se ve, o la que más. */
    let main: SceneId;
    if (curtain !== null) {
      const y = Math.round(clamp(curtain, 0, H));
      main = y > H / 2 ? 'towns' : 'map';
      painted = this.draw('towns', 0, y) && this.draw('map', y, H);
    } else {
      const change = previous && transition(t - this.changedAt);
      const block = change ? change.block : clips.playing(scene) ? mosaicAt(SCENES[scene], clips.time(scene)) : 1;
      main = change?.old ? previous! : scene;
      painted = this.draw(main, 0, H, block);
      // La pantalla de abajo solo está en el combate: se ve ya mientras la ventana crece y sigue mientras encoge.
      const lower = SCENES[scene].screens === 2 ? scene : previous && SCENES[previous].screens === 2 && t - this.changedAt < SHRINK ? previous : null;
      if (lower) this.draw(lower, H, 2 * H, block);
    }
    if (!painted) return false; // sin nada debajo que lo borre, lo de encima se amontonaría
    const game = gameAt(SCENES[main], clips.time(main));
    const name = this.texts.games[game];
    if (this.label.textContent !== name) this.label.textContent = name;

    const map = scene === 'map';
    if ((scene === 'towns' || map) && (!map || clips.time('map') > TOGETHER)) {
      const over = new Set<Side>();
      for (const b of bubbles) {
        const size = bubbleSize(t - b.at, b.side === this.side);
        if (size === null) continue;
        drawBubble(pen, k, game, this.side, b, size);
        over.add(b.side);
      }
      if (map && this.side === 'leo' && curtain === null && !this.changing(t))
        drawFollow(pen, k, (W * k) / this.width, game, this.texts.follow, over.has('ana'));
    }

    const flash = (t - this.flashedAt) / FLASH;
    if (flash < 1) {
      pen.fillStyle = `rgba(255, 255, 255, ${0.85 * (1 - flash)})`;
      pen.fillRect(0, 0, W * k, 2 * H * k);
    }
    return true;
  }
}
