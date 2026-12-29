import { beforeEach, expect, test } from 'vitest';
import { assign, DEFAULT_CONTROLS, JOYPAD } from '../../src/renderer/controls';
import { GamepadReader, type PadLike } from '../../src/renderer/gamepad';

/** Un mando de mentira con 17 botones y 4 ejes, todo suelto. Mutable, para poder cambiarlo en los tests. */
type FakePad = Omit<PadLike, 'buttons' | 'axes'> & {
  buttons: { pressed: boolean; value: number }[];
  axes: number[];
  press(i: number, on?: boolean): void;
};
function pad(id = 'Xbox Controller (STANDARD GAMEPAD)') {
  const buttons = Array.from({ length: 17 }, () => ({ pressed: false, value: 0 }));
  const axes = [0, 0, 0, 0];
  const p: FakePad = {
    id,
    mapping: 'standard',
    buttons,
    axes,
    press(i, on = true) {
      buttons[i] = { pressed: on, value: on ? 1 : 0 };
    },
  };
  return p;
}

let pads: (PadLike | null)[];
let reader: GamepadReader;
beforeEach(() => {
  pads = [];
  reader = new GamepadReader(() => pads, DEFAULT_CONTROLS);
});
const bit = (b: number) => 1 << b;

test('sin mandos no hay nada pulsado ni nombre', () => {
  expect(reader.poll()).toEqual({ buttons: 0, stick: { x: 0, y: 0 }, shortcuts: [], pressed: [], name: null });
});

test('los huecos vacíos de getGamepads no cuentan', () => {
  const p = pad();
  pads = [null, p];
  p.press(1);
  expect(reader.poll()).toMatchObject({ buttons: bit(JOYPAD.A), name: p.id });
});

test('botón derecho (1) es A, el de abajo (0) es B y la cruceta es la cruceta', () => {
  const p = pad();
  pads = [p];
  p.press(1);
  p.press(0);
  p.press(12);
  expect(reader.poll().buttons).toBe(bit(JOYPAD.A) | bit(JOYPAD.B) | bit(JOYPAD.UP));
});

test('un gatillo cuenta si se aprieta más de la mitad, aunque no diga pressed', () => {
  const p = pad();
  pads = [p];
  const custom = assign(DEFAULT_CONTROLS, 'gamepad', 'l', 6).controls;
  reader.setControls(custom);
  p.buttons[6] = { pressed: false, value: 0.4 };
  expect(reader.poll().buttons).toBe(0);
  p.buttons[6] = { pressed: false, value: 0.6 };
  expect(reader.poll().buttons).toBe(bit(JOYPAD.L));
});

test('el stick izquierdo se da tal cual, sin pulsar ningún botón: qué hace depende de la consola', () => {
  const p = pad();
  pads = [p];
  p.axes[0] = 0.4;
  p.axes[1] = -0.9;
  expect(reader.poll()).toMatchObject({ buttons: 0, stick: { x: 0.4, y: -0.9 } });
});

test('con dos mandos, manda el stick más empujado', () => {
  const [one, two] = [pad('uno'), pad('dos')];
  pads = [one, two];
  one.axes[0] = 0.02; // suelto, pero nunca del todo quieto
  two.axes[1] = 0.8;
  expect(reader.poll().stick).toEqual({ x: 0, y: 0.8 });
});

test('dos mandos a la vez se suman; el nombre es el del primero', () => {
  const one = pad('uno');
  const two = pad('dos');
  pads = [one, two];
  one.press(1);
  two.press(0);
  expect(reader.poll()).toMatchObject({ buttons: bit(JOYPAD.A) | bit(JOYPAD.B), name: 'uno' });
});

