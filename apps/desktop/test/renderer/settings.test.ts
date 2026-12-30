// @vitest-environment jsdom
import { beforeEach, expect, test } from 'vitest';
import { DEFAULTS, loadSettings, saveSettings } from '../../src/renderer/settings';

beforeEach(() => window.localStorage.clear());
const raw = (v: unknown) => window.localStorage.setItem('sslink.player', typeof v === 'string' ? v : JSON.stringify(v));

/** Tema y disposición. */
const looks = { theme: 'paper' as const, touchPad: 'on' as const, hiddenPanels: ['room'] };

test('de fábrica: a 1×, con todo el volumen, el sonido a 1×, las pantallas como siempre, y todo a la vista con el tema Noche', () => {
  expect(loadSettings(window.localStorage)).toEqual({
    speed: 1,
    volume: 100,
    muted: false,
    normalSound: true,
    size: 100,
    direction: 'stacked',
    split: 50,
    swapped: false,
    stateSlot: 1,
    timeOfDay: null,
    wide: null,
    resolution: 1,
    filter: null,
    column: true,
    theme: 'night',
    touchPad: 'auto',
    hiddenPanels: [],
  });
});

test('lo que se guarda se recupera', () => {
  const mine = {
    speed: 2.5,
    volume: 40,
    muted: true,
    normalSound: false,
    size: 80,
    direction: 'side' as const,
    split: 65,
    swapped: true,
    stateSlot: 3,
    timeOfDay: 'night' as const,
    wide: '16:9' as const,
    resolution: 2,
    filter: 'xbrz' as const,
    column: false,
    ...looks,
  };
  saveSettings(window.localStorage, mine);
  expect(loadSettings(window.localStorage)).toEqual(mine);
});

test.each([['esto no es JSON'], ['null'], ['[]'], ['7']])('si no hay quien lo entienda (%s), todo de fábrica', (v) => {
  raw(v);
  expect(loadSettings(window.localStorage)).toEqual(DEFAULTS);
});

test.each<[string, unknown]>([
  ['speed', 7],
  ['speed', '2'],
  ['volume', 101],
  ['volume', -1],
  ['volume', null],
  ['muted', 'sí'],
  ['normalSound', 0],
  ['size', 10],
  ['wide', '21:9'],
  ['wide', 'toString'],
  ['wide', 1.6],
  ['filter', 'hq2x'],
  ['filter', 'toString'],
  ['filter', 2],
  ['resolution', 8],
  ['resolution', '2'],
  ['direction', 'diagonal'],
  ['split', 90],
  ['swapped', 1],
  ['stateSlot', 0],
  ['stateSlot', 5],
  ['stateSlot', 2.5],
  ['stateSlot', '2'],
  ['timeOfDay', 'noon'],
  ['timeOfDay', 'toString'],
  ['timeOfDay', 22],
  ['column', 'no'],
  ['column', 0],
  ['theme', 'fucsia'],
  ['theme', 'toString'],
  ['touchPad', 'sometimes'],
  ['touchPad', true],
  ['hiddenPanels', ['chat', 3]],
  ['hiddenPanels', { room: true }],
])('un valor que no vale (%s: %s) vuelve al de fábrica sin afectar a los demás', (key, value) => {
  const others = {
    speed: 3,
    volume: 40,
    muted: true,
    normalSound: false,
    size: 80,
    direction: 'side',
    split: 65,
    swapped: true,
    stateSlot: 2,
    timeOfDay: 'day',
    wide: '16:10',
    resolution: 1,
    filter: 'lcd',
    column: false,
    ...looks,
  };
  raw({ ...others, [key]: value });
  expect(loadSettings(window.localStorage)).toEqual({ ...others, [key]: DEFAULTS[key as keyof typeof DEFAULTS] });
});

test('si no se puede guardar ni leer, la app sigue', () => {
  const broken = {
    getItem: () => {
      throw new Error('bloqueado');
    },
    setItem: () => {
      throw new Error('lleno');
    },
  };
  expect(loadSettings(broken)).toEqual(DEFAULTS);
  expect(() => saveSettings(broken, DEFAULTS)).not.toThrow();
});
