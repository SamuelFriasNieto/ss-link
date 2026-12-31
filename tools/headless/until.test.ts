import { describe, expect, test } from 'vitest';
import { parseCondition, type Reading, runUntil } from './until';

const reading = (r: Partial<Reading> = {}): Reading => ({ free: false, battle: false, place: null, ...r });
const at = (mapId: number, x = 0, y = 0) => ({ mapId, x, y });

/** Un juego de mentira: `states[fotograma]` dice desde cuándo se lee cada cosa. Apunta lo que se pulsa. */
function game(states: Record<number, Reading>) {
  let frame = 0;
  let holding = '';
  const pressed: { frame: number; buttons: string[] }[] = [];
  const io = {
    read: () =>
      states[
        Math.max(
          ...Object.keys(states)
            .map(Number)
            .filter((f) => f <= frame),
        )
      ],
    run(frames: number, buttons: string[]) {
      if (buttons.length && buttons.join() !== holding) pressed.push({ frame, buttons });
      holding = buttons.join();
      frame += frames;
    },
  };
  return { io, pressed, frame: () => frame };
}
const until = (condition: string, max = 1000, keys: string[][] = []) => ({ condition: parseCondition(condition), keys, frames: 6, after: 20, max });

describe('parseCondition', () => {
  test('entiende cada condición', () => {
    expect(parseCondition('map')).toEqual({ kind: 'map' });
    expect(parseCondition('battle')).toEqual({ kind: 'battle' });
    expect(parseCondition('battle-end')).toEqual({ kind: 'battle-end' });
    expect(parseCondition('other-map')).toEqual({ kind: 'other-map' });
    expect(parseCondition('map:33')).toEqual({ kind: 'map', mapId: 33 });
    expect(parseCondition('mem:[0x03005D8C]+4:2=00 09')).toEqual({ kind: 'mem', where: { address: 0x03005d8c, plus: 4, length: 2 }, bytes: '00 09' });
    expect(parseCondition('mem:0x03005D8C:2=0A09')).toEqual({ kind: 'mem', where: { address: 0x03005d8c, length: 2 }, bytes: '0a 09' });
    expect(parseCondition('at:33,120,45')).toEqual({ kind: 'at', mapId: 33, x: 120, y: 45 });
  });

  test('de la memoria, tantos bytes como se leen', () => {
    for (const bad of ['mem:0x03005D8C:2=09', 'mem:0x03005D8C:2', 'mem:0x03005D8C:1=zz', 'mem:0x03005D8C:1=07=08', 'mem:=09'])
      expect(() => parseCondition(bad), bad).toThrow(/mem/);
  });

  test('rechaza lo que no conoce, diciendo lo que vale', () => {
    for (const bad of ['mapa', 'map:', 'map:x', 'at:1,2', 'at:1,2,3,4', '', 'battle:3']) expect(() => parseCondition(bad), bad).toThrow(/battle-end/);
  });
});

