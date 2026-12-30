import type { FeaturePlugin } from '@ss-link/core';
import { describe, expect, test } from 'vitest';
import { SPEEDS } from '../../src/engine/protocol';
import { PATH, setup } from './fakes';

/** Una funcionalidad que cuenta los avisos de fotograma que recibe. */
function counter() {
  const seen: number[] = [];
  const feature: FeaturePlugin = {
    kind: 'feature',
    id: 'contador',
    name: 'Contador',
    requires: [],
    activate: (ctx) => ctx.events.on('frame', (n) => seen.push(n)),
  };
  return { seen, feature };
}

const play = (speed: number) => ({ t: 'playback' as const, speed, normalSound: true });

async function loaded(speed: number, features: FeaturePlugin[] = []) {
  const s = setup({ features });
  await s.host.handle({ t: 'load', romPath: PATH });
  await s.host.handle(play(speed));
  return s;
}

describe('EngineHost: velocidad del juego', () => {
  test.each(SPEEDS.map((s) => [s]))('a %s× emula esa proporción de fotogramas', async (speed) => {
    const { emulator, run } = await loaded(speed);
    await run(2000);
    expect(emulator.frames / 120).toBeGreaterThan(speed * 0.98);
    expect(emulator.frames / 120).toBeLessThan(speed * 1.02);
  });

  test.each([[3.3], [0], [-1], [100], [NaN], [Infinity], ['4' as unknown as number], [undefined as unknown as number]])(
    'una velocidad que no está en la lista (%s) no cambia nada',
    async (speed) => {
      const { host, emulator, run } = await loaded(2);
      await host.handle(play(speed));
      await run(1000);
      expect(emulator.frames / 60).toBeCloseTo(2, 1);
    },
  );

  test('los avisos de fotograma no pasan de su ritmo normal al acelerar, y van seguidos', async () => {
    const { seen, feature } = counter();
    const { run } = await loaded(5, [feature]);
    await run(2000);
    expect(seen.length).toBeGreaterThan(115);
    expect(seen.length).toBeLessThanOrEqual(121);
    expect(seen).toEqual(seen.map((_, i) => i + 1));
  });

  test('por debajo de 1× hay un aviso por fotograma', async () => {
    const { seen, feature } = counter();
    const { emulator, run } = await loaded(0.5, [feature]);
    await run(2000);
    expect(seen.length).toBe(emulator.frames);
  });

  test.each([[0.5], [1], [5]])('a %s× la partida se guarda cada 5 segundos de reloj', async (speed) => {
    const { emulator, storage, run } = await loaded(speed);
    emulator.save[0] = 1;
    await run(4500);
    expect(storage.puts).toEqual([]);
    await run(600);
    await new Promise((r) => setTimeout(r, 0)); // los guardados van en cola
    expect(storage.puts).toEqual(['saves/juego.sav']);
  });

  test('con el bucle de repuesto (ventana oculta), a 5× se mandan como mucho unos 60 fotogramas por segundo', async () => {
    const { posted, run } = await loaded(5);
    await run(2000);
    const sent = posted.filter((m) => m.t === 'frame').length;
    expect(sent).toBeGreaterThan(100);
    expect(sent).toBeLessThanOrEqual(130);
  });
});

