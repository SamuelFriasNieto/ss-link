import { describe, expect, test } from 'vitest';
import type { PlacedScreen } from '@ss-link/core';
import { drawOverlay, GLYPHS, type Pen } from './draw';
import type { OverlayPlan } from './plan';

/** Un lienzo de mentira: apunta qué texto se escribe y dónde. */
function pen() {
  const texts: { text: string; x: number; y: number }[] = [];
  const shapes: string[] = [];
  /** Los puntos de los trazos (moveTo y lineTo), sin la posición ni el giro. */
  const points: [number, number][] = [];
  const p: Pen = {
    clearRect: () => shapes.push('borrar'),
    fillText: (text, x, y) => void texts.push({ text, x, y }),
    measureText: (text) => ({ width: text.length * 6 }) as TextMetrics,
    beginPath: () => {},
    moveTo: (x, y) => void points.push([x, y]),
    lineTo: (x, y) => void points.push([x, y]),
    arcTo: () => {},
    arc: () => {},
    closePath: () => {},
    fill: () => void shapes.push('relleno'),
    stroke: () => {},
    save: () => {},
    restore: () => {},
    translate: () => {},
    rotate: () => {},
    set font(_: string) {},
    set fillStyle(_: string) {},
    set strokeStyle(_: string) {},
    set lineWidth(_: number) {},
    set textAlign(_: CanvasTextAlign) {},
    set textBaseline(_: CanvasTextBaseline) {},
  };
  return { p, texts, shapes, points };
}

// La pantalla de arriba, al doble de su tamaño y separada del borde del hueco.
const top: PlacedScreen = { area: { x: 0, y: 0, width: 256, height: 192, touch: false }, left: 10, top: 20, width: 512, height: 384 };
const empty: OverlayPlan = { bubbles: [], labels: [], arrows: [] };

describe('drawOverlay', () => {
  test('sin nada que dibujar, solo borra', () => {
    const { p, texts, shapes } = pen();
    drawOverlay(p, empty, [top], 1);
    expect(texts).toEqual([]);
    expect(shapes).toEqual(['borrar']);
  });

  test('un emote: su símbolo, encima del punto y a la escala de la pantalla', () => {
    const { p, texts } = pen();
    drawOverlay(p, { ...empty, bubbles: [{ screen: 0, x: 128, y: 80, emote: 'heart' }] }, [top], 1);
    expect(texts).toHaveLength(1);
    expect(texts[0].text).toBe(GLYPHS.heart);
    expect(texts[0].x).toBe(10 + 128 * 2);
    expect(texts[0].y).toBeLessThan(20 + 80 * 2);
  });

  test('las etiquetas, arriba de la pantalla del mapa, una debajo de otra', () => {
    const { p, texts } = pen();
    drawOverlay(
      p,
      {
        ...empty,
        labels: [
          { text: 'Ana · 3 casillas', color: '#f00' },
          { text: 'Leo · en otro mapa', color: '#00f' },
        ],
      },
      [top],
      1,
    );
    expect(texts.map((t) => t.text)).toEqual(['Ana · 3 casillas', 'Leo · en otro mapa']);
    expect(texts[0].y).toBeGreaterThan(20);
    expect(texts[1].y).toBeGreaterThan(texts[0].y);
  });

  test('a la escala de la ventana (pantallas de alta densidad)', () => {
    const { p, texts } = pen();
    drawOverlay(p, { ...empty, bubbles: [{ screen: 0, x: 128, y: 80, emote: 'heart' }] }, [top], 2);
    expect(texts[0].x).toBe((10 + 128 * 2) * 2);
  });

  test('una pantalla que no está (otra disposición), no se dibuja nada en ella', () => {
    const { p, texts } = pen();
    drawOverlay(p, { ...empty, bubbles: [{ screen: 3, x: 1, y: 1, emote: 'heart' }] }, [top], 1);
    expect(texts).toEqual([]);
  });

  test('una flecha se dibuja', () => {
    const { p, shapes } = pen();
    drawOverlay(p, { ...empty, arrows: [{ screen: 0, x: 246, y: 96, edge: true, angle: 0, color: '#f00' }] }, [top], 1);
    expect(shapes).toContain('relleno');
  });

  test('la flecha es pequeña: 10 píxeles de la consola de punta a punta, a la escala de la pantalla', () => {
    const { p, points } = pen();
    drawOverlay(p, { ...empty, arrows: [{ screen: 0, x: 64, y: 40, edge: false, angle: Math.PI / 2, color: '#f00' }] }, [top], 1);
    const xs = points.map(([x]) => x);
    expect(Math.max(...xs) - Math.min(...xs)).toBeCloseTo(10 * 2, 5); // la pantalla va al doble
  });

  test('con la pantalla ensanchada (ADR 0064) cae en su sitio, y no se agranda', () => {
    const { p, points } = pen();
    const wide = { ...top, width: 683 };
    drawOverlay(p, { ...empty, arrows: [{ screen: 0, x: 128, y: 96, edge: true, angle: Math.PI / 2, color: '#f00' }] }, [wide], 1);
    const xs = points.map(([x]) => x);
    expect(Math.max(...xs) - Math.min(...xs)).toBeCloseTo(10 * 2, 5);
  });

  test('todos los emotes tienen símbolo', () => {
    expect(Object.keys(GLYPHS).sort()).toEqual(['check', 'cross', 'dots', 'exclamation', 'heart', 'question', 'smile', 'zzz']);
  });
});