describe('runUntil', () => {
  test('position espera una posición aunque el motor no sepa si se puede andar', async () => {
    const free = { reason: 'sin control del personaje' };
    const g = game({ 0: reading({ free }), 100: reading({ free, place: at(2) }) });
    await runUntil(until('position', 500, [['A']]), g.io);
    expect(g.frame()).toBeGreaterThanOrEqual(130);
    expect(g.pressed.every((p) => p.frame < 100)).toBe(true);
    await expect(runUntil(until('map'), g.io)).rejects.toThrow(/sin control/);
  });

  test('mem espera unos bytes de la memoria, aunque no haya motor', async () => {
    const g = game({ 0: reading({ free: { reason: 'sin motor' }, battle: { reason: 'sin motor' } }) });
    const io = { ...g.io, bytes: () => (g.frame() < 100 ? null : g.frame() < 200 ? '19 28' : '00 09') };
    await runUntil(until('mem:[0x03005D8C]+4:2=0009', 1000, [['A']]), io);
    expect(g.frame()).toBeGreaterThanOrEqual(230);
    expect(g.pressed.every((p) => p.frame < 200)).toBe(true);
    await expect(runUntil(until('mem:0x03005D8C:1=07', 60), io)).rejects.toThrow('until "mem:0x03005D8C:1=07": no ha llegado en 60 fotogramas');
    await expect(runUntil(until('mem:0x03005D8C:1=07'), g.io)).rejects.toThrow(/no lee la memoria/);
  });

  test('pulsa hasta que el personaje responde, y ahí deja de pulsar', async () => {
    const g = game({ 0: reading(), 200: reading({ free: true, place: at(1) }) });
    await runUntil(until('map', 1000, [['A']]), g.io);
    expect(g.pressed.length).toBeGreaterThan(3);
    expect(g.pressed.every((p) => p.frame < 200)).toBe(true);
    expect(g.frame()).toBeLessThan(280);
  });

  test('un momento suelto no cuenta: tiene que mantenerse', async () => {
    const g = game({ 0: reading(), 40: reading({ free: true, place: at(1) }), 50: reading(), 300: reading({ free: true, place: at(1) }) });
    await runUntil(until('map'), g.io);
    expect(g.frame()).toBeGreaterThan(300);
  });

  test('cada pulsación va entera: en la app, entre dos órdenes el juego sigue y se soltaría a medias', async () => {
    const runs: [number, string][] = [];
    const io = { read: () => reading(), run: (frames: number, buttons: string[]) => void runs.push([frames, buttons.join()]) };
    await expect(runUntil({ ...until('map', 52, [['A']]), frames: 24, after: 10 }, io)).rejects.toThrow();
    expect(runs).toEqual([
      [24, 'A'],
      [5, ''],
      [5, ''],
      [18, 'A'],
    ]);
  });

  test('alterna las teclas', async () => {
    const g = game({ 0: reading({ free: true, place: at(1) }), 150: reading({ battle: true }) });
    await runUntil(until('battle', 1000, [['LEFT'], ['RIGHT']]), g.io);
    expect(g.pressed.slice(0, 4).map((p) => p.buttons[0])).toEqual(['LEFT', 'RIGHT', 'LEFT', 'RIGHT']);
  });

  test('si no llega, para en el máximo y dice qué esperaba', async () => {
    const g = game({ 0: reading() });
    await expect(runUntil(until('battle', 500), g.io)).rejects.toThrow(/battle.*500/);
    expect(g.frame()).toBe(500);
  });

  test('otro mapa: distinto del de partida, y con el personaje libre', async () => {
    const g = game({ 0: reading({ free: true, place: at(1) }), 100: reading({ place: at(2) }), 200: reading({ free: true, place: at(2) }) });
    await runUntil(until('other-map'), g.io);
    expect(g.frame()).toBeGreaterThan(200);
  });

  test('sin saber en qué mapa se está, no se puede esperar a otro', async () => {
    await expect(runUntil(until('other-map'), game({ 0: reading() }).io)).rejects.toThrow(/mapa/);
  });

  test('un mapa y una casilla concretos', async () => {
    const steps = {
      0: reading({ free: true, place: at(1, 5, 5) }),
      60: reading({ free: true, place: at(2, 5, 5) }),
      200: reading({ free: true, place: at(2, 6, 5) }),
    };
    const map = game(steps);
    await runUntil(until('map:2'), map.io);
    expect(map.frame()).toBeLessThan(200);
    const tile = game(steps);
    await runUntil(until('at:2,6,5'), tile.io);
    expect(tile.frame()).toBeGreaterThan(200);
  });

  test('el fin del combate aguanta los huecos de lectura', async () => {
    const g = game({ 0: reading({ battle: true }), 60: reading(), 90: reading({ battle: true }), 300: reading() });
    await runUntil(until('battle-end'), g.io);
    expect(g.frame()).toBeGreaterThan(300);
  });

  test('si el combate no se lee justo al empezar, espera un poco antes de decir que no lo hay', async () => {
    const g = game({ 0: reading(), 40: reading({ battle: true }), 300: reading() });
    await runUntil(until('battle-end'), g.io);
    expect(g.frame()).toBeGreaterThan(300);
  });

  test('sin combate, no hay fin que esperar', async () => {
    await expect(runUntil(until('battle-end'), game({ 0: reading() }).io)).rejects.toThrow(/combate/);
  });

  test('lo que el motor no sabe leer se dice enseguida, sin gastar el máximo', async () => {
    const g = game({ 0: reading({ free: { reason: 'sin motor' }, battle: { reason: 'sin motor' } }) });
    await expect(runUntil(until('map'), g.io)).rejects.toThrow(/sin motor/);
    await expect(runUntil(until('battle'), g.io)).rejects.toThrow(/sin motor/);
    expect(g.frame()).toBe(0);
  });
});
