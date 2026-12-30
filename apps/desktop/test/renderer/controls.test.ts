import { describe, expect, test, vi } from 'vitest';
import { assign, DEFAULT_CONTROLS, buttonBits, emoteOf, EMOTE_SHORTCUTS, JOYPAD, loadControls, saveControls, type Controls } from '../../src/renderer/controls';

const KEY = 'sslink.controls';
const store = (saved: unknown) => ({ getItem: (k: string) => (k === KEY ? (typeof saved === 'string' ? saved : JSON.stringify(saved)) : null) });

describe('valores de fábrica', () => {
  test('teclado: los de siempre, y los atajos , . E', () => {
    expect(DEFAULT_CONTROLS.keyboard).toMatchObject({
      a: 'KeyX',
      b: 'KeyZ',
      select: 'ShiftRight',
      up: 'ArrowUp',
      slower: 'Comma',
      faster: 'Period',
      swap: 'KeyE',
    });
  });

  test('mando por posición: A de la DS es el botón de la derecha (1), B el de abajo (0)', () => {
    expect(DEFAULT_CONTROLS.gamepad).toMatchObject({
      a: 1,
      b: 0,
      x: 3,
      y: 2,
      l: 4,
      r: 5,
      start: 9,
      select: 8,
      up: 12,
      down: 13,
      left: 14,
      right: 15,
      slower: 6,
      faster: 7,
      swap: 11,
    });
  });

  test('los emotes, con las teclas 1 a 8 y sin botón del mando: en el mando van con el stick derecho (ADR 0048)', () => {
    expect(EMOTE_SHORTCUTS).toEqual(['emote1', 'emote2', 'emote3', 'emote4', 'emote5', 'emote6', 'emote7', 'emote8']);
    EMOTE_SHORTCUTS.forEach((e, i) => {
      expect(DEFAULT_CONTROLS.keyboard[e]).toBe(`Digit${i + 1}`);
      expect(DEFAULT_CONTROLS.gamepad[e]).toBeNull();
    });
  });

  test('a quien ya había usado una de esas teclas para otra cosa se le respeta, y ese emote se queda sin tecla', () => {
    const saved = { keyboard: { ...DEFAULT_CONTROLS.keyboard, emote1: undefined, a: 'Digit1' } };
    const controls = loadControls(store(saved));
    expect(controls.keyboard.a).toBe('Digit1');
    expect(controls.keyboard.emote1).toBeNull();
    expect(controls.keyboard.emote2).toBe('Digit2');
  });
});

describe('el joystick de la consola', () => {
  test('de fábrica, I J K L; en el mando es el stick izquierdo, sin botones', () => {
    expect(DEFAULT_CONTROLS.keyboard).toMatchObject({ stickUp: 'KeyI', stickLeft: 'KeyJ', stickDown: 'KeyK', stickRight: 'KeyL' });
    expect(DEFAULT_CONTROLS.gamepad).toMatchObject({ stickUp: null, stickLeft: null, stickDown: null, stickRight: null });
  });

  test('a quien ya usaba una de esas teclas, para un botón o para un atajo, se le respeta', () => {
    const before = { ...DEFAULT_CONTROLS.keyboard, stickUp: undefined, stickDown: undefined, stickLeft: undefined, stickRight: undefined }; // lo guardado antes de que existiera
    const { keyboard } = loadControls(store({ keyboard: { ...before, a: 'KeyI', swap: 'KeyK' } }));
    expect(keyboard).toMatchObject({ a: 'KeyI', swap: 'KeyK', stickUp: null, stickDown: null, stickLeft: 'KeyJ', stickRight: 'KeyL' });
  });
});

test('emoteOf: el número de emote de un atajo', () => {
  expect(emoteOf('emote3')).toBe(3);
  expect(emoteOf('faster')).toBeNull();
});

