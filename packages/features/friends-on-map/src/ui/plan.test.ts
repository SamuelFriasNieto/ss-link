import { describe, expect, test } from 'vitest';
import type { FriendsOnMapMsg, MapFriend } from '../messages';
import { COLORS, labelOf, planOverlay } from './plan';

const ana: MapFriend = { id: 'p1', name: 'Ana', where: { kind: 'near', tiles: 11, dx: -4, dy: -7 } };
const leo: MapFriend = { id: 'p2', name: 'Leo', where: { kind: 'map' } };
const msg = (change: Partial<FriendsOnMapMsg> = {}): FriendsOnMapMsg => ({
  friends: [ana, leo],
  spots: { self: { screen: 0, x: 128, y: 80 }, friends: { p1: { screen: 0, x: 64, y: 40 } } },
  emotes: { self: null, friends: {} },
  reason: null,
  ...change,
});
const TOP = { width: 256, height: 192 };

describe('labelOf: la etiqueta de un amigo seguido', () => {
  test.each([
    [{ kind: 'near', tiles: 11, dx: 0, dy: 11 }, 'Ana · 11 casillas'],
    [{ kind: 'near', tiles: 1, dx: 1, dy: 0 }, 'Ana · 1 casilla'],
    [{ kind: 'near', tiles: 0, dx: 0, dy: 0 }, 'Ana · aquí'],
    [{ kind: 'map' }, 'Ana · en otro mapa'],
    [{ kind: 'game', game: 'Pokémon HeartGold' }, 'Ana · juega a Pokémon HeartGold'],
    [{ kind: 'unknown' }, 'Ana'],
  ] as const)('%j', (where, text) => {
    expect(labelOf({ ...ana, where }, 'es')).toBe(text);
  });
});

test('la etiqueta, en inglés', () => {
  const near = (tiles: number) => labelOf({ ...ana, where: { kind: 'near', tiles, dx: 0, dy: tiles } }, 'en');
  expect([near(11), near(1), near(0)]).toEqual(['Ana · 11 tiles', 'Ana · 1 tile', 'Ana · here']);
  expect(labelOf({ ...ana, where: { kind: 'map' } }, 'en')).toBe('Ana · on another map');
  expect(planOverlay('en', msg({ friends: [{ ...ana, where: { kind: 'game', game: 'Pokémon HeartGold' } }] }), ['p1'], TOP).labels[0].text).toBe(
    'Ana · playing Pokémon HeartGold',
  );
});

test('un nombre muy largo se recorta: la etiqueta no se sale de la pantalla', () => {
  expect(labelOf({ ...ana, name: 'Bartolomeo de la Cruz Montenegro', where: { kind: 'map' } }, 'es')).toBe('Bartolomeo de l… · en otro mapa');
  expect(labelOf({ ...ana, name: 'Juan', where: { kind: 'map' } }, 'es')).toBe('Juan · en otro mapa');
});

describe('planOverlay: qué se dibuja encima del juego', () => {
  test('sin nadie seguido ni emotes, nada', () => {
    expect(planOverlay('es', msg(), [], TOP)).toEqual({ bubbles: [], labels: [], arrows: [] });
  });

  test('un emote sobre quien lo manda, si se le ve; el tuyo sobre ti', () => {
    const plan = planOverlay('es', msg({ emotes: { self: 'heart', friends: { p1: 'zzz', p2: 'question' } } }), [], TOP);
    expect(plan.bubbles).toEqual([
      { screen: 0, x: 128, y: 80, emote: 'heart' },
      { screen: 0, x: 64, y: 40, emote: 'zzz' },
    ]);
  });

  test('un emote de alguien fuera de la pantalla no se dibuja', () => {
    const plan = planOverlay(
      'es',
      msg({ spots: { self: null, friends: { p1: { screen: 0, x: 400, y: 40 } } }, emotes: { self: 'heart', friends: { p1: 'zzz' } } }),
      [],
      TOP,
    );
    expect(plan.bubbles).toEqual([]);
  });

  test('cada amigo seguido, una etiqueta con su color, en el orden en que se siguió', () => {
    const plan = planOverlay('es', msg(), ['p2', 'p1'], TOP);
    expect(plan.labels).toEqual([
      { text: 'Leo · en otro mapa', color: COLORS[0] },
      { text: 'Ana · 11 casillas', color: COLORS[1] },
    ]);
  });

  test('sin saber dónde sale, la flecha va en la pantalla en la que sales tú', () => {
    const plan = planOverlay('es', msg({ spots: { self: { screen: 1, x: 128, y: 80 }, friends: {} } }), ['p1'], TOP);
    expect(plan.arrows).toMatchObject([{ screen: 1, edge: true }]);
  });

  test('a la vista, la flecha va sobre su cabeza (encima de un emote, si lo tiene)', () => {
    const plan = planOverlay('es', msg(), ['p1'], TOP);
    expect(plan.arrows).toEqual([{ screen: 0, x: 64, y: 40, edge: false, angle: Math.PI / 2, color: COLORS[0] }]);
  });

  test('fuera de la pantalla, en el borde, apuntando hacia donde está', () => {
    const plan = planOverlay('es', msg({ spots: { self: { screen: 0, x: 128, y: 80 }, friends: { p1: { screen: 0, x: 128 + 400, y: 96 } } } }), ['p1'], TOP);
    const [arrow] = plan.arrows;
    expect(arrow).toMatchObject({ screen: 0, edge: true, color: COLORS[0] });
    expect(arrow.x).toBeGreaterThan(256 - 20);
    expect(arrow.x).toBeLessThanOrEqual(256);
    expect(arrow.y).toBeCloseTo(96, 0);
    expect(arrow.angle).toBeCloseTo(0, 5);
  });

  test('en tu mapa pero no como personaje (lejos, en otra zona): por la diferencia de casillas', () => {
    const plan = planOverlay('es', msg({ spots: { self: { screen: 0, x: 128, y: 80 }, friends: {} } }), ['p1'], TOP);
    const [arrow] = plan.arrows;
    expect(arrow.edge).toBe(true);
    expect(arrow.angle).toBeCloseTo(Math.atan2(-7, -4), 5);
    expect(arrow.y).toBeLessThan(20); // hacia arriba a la izquierda: sale por arriba
  });

  test('en otro mapa u otro juego, sin flecha', () => {
    expect(planOverlay('es', msg(), ['p2'], TOP).arrows).toEqual([]);
  });

  test('sin saber dónde sale cada uno, ni emotes ni flechas, pero sí etiquetas', () => {
    const plan = planOverlay('es', msg({ spots: null, emotes: { self: 'heart', friends: {} } }), ['p1'], TOP);
    expect(plan).toEqual({ bubbles: [], labels: [{ text: 'Ana · 11 casillas', color: COLORS[0] }], arrows: [] });
  });

  test('quien se sigue y se ha ido de la sala, no sale', () => {
    expect(planOverlay('es', msg({ friends: [leo] }), ['p1'], TOP).labels).toEqual([]);
  });

  test('siete colores; si se siguen más, se repiten', () => {
    const many = Array.from({ length: 9 }, (_, i): MapFriend => ({ id: `p${i}`, name: `J${i}`, where: { kind: 'map' } }));
    const plan = planOverlay(
      'es',
      msg({ friends: many }),
      many.map((f) => f.id),
      TOP,
    );
    expect(COLORS).toHaveLength(7);
    expect(plan.labels[7].color).toBe(COLORS[0]);
  });
});
