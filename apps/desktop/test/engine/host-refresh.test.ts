import { describe, expect, test } from 'vitest';
import { PATH, setup } from './fakes';

/** Un motor ya cargado, movido por una pantalla de `hz`: cada refresco llega con su hora, y la ventana confirma lo que pinta. */
async function screenAt(hz: number, speed: number) {
  const s = setup();
  await s.host.handle({ t: 'load', romPath: PATH });
  await s.host.handle({ t: 'playback', speed, normalSound: true });
  /** Lo que ha esperado en la cola el último refresco atendido. */
  let waited = 0;
  let at = 5000; // el reloj de la ventana no es el del motor
  const clocksApart = at - s.clock();
  /** `late`: cuánto tarda de más en llegar el aviso, que no cambia la hora que lleva. Si el motor aún está ocupado, espera en la cola. */
  const refresh = async (count: number, late: () => number = () => 0) => {
    const steps: number[] = [];
    for (let i = 0; i < count; i++) {
      const before = s.emulator.frames;
      at += 1000 / hz;
      const sentAt = at - clocksApart;
      s.pass(Math.max(0, sentAt + late() - s.clock()));
      waited = s.clock() - sentAt;
      await s.host.handle({ t: 'refresh', at });
      await s.host.handle({ t: 'frame-ack' });
      steps.push(s.emulator.frames - before);
    }
    return steps;
  };
  await refresh(5);
  const images = () => s.posted.filter((m) => m.t === 'frame').length;
  /** Adelanta el reloj de la ventana y devuelve su hora. */
  return { ...s, refresh, images, waited: () => waited, jumpClock: (ms: number) => (at += ms) };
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

  // La 3DS: el juego dibuja uno de cada dos fotogramas, y la ventana tiene que saberlo para que todas duren lo mismo.
  test.each([
    [1, 2],
    [2, 1],
    [1, 1],
  ])('a %s×, si el juego dibuja uno de cada %s fotogramas, cada imagen dice cuánto va después de la anterior', async (speed, every) => {
    const { refresh, emulator, posted } = await screenAt(60, speed);
    emulator.drawsOneIn = every;
    await refresh(10);
    const from = posted.length;
    await refresh(60);
    const after = posted.slice(from).flatMap((m) => (m.t === 'frame' ? [Math.round(m.after * 10) / 10] : []));
    expect(only(after)).toEqual([Math.round((Math.max(every, speed) / speed) * (1000 / 60) * 10) / 10]);
  });

  test('al acelerar solo se dibuja lo que se va a ver: el último fotograma de cada refresco', async () => {
    const { refresh, images, emulator, posted } = await screenAt(60, 4);
    const [before, drawn, first] = [images(), emulator.drawn.length, emulator.frames];
    await refresh(40);
    expect(images() - before).toBe(40);
    expect(emulator.drawn.slice(drawn)).toEqual(Array.from({ length: 40 }, (_, i) => first + (i + 1) * 4));
    const last = posted.filter((m) => m.t === 'frame').at(-1)!;
    expect(last.t === 'frame' && new Uint8Array(last.rgba)[0]).toBe(emulator.frames);
  });

  test.each([
    [120, 120],
    [144, 72],
    [170, 85],
    [240, 120],
  ])('en una de %s Hz, a 4×, bastan %s imágenes por segundo, a intervalos iguales', async (hz, expected) => {
    const { host, emulator, pass, jumpClock, images } = await screenAt(hz, 4);
    const [before, drawn] = [images(), emulator.drawn.length];
    const sentOn: number[] = [];
    for (let i = 0; i < hz; i++) {
      const was = images();
      pass(1000 / hz);
      await host.handle({ t: 'refresh', at: jumpClock(1000 / hz) });
      await host.handle({ t: 'frame-ack' });
      if (images() > was) sentOn.push(i);
    }
    expect(Math.abs(images() - before - expected)).toBeLessThanOrEqual(1);
    expect(emulator.drawn.length - drawn).toBe(images() - before);
    expect(only(sentOn.slice(1).map((n, i) => n - sentOn[i]))).toHaveLength(1);
  });

  test.each([
    [144, 1.5, 72],
    [170, 2, 85],
    [170, 2.5, 85],
    [240, 2, 120],
  ])('en una de %s Hz, a %s×, aunque no toque un fotograma en cada refresco, salen %s imágenes por segundo', async (hz, speed, expected) => {
    const { refresh, images } = await screenAt(hz, speed);
    const before = images();
    await refresh(hz);
    expect(Math.abs(images() - before - expected)).toBeLessThanOrEqual(2);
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

  test.each([400, 500])('a un PC al que le sobra, un tirón de %s ms no le cambia la velocidad, caiga cuando caiga', async (long) => {
    for (let start = 0; start < 500; start += 50) {
      const { refresh, emulator, clock, frameCosts } = await screenAt(60, 4);
      frameCosts(2.6); // da para 6,4×
      await refresh(60 + Math.round(start / (1000 / 60)));
      frameCosts(10);
      for (const end = clock() + long; clock() < end;) await refresh(1);
      frameCosts(2.6);
      await refresh(30); // se pone al día
      const before = emulator.frames;
      await refresh(60);
      expect(emulator.frames - before, `tirón a los ${start} ms`).toBe(240);
    }
  });

  test('si el PC va justo, los refrescos no se quedan haciendo cola: los controles responderían tarde', async () => {
    const { refresh, waited, frameCosts } = await screenAt(60, 4);
    frameCosts(8); // un rato malo: da para 2×
    await refresh(50);
    expect(waited()).toBeLessThan(150);
    frameCosts(4.1); // y después llega a 4×, pero sin que le sobre para ponerse al día
    await refresh(600);
    expect(waited()).toBeLessThan(110);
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

  test('si el PC no llega, baja a la que puede mantener y el avance sigue siendo regular', async () => {
    const { refresh, frameCosts } = await screenAt(60, 5);
    frameCosts(4.7); // da para 3,5×
    await refresh(400);
    const steps = await refresh(200);
    expect(only(steps)).toEqual([3, 4]);
    expect(steps.every((n, i) => i === 0 || n !== steps[i - 1])).toBe(true); // a 3,5×, uno de 3 y uno de 4
  });
});
