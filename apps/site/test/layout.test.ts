// Dónde está cada ventana en cada momento: lo que sale del desplazamiento de la página y de las medidas de la mesa.
import { describe, expect, test } from 'vitest';
import { curtain, flightRect, placeWindows, readScroll, type ScrollInput } from '../src/live/layout';

const frame = { caption: 40, pad: 8 };

describe('las ventanas en la mesa', () => {
  const board = { w: 800, h: 684 };

  test('en los dos primeros capítulos, Leo arriba a la izquierda y Ana abajo a la derecha, sin salirse', () => {
    for (const chapter of ['map', 'challenge'] as const) {
      const { leo, ana } = placeWindows(chapter, board, frame, false);
      expect(leo).toMatchObject({ x: 0, y: 0, w: 480 });
      expect(ana.x + ana.w).toBeCloseTo(board.w);
      expect(ana.y + ana.h).toBeCloseTo(board.h);
    }
  });

  test('lo que se ve dentro del marco guarda la proporción de la consola: una pantalla, 4:3; las dos del combate, 2:3', () => {
    const inside = (r: { w: number; h: number }) => (r.w - 2 * frame.pad) / (r.h - frame.caption - frame.pad);
    expect(inside(placeWindows('map', board, frame, false).leo)).toBeCloseTo(4 / 3);
    expect(inside(placeWindows('battle', board, frame, false).leo)).toBeCloseTo(2 / 3);
    expect(inside(placeWindows('battle', board, frame, true).ana)).toBeCloseTo(2 / 3);
  });

  test('en el de la medalla se cambian el sitio: Ana, que la gana, va primero', () => {
    const { leo, ana } = placeWindows('medal', board, frame, false);
    expect(ana).toMatchObject({ x: 0, y: 0 });
    expect(leo.x + leo.w).toBeCloseTo(board.w);
  });

  test('en el móvil caben las dos aunque la mesa sea baja: la de delante deja ver a la otra', () => {
    const low = { w: 358, h: 330 };
    for (const chapter of ['map', 'challenge', 'medal'] as const) {
      const placed = placeWindows(chapter, low, { caption: 30, pad: 5 }, true);
      for (const r of [placed.leo, placed.ana]) {
        expect(r.y).toBeGreaterThanOrEqual(-0.01);
        expect(r.h).toBeLessThan(low.h);
      }
      expect(Math.abs(placed.leo.y - placed.ana.y)).toBeGreaterThan(40);
    }
  });
});

describe('el viaje de la portada al primer capítulo', () => {
  const from = { x: 100, y: 500, w: 400, h: 300 };
  const to = { x: 700, y: 200, w: 500, h: 380 };

  test('sale de su hueco y llega a su sitio', () => {
    expect(flightRect(from, to, 0)).toEqual(from);
    expect(flightRect(from, to, 1)).toEqual(to);
  });

  test('sube al ritmo de la página, y de lado y de tamaño arranca y llega con suavidad', () => {
    const early = flightRect(from, to, 0.25);
    expect(early.y).toBe(425); // un cuarto justo
    expect(early.x).toBeLessThan(100 + 600 * 0.25);
    expect(flightRect(from, to, 0.5).x).toBe(400);
  });

  test('la franja dorada hace de telón: a qué altura de la pantalla de la consola pasa', () => {
    const r = { x: 0, y: 100, w: 272, h: 0 }; // 256 de pantalla: un píxel de la página es uno de la consola
    expect(curtain(140, r, frame)).toBe(0);
    expect(curtain(332, r, frame)).toBe(192);
    expect(curtain(332, r, frame, 20)).toBe(172); // en el móvil la imagen va recortada por arriba
  });
});

describe('por dónde va quien lee', () => {
  /** La página de un portátil, desplazada `y` píxeles. */
  const at = (y: number): ScrollInput => ({
    viewport: 800,
    bar: 60,
    pair: { top: 330 - y, height: 460, start: 330 },
    story: { top: 1000 - y, height: 800 * 4.4 },
    closing: 6500 - y,
  });
  const read = (y: number) => readScroll(at(y));

  test('arriba del todo, las ventanas están en la portada', () => {
    expect(read(0)).toMatchObject({ place: 'hero', flight: 0, chapter: 'map' });
    expect(read(160).place).toBe('hero'); // suben con la página hasta quedar centradas
  });

  test('después viajan, y llegan cuando los capítulos se quedan fijos', () => {
    expect(read(400).place).toBe('flight');
    expect(read(990).flight).toBeLessThan(1);
    expect(read(1000)).toMatchObject({ place: 'board', flight: 1, progress: 0, chapter: 'map' });
  });

  test('a falta de un par de píxeles ya han llegado: «Qué hace» o el tabulador dejan ahí la página, y el capítulo no empezaría', () => {
    for (const y of [998, 999.7, 999.9]) expect(read(y), String(y)).toMatchObject({ place: 'board', flight: 1 });
  });

  test('el viaje avanza sin saltos', () => {
    const steps = Array.from({ length: 30 }, (_, i) => read(170 + i * 28).flight);
    for (let i = 1; i < steps.length; i++) expect(steps[i] - steps[i - 1]).toBeCloseTo(steps[1] - steps[0], 1);
  });

  test('cada cuarto del recorrido es un capítulo', () => {
    const travel = 800 * 3.4;
    const chapter = (part: number) => read(1000 + travel * part).chapter;
    expect([0.1, 0.3, 0.6, 0.9].map(chapter)).toEqual(['map', 'challenge', 'battle', 'medal']);
    expect(chapter(1.4)).toBe('medal'); // más abajo, el último
  });

  test('en el cierre vuelven a salir, un poco antes de que se vea', () => {
    expect(read(5000)).toMatchObject({ place: 'board', past: true });
    expect(read(5400)).toMatchObject({ place: 'closing', past: true });
  });

  test('si la ventana es muy baja, no viajan antes de llegar a la barra', () => {
    const low = readScroll({ ...at(0), viewport: 420, pair: { top: 330, height: 460, start: 330 } });
    expect(low.place).toBe('hero');
  });
});