describe('assign', () => {
  test('cambia la tecla de una acción', () => {
    const { controls, lost } = assign(DEFAULT_CONTROLS, 'keyboard', 'a', 'KeyP');
    expect(controls.keyboard.a).toBe('KeyP');
    expect(lost).toBeNull();
    expect(DEFAULT_CONTROLS.keyboard.a).toBe('KeyX'); // no cambia el original
  });

  test('si la tecla era de otra acción, esa se queda sin nada y se dice cuál', () => {
    const { controls, lost } = assign(DEFAULT_CONTROLS, 'keyboard', 'b', 'Enter');
    expect(controls.keyboard.b).toBe('Enter');
    expect(controls.keyboard.start).toBeNull();
    expect(lost).toBe('start');
  });

  test('lo mismo con los botones del mando', () => {
    const { controls, lost } = assign(DEFAULT_CONTROLS, 'gamepad', 'faster', 5);
    expect(controls.gamepad).toMatchObject({ faster: 5, r: null });
    expect(lost).toBe('r');
  });

  test('volver a asignar la misma tecla no quita nada', () => {
    expect(assign(DEFAULT_CONTROLS, 'keyboard', 'a', 'KeyX')).toEqual({ controls: DEFAULT_CONTROLS, lost: null });
  });

  test('null deja la acción sin asignar', () => {
    expect(assign(DEFAULT_CONTROLS, 'gamepad', 'swap', null).controls.gamepad.swap).toBeNull();
  });

  test('Esc, F1–F4 y la Mayús izquierda no se pueden asignar: no cambia nada', () => {
    for (const code of ['Escape', 'F1', 'F4', 'ShiftLeft'])
      expect(assign(DEFAULT_CONTROLS, 'keyboard', 'a', code)).toEqual({ controls: DEFAULT_CONTROLS, lost: null });
  });
});

describe('loadControls', () => {
  test('sin nada guardado, o ilegible: los de fábrica', () => {
    expect(loadControls(store(null))).toEqual(DEFAULT_CONTROLS);
    expect(loadControls(store('{no es json'))).toEqual(DEFAULT_CONTROLS);
  });

  test('cada entrada que no se entienda vuelve a la de fábrica, sin afectar a las demás', () => {
    const c = loadControls(store({ keyboard: { a: 'KeyP', b: 7, x: '', y: 'Escape', l: 'ShiftLeft' }, gamepad: { a: 2.5, b: -1, l: 40, r: 6 } }));
    expect(c.keyboard).toMatchObject({ a: 'KeyP', b: 'KeyZ', x: 'KeyS', y: 'KeyA', l: 'KeyQ' });
    expect(c.gamepad).toMatchObject({ a: 1, b: 0, l: 4, r: 6 });
  });

  test('una acción que se dejó sin asignar sigue sin asignar', () => {
    expect(loadControls(store({ keyboard: { swap: null } })).keyboard.swap).toBeNull();
  });

  test('si dos acciones comparten tecla, se la queda la primera y la otra se queda sin nada', () => {
    const c = loadControls(store({ keyboard: { a: 'KeyP', b: 'KeyP' }, gamepad: { up: 0 } }));
    expect(c.keyboard).toMatchObject({ a: 'KeyP', b: null });
    expect(c.gamepad).toMatchObject({ b: 0, up: null }); // b (fábrica: 0) va antes que up en la tabla
  });

  test('lo guardado se lee igual', () => {
    const saved: Record<string, string> = {};
    const mine: Controls = assign(DEFAULT_CONTROLS, 'keyboard', 'a', 'KeyP').controls;
    saveControls({ setItem: (k, v) => void (saved[k] = v) }, mine);
    expect(loadControls({ getItem: (k) => saved[k] ?? null })).toEqual(mine);
  });

  test('si no se puede guardar, lo dice en la consola y sigue', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    saveControls(
      {
        setItem: () => {
          throw new Error('lleno');
        },
      },
      DEFAULT_CONTROLS,
    );
    expect(error).toHaveBeenCalled();
    error.mockRestore();
  });
});

test('buttonBits: código → bit libretro, solo de los botones de la consola y sin los que no tienen nada', () => {
  const bits = buttonBits(assign(DEFAULT_CONTROLS, 'keyboard', 'y', null).controls.keyboard);
  expect(bits.get('KeyX')).toBe(JOYPAD.A);
  expect(bits.get('ArrowUp')).toBe(JOYPAD.UP);
  expect(bits.has('Period')).toBe(false); // atajo, no botón
  expect(bits.has('KeyA')).toBe(false); // Y sin asignar
  expect(buttonBits(DEFAULT_CONTROLS.gamepad).get(1)).toBe(JOYPAD.A);
});
