import { describe, expect, test } from 'vitest';
import { PATH, setup } from './fakes';

/** Un motor ya cargado, movido por una pantalla de `hz`: cada refresco llega con su hora, y la ventana confirma lo que pinta. */
async function screenAt(hz: number, speed: number) {
  const s = setup();
  await s.host.handle({ t: 'load', romPath: PATH });
  await s.host.handle({ t: 'playback', speed, normalSound: true });
  let at = 5000; // el reloj de la ventana no es el del motor
  /** `late`: cuánto tarda de más en llegar el aviso, que no cambia la hora que lleva. */
  const refresh = async (count: number, late: () => number = () => 0) => {
    const steps: number[] = [];
    let behind = 0;
    for (let i = 0; i < count; i++) {
      const before = s.emulator.frames;
      const delay = late();
      s.pass(1000 / hz + delay - behind);
      behind = delay;
      at += 1000 / hz;
      await s.host.handle({ t: 'refresh', at });
      await s.host.handle({ t: 'frame-ack' });
      steps.push(s.emulator.frames - before);
    }
    return steps;
  };
  await refresh(5);
  const images = () => s.posted.filter((m) => m.t === 'frame').length;
  /** Adelanta el reloj de la ventana y devuelve su hora. */
  return { ...s, refresh, images, jumpClock: (ms: number) => (at += ms) };
}
const only = (a: number[]) => [...new Set(a)].sort((x, y) => x - y);

describe('EngineHost: el ritmo lo marca la pantalla', () => {
  test.each([
    [60, 1],
    [60, 2],
    [60, 4],
    [120, 2],
    [120, 4],
    [60.17, 3], // la DS va a 59,83 y la pantalla a 60
  ])('en una de %s Hz, a %s×, cada refresco avanza siempre lo mismo', async (hz, speed) => {
    const { refresh } = await screenAt(hz, speed);
    expect(only(await refresh(600))).toEqual([Math.round((speed * 60) / hz)]);
  });

  test('cada refresco en el que avanza el juego manda una imagen', async () => {
    const { refresh, images } = await screenAt(60, 3);
    const before = images();
    await refresh(120);
    expect(images() - before).toBe(120);
  });

  test('en una de 170 Hz, a 1×, nunca se salta un fotograma', async () => {
    const { refresh, images } = await screenAt(170, 1);
    const before = images();
    const steps = await refresh(1700);
    expect(only(steps)).toEqual([0, 1]);
    expect(steps.reduce((a, b) => a + b)).toBeGreaterThan(590);
    expect(images() - before).toBe(steps.reduce((a, b) => a + b));
  });

  test('si los avisos llegan con retrasos desiguales, da igual: cuenta la hora de la pantalla', async () => {
    const { refresh } = await screenAt(60, 3);
    let i = 0;
    expect(only(await refresh(300, () => [0, 9, 3, 12, 1][i++ % 5]))).toEqual([3]);
  });

  test('con la pantalla marcando el ritmo, el bucle de repuesto no avanza nada', async () => {
    const { refresh, emulator, advance } = await screenAt(60, 2);
    await refresh(10);
    const before = emulator.frames;
    advance(4);
    advance(4);
    expect(emulator.frames).toBe(before);
  });

  test('con la ventana oculta no hay refrescos: sigue el bucle de repuesto, y al volver no se pierde ni se repite tiempo', async () => {
    const { refresh, emulator, run, jumpClock } = await screenAt(60, 2);
    const before = emulator.frames;
    await refresh(60);
    await run(1000);
    jumpClock(1000);
    await refresh(60);
    expect((emulator.frames - before) / 60 / 3).toBeCloseTo(2, 1);
  });

  test.each([[NaN], [Infinity], [-5000], ['ya' as unknown as number], [1e12]])('una hora sin sentido (%s) no acelera ni para el juego', async (bad) => {
    const { host, emulator, refresh } = await screenAt(60, 1);
    await host.handle({ t: 'refresh', at: bad });
    const before = emulator.frames;
    await refresh(60);
    expect(emulator.frames - before).toBeGreaterThan(55);
    expect(emulator.frames - before).toBeLessThan(66);
  });

  test('si el motor se atasca y le llegan varios refrescos juntos, el tiempo se cuenta una vez', async () => {
    const { host, emulator, pass, jumpClock } = await screenAt(60, 1);
    const before = emulator.frames;
    pass(60); // el motor, atascado 60 ms: mientras, la ventana manda tres refrescos y se atienden de golpe
    for (let i = 1; i <= 3; i++) {
      await host.handle({ t: 'refresh', at: jumpClock(1000 / 60) });
      await host.handle({ t: 'frame-ack' });
    }
    expect(emulator.frames - before).toBe(3);
  });

  test('y si antes del primero le da tiempo al bucle de repuesto, lo que ese avance tampoco se cuenta otra vez', async () => {
    const { host, emulator, advance, jumpClock } = await screenAt(60, 1);
    const before = emulator.frames;
    advance(60); // el motor, atascado 60 ms; al salir, primero el bucle de repuesto y después los refrescos
    for (let i = 1; i <= 3; i++) {
      await host.handle({ t: 'refresh', at: jumpClock(1000 / 60) });
      await host.handle({ t: 'frame-ack' });
    }
    expect(emulator.frames - before).toBeGreaterThanOrEqual(3);
    expect(emulator.frames - before).toBeLessThanOrEqual(4);
  });

  test('si la ventana se atasca, el bucle de repuesto sigue, y su tiempo no se cuenta otra vez al volver los refrescos', async () => {
    const { host, emulator, run, jumpClock } = await screenAt(60, 1);
    const before = emulator.frames;
    await run(200); // la ventana no refresca: avanza el repuesto
    await host.handle({ t: 'refresh', at: jumpClock(200) });
    expect((emulator.frames - before) / 12).toBeCloseTo(1, 1);
  });

  test('tras pedir que pare, los refrescos ya no mueven el juego', async () => {
    const { host, emulator, refresh, storage } = await screenAt(60, 1);
    let release: () => void = () => {};
    storage.put = () => new Promise<void>((r) => (release = r));
    emulator.save[0] = 1;
    const stopping = host.stop(); // el último guardado tarda
    const before = emulator.frames;
    await refresh(30);
    expect(emulator.frames).toBe(before);
    release();
    await stopping;
  });

  test('antes de cargar el juego no hace nada', async () => {
    const { host, emulator } = setup();
    await host.handle({ t: 'refresh', at: 16 });
    expect(emulator.frames).toBe(0);
  });

  test('si el PC no llega, baja a una velocidad entera y el avance sigue siendo regular', async () => {
    const { refresh, frameCosts } = await screenAt(60, 5);
    frameCosts(4.7); // da para 3,5×
    await refresh(400);
    expect(only(await refresh(200))).toEqual([3]);
  });
});
