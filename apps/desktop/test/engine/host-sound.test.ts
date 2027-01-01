import type { SoundPacing } from '@ss-link/core';
import { describe, expect, test } from 'vitest';
import type { FromEngine } from '../../src/engine/protocol';
import { SoundSpeed } from '../../src/engine/sound-speed';
import { PATH, romWithCode, setup } from './fakes';

/** Un sistema que sabe frenar el sonido: cambia un byte de la ROM y escribe el ritmo como un solo byte, en décimas. */
const pacing: SoundPacing = {
  patches: [{ offset: 0x0c, bytes: Uint8Array.of(0x58) }], // dentro del código del juego: si se aplicara antes de identificar, se notaría
  pace: (slowdown) => ({ region: 'main', address: 0x02000100, bytes: Uint8Array.of(Math.round(slowdown * 10)) }),
};

async function playing(speed: number, normalSound: boolean, soundPacing: SoundPacing | null = pacing) {
  const s = setup({ system: { soundPacing: () => soundPacing } });
  await s.host.handle({ t: 'load', romPath: PATH });
  await s.host.handle({ t: 'playback', speed, normalSound });
  return s;
}

const heard = (posted: FromEngine[]) => posted.reduce((n, m) => n + (m.t === 'audio' ? m.samples.byteLength / 4 : 0), 0);
const lastPace = (s: ReturnType<typeof setup>) => s.emulator.pokes.at(-1)?.[2][0];

