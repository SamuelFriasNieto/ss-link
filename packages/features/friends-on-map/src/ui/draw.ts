// Dibuja encima del juego lo que dice el plan (ADR 0048): emotes, etiquetas y flechas. El lienzo cubre todo el hueco del
// juego, a la resolución de la ventana para que el texto se lea; cada cosa va en la caja de su pantalla.
import type { PlacedScreen } from '@ss-link/core';
import type { Emote } from '../messages';
import type { OverlayPlan } from './plan';

/** Lo que se usa del contexto 2D del lienzo: así los tests dan uno de mentira. */
export type Pen = Pick<
  CanvasRenderingContext2D,
  | 'clearRect'
  | 'fillText'
  | 'measureText'
  | 'beginPath'
  | 'moveTo'
  | 'lineTo'
  | 'arcTo'
  | 'arc'
  | 'closePath'
  | 'fill'
  | 'stroke'
  | 'save'
  | 'restore'
  | 'translate'
  | 'rotate'
> & {
  font: string;
  fillStyle: string | CanvasGradient | CanvasPattern;
  strokeStyle: string | CanvasGradient | CanvasPattern;
  lineWidth: number;
  textAlign: CanvasTextAlign;
  textBaseline: CanvasTextBaseline;
};

export const GLYPHS: Record<Emote, string> = {
  exclamation: '!',
  question: '?',
  heart: '♥',
  smile: '☺',
  cross: '✖',
  check: '✔',
  dots: '…',
  zzz: 'Zzz',
};

/** Medidas en píxeles de la consola: crecen con la pantalla. */
const BUBBLE = { height: 16, pad: 5, lift: 4, font: 11 };
const ARROW = { size: 5, aboveHead: 6, aboveBubble: 24 };
/** Las etiquetas, en píxeles de la ventana: se leen igual con la pantalla grande o pequeña. */
const LABEL = { font: 13, height: 20, gap: 4, pad: 7, dot: 4, margin: 6 };

function roundRect(p: Pen, x: number, y: number, w: number, h: number, r: number): void {
  p.beginPath();
  p.moveTo(x + r, y);
  p.arcTo(x + w, y, x + w, y + h, r);
  p.arcTo(x + w, y + h, x, y + h, r);
  p.arcTo(x, y + h, x, y, r);
  p.arcTo(x, y, x + w, y, r);
  p.closePath();
}

/** `ratio`: píxeles del lienzo por píxel de la ventana (`devicePixelRatio`). */
export function drawOverlay(p: Pen, plan: OverlayPlan, screens: readonly PlacedScreen[], ratio: number, size = { width: 0, height: 0 }): void {
  p.clearRect(0, 0, size.width * ratio, size.height * ratio);
  /** De un punto de una pantalla de la consola, a píxeles del lienzo, y su escala. */
  const place = (screen: number, x: number, y: number) => {
    const s = screens[screen];
    if (!s) return null;
    const scale = (s.height / s.area.height) * ratio; // a lo alto: con la panorámica (ADR 0064), a lo ancho está estirada
    return { x: (s.left + x * (s.width / s.area.width)) * ratio, y: (s.top + y * (s.height / s.area.height)) * ratio, scale };
  };

  const bubbleOver = new Set<string>();
  for (const { screen, x, y, emote } of plan.bubbles) {
    const at = place(screen, x, y);
    if (!at) continue;
    bubbleOver.add(`${screen}:${x}:${y}`);
    const k = at.scale;
    const glyph = GLYPHS[emote];
    p.font = `bold ${BUBBLE.font * k}px sans-serif`;
    const w = Math.max(BUBBLE.height, p.measureText(glyph).width / k + BUBBLE.pad * 2) * k;
    const [h, bottom] = [BUBBLE.height * k, at.y - BUBBLE.lift * k];
    p.fillStyle = 'rgba(255, 255, 255, 0.95)';
    p.strokeStyle = '#303030';
    p.lineWidth = Math.max(1, k);
    roundRect(p, at.x - w / 2, bottom - h, w, h, h / 3);
    p.fill();
    p.stroke();
    p.fillStyle = emote === 'heart' || emote === 'cross' ? '#d83a3a' : '#202020';
    p.textAlign = 'center';
    p.textBaseline = 'middle';
    p.fillText(glyph, at.x, bottom - h / 2);
  }

  for (const { screen, x, y, edge, angle, color } of plan.arrows) {
    const at = place(screen, x, y);
    if (!at) continue;
    const k = at.scale;
    const lift = edge ? 0 : (bubbleOver.has(`${screen}:${x}:${y}`) ? ARROW.aboveBubble : ARROW.aboveHead) * k;
    p.save();
    p.translate(at.x, at.y - lift);
    p.rotate(angle);
    p.beginPath();
    p.moveTo(ARROW.size * k, 0);
    p.lineTo(-ARROW.size * k, -ARROW.size * k * 0.8);
    p.lineTo(-ARROW.size * k * 0.5, 0);
    p.lineTo(-ARROW.size * k, ARROW.size * k * 0.8);
    p.closePath();
    p.fillStyle = color;
    p.strokeStyle = '#202020';
    p.lineWidth = Math.max(1, k * 0.6);
    p.fill();
    p.stroke();
    p.restore();
  }

  const map = screens[0];
  if (!map) return;
  p.font = `${LABEL.font * ratio}px sans-serif`;
  p.textAlign = 'left';
  p.textBaseline = 'middle';
  plan.labels.forEach(({ text, color }, i) => {
    const x = (map.left + LABEL.margin) * ratio;
    const y = (map.top + LABEL.margin + i * (LABEL.height + LABEL.gap)) * ratio;
    const w = p.measureText(text).width + (LABEL.pad * 3 + LABEL.dot * 2) * ratio;
    p.fillStyle = 'rgba(20, 20, 20, 0.78)';
    roundRect(p, x, y, w, LABEL.height * ratio, (LABEL.height / 2) * ratio);
    p.fill();
    p.fillStyle = color;
    p.beginPath();
    p.arc(x + (LABEL.pad + LABEL.dot) * ratio, y + (LABEL.height / 2) * ratio, LABEL.dot * ratio, 0, Math.PI * 2);
    p.fill();
    p.fillStyle = '#ffffff';
    p.fillText(text, x + (LABEL.pad * 2 + LABEL.dot * 2) * ratio, y + (LABEL.height / 2) * ratio);
  });
}
