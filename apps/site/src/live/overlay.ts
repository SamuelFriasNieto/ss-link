// Lo que la app dibuja encima del juego: los bocadillos, la flecha y la etiqueta de «Seguir». Las medidas y los colores son los de
// packages/features/friends-on-map/src/ui/draw.ts; no se importan de allí para que un cambio en la app no pueda romper la web.
import { clamp } from './math';
import { PLAYERS } from './moments';
import type { Game, Side } from './scenes';

/** Los emotes de la app, en el orden de sus teclas (1 a 8). `\ufe0e`: que salgan como letra y no como emoji de color. */
export const EMOTES = {
  exclamation: '!',
  question: '?',
  heart: '♥\ufe0e',
  smile: '☺\ufe0e',
  cross: '✖\ufe0e',
  check: '✔\ufe0e',
  dots: '…',
  zzz: 'Zzz',
} as const;
export type EmoteId = keyof typeof EMOTES;

/** Lo que contesta Ana a cada uno. */
export const REPLIES: Record<EmoteId, EmoteId> = {
  exclamation: 'question',
  question: 'exclamation',
  heart: 'heart',
  smile: 'smile',
  cross: 'dots',
  check: 'check',
  dots: 'question',
  zzz: 'exclamation',
};

export interface Bubble {
  side: Side;
  emote: EmoteId;
  /** Cuándo se mandó. */
  at: number;
}

/** Lo que tarda en llegar a la otra partida, en milisegundos: lo que la chispa en cruzar. */
export const CROSSING = 430;
const LIFE = 2000;
const POP = 170;
const LEAVE = 120;

/** De qué tamaño se ve un bocadillo (1 es el suyo) a los `age` milisegundos de mandarlo, o null si no se ve. */
export function bubbleSize(age: number, own: boolean): number | null {
  const shown = own ? age : age - CROSSING;
  if (shown < 0 || shown > LIFE) return null;
  if (shown > LIFE - LEAVE) return (LIFE - shown) / LEAVE;
  const left = clamp(shown / POP) - 1;
  return 1 + 2.7 * left ** 3 + 1.7 * left ** 2; // se pasa un poco y vuelve
}

/** El bocadillo de quien manda el emote, en la partida de `side`. `k`: píxeles del lienzo por píxel de la consola. */
export function drawBubble(c: CanvasRenderingContext2D, k: number, game: Game, side: Side, { side: who, emote }: Bubble, size: number): void {
  const [x, y] = PLAYERS[game][side][who];
  const glyph = EMOTES[emote];
  c.save();
  c.translate(x * k, (y - 4) * k);
  c.scale(size, size);
  c.font = `bold ${11 * k}px "Segoe UI Symbol", sans-serif`;
  const w = Math.max(16, c.measureText(glyph).width / k + 10) * k;
  const h = 16 * k;
  c.fillStyle = 'rgba(255, 255, 255, 0.95)';
  c.strokeStyle = '#303030';
  c.lineWidth = Math.max(1, k);
  c.beginPath();
  c.roundRect(-w / 2, -h, w, h, h / 3);
  c.fill();
  c.stroke();
  c.fillStyle = emote === 'heart' || emote === 'cross' ? '#d83a3a' : '#202020';
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillText(glyph, 0, -h / 2);
  c.restore();
}

/** En la partida de Leo, la flecha encima de Ana y la etiqueta que dice a cuánto está. `z`: píxeles del lienzo por píxel de la página. */
export function drawFollow(c: CanvasRenderingContext2D, k: number, z: number, game: Game, aboveBubble: boolean): void {
  const [x, y] = PLAYERS[game].leo.ana;
  const s = 5 * k;
  c.save();
  c.translate(x * k, (y - (aboveBubble ? 24 : 6)) * k);
  c.rotate(Math.PI / 2);
  c.beginPath();
  c.moveTo(s, 0);
  c.lineTo(-s, -s * 0.8);
  c.lineTo(-s * 0.5, 0);
  c.lineTo(-s, s * 0.8);
  c.closePath();
  c.fillStyle = '#ff5a5f';
  c.strokeStyle = '#202020';
  c.lineWidth = Math.max(1, k * 0.6);
  c.fill();
  c.stroke();
  c.restore();

  const text = 'Ana · 2 casillas';
  c.font = `${13 * z}px Figtree, sans-serif`;
  c.textAlign = 'left';
  c.textBaseline = 'middle';
  const w = c.measureText(text).width + 29 * z;
  c.fillStyle = 'rgba(20, 20, 20, 0.78)';
  c.beginPath();
  c.roundRect(8 * z, 8 * z, w, 22 * z, 11 * z);
  c.fill();
  c.fillStyle = '#ff5a5f';
  c.beginPath();
  c.arc(19 * z, 19 * z, 4 * z, 0, Math.PI * 2);
  c.fill();
  c.fillStyle = '#ffffff';
  c.fillText(text, 30 * z, 19.5 * z);
}