describe('EngineHost: el sonido a 1× aunque el juego vaya a otra velocidad', () => {
  test('el emulador recibe la ROM con los cambios del sonido, y el juego se identifica con la original', async () => {
    const { emulator, posted } = await playing(1, true);
    expect(emulator.rom?.[0x0c]).toBe(0x58);
    expect(posted.find((m) => m.t === 'session')).toMatchObject({ gameCode: 'IPGS', level: 'code', keepsSound: true });
  });

  test('si la consola no sabe hacerlo con este juego, la ROM va tal cual y la sesión lo dice', async () => {
    const { emulator, posted } = await playing(1, true, null);
    expect(emulator.rom).toEqual(romWithCode('IPGS'));
    expect(posted.find((m) => m.t === 'session')).toMatchObject({ keepsSound: false });
  });

  test.each<[string, () => SoundPacing]>([
    [
      'falla',
      () => {
        throw new Error('ROM rara');
      },
    ],
    ['pide un cambio que no cabe en la ROM', () => ({ ...pacing, patches: [...pacing.patches, { offset: 0x1ff, bytes: Uint8Array.of(1, 2) }] })],
  ])('si preparar el sonido %s, el juego arranca con su ROM intacta', async (_why, soundPacing) => {
    const s = setup({ system: { soundPacing } });
    await s.host.handle({ t: 'load', romPath: PATH });
    expect(s.emulator.rom).toEqual(romWithCode('IPGS'));
    expect(s.posted.find((m) => m.t === 'session')).toMatchObject({ keepsSound: false });
  });

  test('el ritmo se escribe antes de cada fotograma', async () => {
    const s = await playing(4, true);
    const order: string[] = [];
    const write = s.emulator.write.bind(s.emulator);
    s.emulator.write = (...a) => (order.push('ritmo'), write(...a));
    s.emulator.onRun = () => order.push('fotograma');
    await s.run(20);
    expect(order.slice(0, 4)).toEqual(['ritmo', 'fotograma', 'ritmo', 'fotograma']);
    expect(s.emulator.pokes.at(-1)).toEqual(['main', 0x02000100, Uint8Array.of(40)]);
  });

  test.each([
    ['frenando la consola', true, pacing],
    ['sin frenarla, porque no se quiere', false, pacing],
    ['sin frenarla, porque no se puede', true, null],
  ])('a 4×, a la ventana le llega un segundo de sonido por segundo: %s', async (_how, normalSound, soundPacing) => {
    const s = await playing(4, normalSound, soundPacing);
    await s.run(2000);
    expect(heard(s.posted) / (547 * 60)).toBeGreaterThan(1.85);
    expect(heard(s.posted) / (547 * 60)).toBeLessThan(2.05);
  });

  test('con la casilla quitada, la consola vuelve a su ritmo', async () => {
    const s = await playing(4, true);
    await s.run(100);
    await s.host.handle({ t: 'playback', speed: 4, normalSound: false });
    await s.run(100);
    expect(lastPace(s)).toBe(10);
  });

  test('si el PC no llega a la velocidad elegida, el sonido sigue a la de verdad', async () => {
    const s = await playing(5, true);
    s.frameCosts(5); // da para 3,3×
    await s.run(4000);
    const before = heard(s.posted);
    await s.run(2000);
    expect(lastPace(s)).toBe(30);
    expect((heard(s.posted) - before) / (547 * 60)).toBeCloseTo(2, 1);
  });

  test('si no se puede escribir el ritmo, no se da por frenado', async () => {
    const s = await playing(4, true);
    s.emulator.write = () => false;
    await s.run(1000);
    expect(heard(s.posted) / (547 * 60)).toBeLessThan(1.05);
  });

  test('el sonido acelerado se corta según las muestras por segundo que da el núcleo', async () => {
    const s = setup();
    s.emulator.sampleRate = 65536; // la GBA
    await s.host.handle({ t: 'load', romPath: PATH });
    await s.host.handle({ t: 'playback', speed: 4, normalSound: false });
    await s.run(1000);
    const alone = new SoundSpeed(65536);
    let expected = 0;
    for (let i = 0; i < s.emulator.frames; i++) expected += alone.process(new Int16Array(547 * 2).fill(1000), 4, false).length / 2;
    expect(heard(s.posted)).toBe(expected);
  });

  describe('si lo frena el propio emulador', () => {
    /** Frena el sonido él mismo: en cada fotograma da tantas veces menos. `paces`: lo que se le ha pedido. */
    async function slowing(speed: number, normalSound = true, accepts = true) {
      const s = setup({ system: { soundPacing: undefined } });
      const paces: number[] = [];
      s.emulator.setSoundSlowdown = (slowdown) => {
        if (!accepts) return false;
        paces.push(slowdown);
        s.emulator.samplesPerFrame = Math.round(547 / slowdown);
        return true;
      };
      await s.host.handle({ t: 'load', romPath: PATH });
      await s.host.handle({ t: 'playback', speed, normalSound });
      return { ...s, paces };
    }

    test('la sesión lo dice, y la ROM no se lee entera ni se cambia', async () => {
      const { emulator, posted } = await slowing(1);
      expect(emulator.rom).toBeNull();
      expect(posted.find((m) => m.t === 'session')).toMatchObject({ keepsSound: true });
    });

    test('se le dice el ritmo antes de cada fotograma, y su sonido llega tal cual', async () => {
      const s = await slowing(4);
      await s.run(2000);
      expect(s.paces).toEqual(new Array(s.emulator.frames).fill(4));
      expect(heard(s.posted)).toBe(s.emulator.frames * Math.round(547 / 4));
      expect(heard(s.posted) / (547 * 60)).toBeCloseTo(2, 1);
    });

    test('con el juego más lento, también', async () => {
      const s = await slowing(0.5);
      await s.run(2000);
      expect(s.paces.at(-1)).toBe(0.5);
      expect(heard(s.posted) / (547 * 60)).toBeCloseTo(2, 1);
    });

    test('con la casilla quitada va a su ritmo de siempre, y se comprime', async () => {
      const s = await slowing(4);
      await s.run(100);
      await s.host.handle({ t: 'playback', speed: 4, normalSound: false });
      const before = heard(s.posted);
      await s.run(2000);
      expect(s.paces.at(-1)).toBe(1);
      expect((heard(s.posted) - before) / (547 * 60)).toBeCloseTo(2, 0);
    });

    test('si el PC no llega a la velocidad elegida, sigue a la de verdad', async () => {
      const s = await slowing(5);
      s.frameCosts(5); // da para 3,3×
      await s.run(4000);
      expect(s.paces.at(-1)).toBe(3);
    });

    test('si no lo acepta, no se da por frenado', async () => {
      const s = await slowing(4, true, false);
      await s.run(2000);
      expect(heard(s.posted) / (547 * 60)).toBeCloseTo(2, 0); // comprimido, no cuatro veces más
    });
  });

  test('a 1× el sonido llega entero', async () => {
    const s = await playing(1, true);
    await s.run(1000);
    expect(heard(s.posted)).toBe(s.emulator.frames * 547);
  });
});
