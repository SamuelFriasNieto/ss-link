import { describe, expect, test } from 'vitest';
import { fakeFieldOverlay, SURF_MOUNT } from '../test/fake-field-overlay';
import { FakeGame } from '../test/fake-game';
import { findSurfMount, SurfMount } from './surf-mount';

/** La cuarta función del trozo de mentira es la del Pokémon de Surf. */
const SURF = 3;

describe('findSurfMount: la función que pone el Pokémon de Surf, en el trozo del mapa (#133)', () => {
  test('la encuentra por su huella', () => {
    expect(findSurfMount(fakeFieldOverlay())?.at).toBe(SURF_MOUNT);
  });

  test('si no está, o está dos veces, no hay', () => {
    expect(findSurfMount(fakeFieldOverlay({ broken: SURF }))).toBeNull();
    expect(findSurfMount(fakeFieldOverlay({ twice: SURF }))).toBeNull();
  });
});

describe('SurfMount: la función, solo con el trozo del mapa cargado', () => {
  const settle = async () => {
    for (let i = 0; i < 3; i++) await Promise.resolve();
  };

  test('con el mapa en marcha, su dirección', async () => {
    const game = new FakeGame();
    game.enterMap(33, 654, 408);
    const surf = new SurfMount({ memory: game.memory, region: 'main', fieldCode: async () => game.fieldOverlay });
    expect(surf.func()).toBeNull(); // aún leyendo la ROM
    await settle();
    expect(surf.func()).toBe(SURF_MOUNT);
  });

  test('si en la memoria hay otra cosa (el trozo no está cargado), no', async () => {
    const game = new FakeGame();
    const surf = new SurfMount({ memory: game.memory, region: 'main', fieldCode: async () => game.fieldOverlay });
    await settle();
    expect(surf.func()).toBeNull();
  });

  test('sin el trozo en la ROM, o sin la función, nunca', async () => {
    const game = new FakeGame();
    game.enterMap(33, 654, 408);
    const none = new SurfMount({ memory: game.memory, region: 'main', fieldCode: async () => null });
    const broken = new SurfMount({ memory: game.memory, region: 'main', fieldCode: async () => fakeFieldOverlay({ broken: SURF }) });
    const failing = new SurfMount({ memory: game.memory, region: 'main', fieldCode: () => Promise.reject(new Error('no')) });
    await settle();
    expect([none.func(), broken.func(), failing.func()]).toEqual([null, null, null]);
  });
});