describe('EngineHost: cuando el PC no llega a la velocidad elegida', () => {
  test('una tanda no bloquea el motor: los controles y la imagen siguen al día', async () => {
    const { emulator, advance, frameCosts } = await loaded(5);
    frameCosts(5); // a 5× tocan 3,3 ms por fotograma
    advance(200);
    expect(emulator.frames).toBeGreaterThan(0);
    expect(emulator.frames).toBeLessThanOrEqual(6); // ~25 ms de trabajo
  });

  test.each([[5], [12], [40]])('aunque cada fotograma tarde %s ms, todas las tandas acaban con una imagen', async (ms) => {
    const { emulator, posted, run, frameCosts } = await loaded(5);
    frameCosts(ms);
    await run(1000);
    const sent = posted.filter((m) => m.t === 'frame').length;
    expect(sent).toBeGreaterThan(15);
    expect(emulator.drawn.at(-1)).toBe(emulator.frames);
  });

  test('mientras llegue no se toca la velocidad, aunque vaya muy justo', async () => {
    const { posted, run, frameCosts } = await loaded(4);
    frameCosts(4.1); // a 4× tocan 4,17 ms por fotograma
    await run(20_000);
    const real = posted.filter((m) => m.t === 'speed').map((m) => m.real);
    expect(Math.min(...real)).toBeGreaterThan(3.9);
  });

  test('lo que el juego está parado cargando un estado no cuenta como que no llega', async () => {
    const { host, storage, posted, run, pass } = await loaded(4);
    await run(1200);
    await host.handle({ t: 'state', action: 'save', slot: 1 });
    const get = storage.get.bind(storage);
    storage.get = async (key) => (pass(700), get(key)); // el disco tarda
    for (let i = 0; i < 6; i++) {
      await host.handle({ t: 'state', action: 'load', slot: 1 });
      await run(100);
    }
    const before = posted.length;
    await run(2100);
    expect(posted.slice(before).findLast((m) => m.t === 'speed')).toMatchObject({ real: expect.closeTo(4, 1) });
  });

  test('pide seguir enseguida, sin esperar al siguiente turno del bucle', async () => {
    const { advance, frameCosts } = await loaded(5);
    frameCosts(5);
    expect(advance(200)).toBe(true);
  });

  test('cuando va al día, no', async () => {
    const { advance } = await loaded(5);
    expect(advance(4)).toBe(false);
  });

  test('informa una vez por segundo de la velocidad real', async () => {
    const { posted, run, frameCosts } = await loaded(5);
    frameCosts(5);
    await run(5100);
    const real = posted.filter((m) => m.t === 'speed').map((m) => m.real);
    expect(real).toHaveLength(5);
    // Da para 3,3×: se queda en 3×, que puede mantener.
    for (const r of real.slice(3)) expect(Math.abs(r - 3)).toBeLessThan(0.1); // baja en dos pasos, de segundo y medio
  });

  test('al cambiar de velocidad se mide desde cero: no se mezcla con la de antes', async () => {
    const { host, posted, run } = await loaded(1);
    await run(900);
    await host.handle(play(4));
    await run(1100);
    const real = posted.filter((m) => m.t === 'speed').map((m) => m.real);
    expect(real).toHaveLength(1);
    expect(real[0]).toBeCloseTo(4, 1);
  });

  test('cuando sí llega, la velocidad real es la elegida', async () => {
    const { posted, run } = await loaded(3);
    await run(3100);
    const real = posted.filter((m) => m.t === 'speed').map((m) => m.real);
    expect(real).toHaveLength(3);
    for (const r of real) expect(r).toBeCloseTo(3, 1);
  });

  test.each([[1], [3]])('a %s×, un tirón corto se recupera: si no, el sonido tendría un hueco', async (speed) => {
    const { emulator, run, frameCosts, clock } = await loaded(speed);
    await run(500);
    const [before, start] = [emulator.frames, clock()];
    frameCosts(80);
    while (emulator.frames === before) await run(1); // un fotograma que tarda 80 ms
    frameCosts(0);
    await run(920);
    expect((emulator.frames - before) / 60).toBeGreaterThan(((clock() - start) / 1000) * speed * 0.98);
  });

  test('el retraso no se acumula: al volver a ir bien no corre de más', async () => {
    const { emulator, run, frameCosts } = await loaded(5);
    frameCosts(10);
    await run(3000);
    frameCosts(0);
    const before = emulator.frames;
    await run(1000);
    expect((emulator.frames - before) / 60).toBeLessThan(5.6); // la décima de segundo que se recupera, y nada más
  });
});