test('un atajo cuenta al pulsarlo, no mientras se mantiene; y vuelve a contar tras soltarlo', () => {
  const p = pad();
  pads = [p];
  p.press(7);
  expect(reader.poll().shortcuts).toEqual(['faster']);
  expect(reader.poll().shortcuts).toEqual([]);
  p.press(7, false);
  reader.poll();
  p.press(7);
  expect(reader.poll().shortcuts).toEqual(['faster']);
});

test('pressed: los botones que se acaban de pulsar, sean de lo que sean (para capturar)', () => {
  const p = pad();
  pads = [p];
  p.press(16);
  p.press(2);
  expect(reader.poll().pressed.sort()).toEqual([16, 2].sort());
  expect(reader.poll().pressed).toEqual([]);
});

test('al desconectarse con un botón pulsado, se suelta', () => {
  const p = pad();
  pads = [p];
  p.press(1);
  reader.poll();
  pads = [];
  expect(reader.poll().buttons).toBe(0);
});

test('setControls cambia las asignaciones en caliente', () => {
  const p = pad();
  pads = [p];
  p.press(0);
  reader.setControls(assign(DEFAULT_CONTROLS, 'gamepad', 'a', 0).controls);
  expect(reader.poll().buttons).toBe(bit(JOYPAD.A)); // B se ha quedado sin botón
});

test.each([
  [0, -1, 'emote1'],
  [0.7, -0.7, 'emote2'],
  [1, 0, 'emote3'],
  [0.7, 0.7, 'emote4'],
  [0, 1, 'emote5'],
  [-0.7, 0.7, 'emote6'],
  [-1, 0, 'emote7'],
  [-0.7, -0.7, 'emote8'],
])('el stick derecho hacia (%d, %d) es %s: arriba el 1, y en el sentido de las agujas del reloj (ADR 0048)', (x, y, emote) => {
  const p = pad();
  pads = [p];
  p.axes[2] = x;
  p.axes[3] = y;
  expect(reader.poll().shortcuts).toEqual([emote]);
});

test('el stick derecho: mantenerlo no repite; al soltarlo y volver a empujarlo, sí', () => {
  const p = pad();
  pads = [p];
  p.axes[3] = -1;
  expect(reader.poll().shortcuts).toEqual(['emote1']);
  expect(reader.poll().shortcuts).toEqual([]);
  p.axes[3] = -0.3; // casi suelto
  expect(reader.poll().shortcuts).toEqual([]);
  p.axes[3] = -1;
  expect(reader.poll().shortcuts).toEqual(['emote1']);
});

test('el stick derecho: girarlo sin soltarlo a otra dirección es otro emote', () => {
  const p = pad();
  pads = [p];
  p.axes[3] = -1;
  reader.poll();
  p.axes[3] = 0;
  p.axes[2] = 1;
  expect(reader.poll().shortcuts).toEqual(['emote3']);
});

test('el stick derecho no mueve al personaje', () => {
  const p = pad();
  pads = [p];
  p.axes[2] = 1;
  expect(reader.poll()).toMatchObject({ buttons: 0, stick: { x: 0, y: 0 } });
});

test('el stick derecho, solo en mandos con la distribución estándar: en otros, esos ejes pueden ser gatillos', () => {
  const p = { ...pad(), mapping: '' };
  pads = [p];
  p.axes[2] = -1; // un gatillo suelto
  p.axes[3] = -1;
  expect(reader.poll().shortcuts).toEqual([]);
});

test('el stick derecho, justo entre dos direcciones, no manda nada: hay un margen', () => {
  const p = pad();
  pads = [p];
  const at = (degrees: number) => {
    const r = (degrees * Math.PI) / 180;
    [p.axes[2], p.axes[3]] = [Math.sin(r), -Math.cos(r)];
    return reader.poll().shortcuts;
  };
  expect(at(22.5)).toEqual([]); // entre arriba y arriba a la derecha
  expect(at(5)).toEqual(['emote1']);
  expect(at(26)).toEqual([]); // ya en el borde del otro: sigue el de antes
  expect(at(40)).toEqual(['emote2']);
});
