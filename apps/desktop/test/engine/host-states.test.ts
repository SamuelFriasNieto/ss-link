// Estados de guardado en el anfitrión del motor (ADR 0025).
import { createHash } from 'node:crypto';
import { describe, expect, test } from 'vitest';
import { packState, unpackState } from '../../src/engine/state-file';
import type { FromEngine } from '../../src/engine/protocol';
import { type FeaturePlugin, STATE_LOCK } from '@ss-link/core';
import { DUO_BATTLE, type DuoBattle, type DuoPhase } from '@ss-link/family-pokemon';
import { PATH, romWithCode, setup } from './fakes';

const SAV = 'saves/juego.sav';
const AFTER_STATE_BAK = 'saves/juego.sav.estado.bak';
const slotKey = (n: number) => `states/juego/${n}.state`;
const ROM_SHA1 = createHash('sha1').update(romWithCode('IPGS')).digest('hex');
const yieldTurn = () => new Promise((r) => setTimeout(r, 0));

type S = ReturnType<typeof setup>;
const started = async (s: S) => {
  await s.host.handle({ t: 'load', romPath: PATH });
  return s;
};
const framesFor = async (s: S, frames: number) => {
  const end = s.emulator.frames + frames;
  while (s.emulator.frames < end) s.advance(17);
  await yieldTurn(); // los guardados van en cola
};
/** Pasan algo más de 5 s de juego: lo que tarda en tocar un guardado del .sav. */
const fiveSeconds = async (s: S) => {
  for (let i = 0; i < 300; i++) s.advance(17);
  await yieldTurn();
};
const done = (posted: FromEngine[]) => posted.filter((m) => m.t === 'state-done');
const lastStates = (posted: FromEngine[]) => posted.filter((m) => m.t === 'states').at(-1);

test('la asociación elegida manda sobre el nombre de la ROM para partida y estados', async () => {
  const s = setup();
  s.storage.data.set('saves/Otra.sav', new Uint8Array([9]));
  await s.host.handle({ t: 'load', romPath: PATH, binding: { save: 'Otra', sha1: ROM_SHA1 } });
  expect(s.emulator.written).toEqual([new Uint8Array([9])]);
  await s.host.handle({ t: 'state', action: 'save', slot: 2 });
  expect(s.storage.data.has('states/Otra/2.state')).toBe(true);
});

test('si cambia el archivo después de elegirlo no carga la partida', async () => {
  const s = setup();
  await s.host.handle({ t: 'load', romPath: PATH, binding: { save: 'juego', sha1: 'otra' } });
  expect(s.posted).toContainEqual({ t: 'error', message: 'La ROM ha cambiado desde que se eligió' });
});

describe('EngineHost: estados de guardado', () => {
  test('la sesión dice qué huecos tienen estado y cuándo se guardaron, y que no hay carga que deshacer', async () => {
    const s = setup();
    s.storage.data.set(slotKey(2), new Uint8Array(1));
    s.storage.dates.set(slotKey(2), 1234);
    await started(s);
    expect(s.posted.find((m) => m.t === 'session')).toMatchObject({ states: { slots: [null, 1234, null, null], canUndo: false } });
  });

  test('guardar escribe el hueco con la huella de la ROM y los datos del emulador, y avisa', async () => {
    const s = await started(setup());
    await framesFor(s, 10);
    const before = Date.now();
    await s.host.handle({ t: 'state', action: 'save', slot: 2 });
    const file = unpackState(s.storage.data.get(slotKey(2))!);
    expect(file?.meta.rom).toBe(ROM_SHA1);
    expect(file?.data).toEqual(s.emulator.saveState());
    expect(done(s.posted)).toEqual([{ t: 'state-done', ok: true, text: 'Estado 2 guardado' }]);
    const states = lastStates(s.posted);
    expect(states).toMatchObject({ t: 'states', canUndo: false });
    const slots = states?.t === 'states' ? states.slots : [];
    expect(slots[0]).toBeNull();
    expect(slots[1]).toBeGreaterThanOrEqual(before);
  });

  test.each(['challenged', 'joining', 'fighting'] as DuoPhase[])(
    'en mitad de un combate en pareja (%s) no se guarda: el otro juego no estaría al cargarlo',
    async (phase) => {
      const duel = { phase: () => phase } as DuoBattle;
      const inBattle: FeaturePlugin = {
        kind: 'feature',
        id: 'combate',
        name: 'Combate',
        requires: [],
        activate: (ctx) => ctx.capabilities.provide(DUO_BATTLE, duel, 'engine'),
      };
      const s = await started(setup({ features: [inBattle] }));
      await s.host.handle({ t: 'state', action: 'save', slot: 1 });
      expect(s.storage.data.has(slotKey(1))).toBe(false);
      expect(done(s.posted)).toEqual([{ t: 'state-done', ok: false, text: 'No se puede guardar un estado en mitad de un combate en pareja' }]);
    },
  );

  test('cargar en mitad de un combate en pareja es irse de él: esa carga no se puede deshacer', async () => {
    let phase: DuoPhase = 'idle';
    const duel = { phase: () => phase } as DuoBattle;
    const inBattle: FeaturePlugin = {
      kind: 'feature',
      id: 'combate',
      name: 'Combate',
      requires: [],
      activate: (ctx) => ctx.capabilities.provide(DUO_BATTLE, duel, 'engine'),
    };
    const s = await started(setup({ features: [inBattle] }));
    await s.host.handle({ t: 'state', action: 'save', slot: 1 });
    phase = 'fighting';
    await s.host.handle({ t: 'state', action: 'load', slot: 1 });
    expect(lastStates(s.posted)).toMatchObject({ canUndo: false });
    expect(done(s.posted).at(-1)).toMatchObject({ ok: true, text: expect.stringContaining('no se puede deshacer') as string });
    await s.host.handle({ t: 'state', action: 'undo' });
    expect(done(s.posted).at(-1)).toEqual({ t: 'state-done', ok: false, text: 'No hay ninguna carga que deshacer' });
  });

  test('con el candado puesto no se guarda, ni se carga, ni se deshace, ni se cambia de juego (ADR 0082)', async () => {
    const lock = { locked: false };
    const trading: FeaturePlugin = {
      kind: 'feature',
      id: 'cambio',
      name: 'Cambio',
      requires: [],
      activate: (ctx) => ctx.capabilities.provide(STATE_LOCK, lock, 'engine'),
    };
    const s = await started(setup({ features: [trading] }));
    await s.host.handle({ t: 'state', action: 'save', slot: 1 });
    await framesFor(s, 5);
    await s.host.handle({ t: 'state', action: 'load', slot: 1 });
    await framesFor(s, 5);
    const { frames } = s.emulator;
    lock.locked = true;
    const locked = { t: 'state-done', ok: false, text: 'Espera a que acabe el intercambio' };
    for (const action of ['load', 'save'] as const) {
      await s.host.handle({ t: 'state', action, slot: action === 'save' ? 2 : 1 });
      expect(done(s.posted).at(-1)).toEqual(locked);
    }
    await s.host.handle({ t: 'state', action: 'undo' });
    expect(done(s.posted).at(-1)).toEqual(locked);
    expect([s.emulator.frames, s.storage.data.has(slotKey(2))]).toEqual([frames, false]);
    await expect(s.host.stop(true)).rejects.toThrow('Espera a que acabe el intercambio');
    lock.locked = false;
    await s.host.handle({ t: 'state', action: 'undo' });
    expect(done(s.posted).at(-1)).toMatchObject({ ok: true });
  });

  test('la versión del núcleo va en el archivo', async () => {
    const s = setup({ coreVersion: 'melonDS DS 1.4.0' });
    await started(s);
    await s.host.handle({ t: 'state', action: 'save', slot: 1 });
    expect(unpackState(s.storage.data.get(slotKey(1))!)?.meta.core).toBe('melonDS DS 1.4.0');
  });

  test('cargar devuelve el juego al estado guardado y deja deshacer', async () => {
    const s = await started(setup());
    await framesFor(s, 10);
    await s.host.handle({ t: 'state', action: 'save', slot: 3 });
    await framesFor(s, 20);
    await s.host.handle({ t: 'state', action: 'load', slot: 3 });
    expect(s.emulator.frames).toBe(10);
    expect(done(s.posted).at(-1)).toEqual({ t: 'state-done', ok: true, text: 'Estado 3 cargado' });
    expect(lastStates(s.posted)).toMatchObject({ canUndo: true });
  });

  test('deshacer vuelve a donde estaba antes de cargar, y solo una vez', async () => {
    const s = await started(setup());
    await framesFor(s, 10);
    await s.host.handle({ t: 'state', action: 'save', slot: 1 });
    await framesFor(s, 20);
    await s.host.handle({ t: 'state', action: 'load', slot: 1 });
    await s.host.handle({ t: 'state', action: 'undo' });
    expect(s.emulator.frames).toBe(30);
    expect(done(s.posted).at(-1)).toEqual({ t: 'state-done', ok: true, text: 'Carga deshecha' });
    s.advance(17);
    expect(s.emulator.frames).toBe(31); // el juego sigue en marcha
    expect(lastStates(s.posted)).toMatchObject({ canUndo: false });
    await s.host.handle({ t: 'state', action: 'undo' });
    expect(s.emulator.frames).toBe(31);
    expect(done(s.posted).at(-1)).toMatchObject({ ok: false, text: 'No hay ninguna carga que deshacer' });
  });

  test('cargar un hueco vacío avisa y no toca el juego', async () => {
    const s = await started(setup());
    await framesFor(s, 10);
    await s.host.handle({ t: 'state', action: 'load', slot: 4 });
    expect(s.emulator.frames).toBe(10);
    expect(done(s.posted)).toEqual([{ t: 'state-done', ok: false, text: 'El hueco 4 está vacío' }]);
  });

  test('un estado de otra ROM no se carga', async () => {
    const s = await started(setup());
    await framesFor(s, 10);
    s.storage.data.set(slotKey(1), packState({ rom: 'otra', core: '' }, s.emulator.saveState()!));
    await framesFor(s, 5);
    await s.host.handle({ t: 'state', action: 'load', slot: 1 });
    expect(s.emulator.frames).toBe(15);
    expect(done(s.posted).at(-1)).toMatchObject({ ok: false, text: expect.stringMatching(/otra ROM/) });
    expect(s.posted.filter((m) => m.t === 'states' && m.canUndo)).toEqual([]);
  });

  test('un archivo que no se entiende no se carga', async () => {
    const s = await started(setup());
    s.storage.data.set(slotKey(1), Uint8Array.of(1, 2, 3));
    await s.host.handle({ t: 'state', action: 'load', slot: 1 });
    expect(done(s.posted).at(-1)).toMatchObject({ ok: false, text: expect.stringMatching(/no se entiende/) });
  });

  test('si el emulador rechaza el estado a medias, el juego vuelve a como estaba y no hay nada que deshacer', async () => {
    const s = await started(setup());
    await framesFor(s, 10);
    await s.host.handle({ t: 'state', action: 'save', slot: 1 });
    await framesFor(s, 5);
    s.emulator.rejectsNextState = true;
    s.emulator.halfLoadsOnReject = true;
    await s.host.handle({ t: 'state', action: 'load', slot: 1 });
    expect(s.emulator.frames).toBe(15);
    expect(done(s.posted).at(-1)).toMatchObject({ ok: false, text: expect.stringMatching(/No se pudo cargar el estado 1/) });
    s.advance(17);
    expect(s.emulator.frames).toBe(16); // el juego sigue en marcha
    expect(s.posted.filter((m) => m.t === 'states' && m.canUndo)).toEqual([]);
  });

  test('si ahora el emulador no puede dar un estado, guardar avisa', async () => {
    const s = await started(setup());
    s.emulator.givesStates = false;
    await s.host.handle({ t: 'state', action: 'save', slot: 1 });
    expect(s.storage.data.has(slotKey(1))).toBe(false);
    expect(done(s.posted).at(-1)).toMatchObject({ ok: false, text: expect.stringMatching(/No se puede guardar un estado ahora/) });
  });

  test('si escribir el hueco falla, avisa con el motivo', async () => {
    const s = await started(setup());
    s.storage.put = async () => {
      throw new Error('disco lleno');
    };
    await s.host.handle({ t: 'state', action: 'save', slot: 1 });
    expect(done(s.posted).at(-1)).toMatchObject({ ok: false, text: expect.stringMatching(/No se pudo guardar el estado 1.*disco lleno/) });
  });

  test('un hueco fuera de 1-4, o sin juego cargado, no hace nada', async () => {
    const idle = setup();
    await idle.host.handle({ t: 'state', action: 'save', slot: 1 });
    expect(idle.storage.puts).toEqual([]);
    const s = await started(setup());
    for (const slot of [0, 5, 1.5, NaN]) await s.host.handle({ t: 'state', action: 'save', slot });
    expect(s.storage.puts).toEqual([]);
    expect(done(s.posted)).toEqual([]);
  });

  test('una acción desconocida no hace nada: no deshace la carga', async () => {
    const s = await started(setup());
    await framesFor(s, 10);
    await s.host.handle({ t: 'state', action: 'save', slot: 1 });
    await framesFor(s, 5);
    await s.host.handle({ t: 'state', action: 'load', slot: 1 });
    const posted = s.posted.length;
    await s.host.handle({ t: 'state', action: 'borrar', slot: 1 } as never);
    await s.host.handle({ t: 'state', action: 'borrar' } as never);
    expect(s.emulator.frames).toBe(10);
    expect(s.posted.slice(posted).filter((m) => m.t === 'state-done' || m.t === 'states')).toEqual([]);
    await s.host.handle({ t: 'state', action: 'undo' });
    expect(s.emulator.frames).toBe(15); // la carga se podía deshacer todavía
  });

  test('si no se puede leer el hueco, avisa con el motivo', async () => {
    const s = await started(setup());
    s.storage.get = async () => {
      throw new Error('archivo bloqueado');
    };
    await s.host.handle({ t: 'state', action: 'load', slot: 2 });
    expect(done(s.posted).at(-1)).toMatchObject({ ok: false, text: expect.stringMatching(/No se pudo leer el estado 2.*archivo bloqueado/) });
  });

  test('si el emulador no acepta volver atrás, avisa y se puede intentar otra vez', async () => {
    const s = await started(setup());
    await framesFor(s, 10);
    await s.host.handle({ t: 'state', action: 'save', slot: 1 });
    await framesFor(s, 5);
    await s.host.handle({ t: 'state', action: 'load', slot: 1 });
    s.emulator.rejectsNextState = true;
    await s.host.handle({ t: 'state', action: 'undo' });
    expect(done(s.posted).at(-1)).toMatchObject({ ok: false, text: expect.stringMatching(/No se pudo deshacer la carga/) });
    s.advance(17);
    expect(s.emulator.frames).toBe(11); // el juego sigue en marcha
    await s.host.handle({ t: 'state', action: 'undo' });
    expect(s.emulator.frames).toBe(15);
  });

  test('tras cargar, el juego sigue desde ahí sin recuperar el tiempo que tardó la carga', async () => {
    const s = await started(setup());
    await framesFor(s, 10);
    await s.host.handle({ t: 'state', action: 'save', slot: 1 });
    const realGet = s.storage.get.bind(s.storage);
    s.storage.get = async (key) => {
      s.pass(300); // leer el estado tarda
      return realGet(key);
    };
    await s.host.handle({ t: 'state', action: 'load', slot: 1 });
    const before = s.emulator.frames;
    s.advance(17);
    expect(s.emulator.frames - before).toBe(1);
  });

  test('al cerrar, espera a que termine de escribirse un estado', async () => {
    const s = await started(setup());
    let release: () => void = () => {};
    const realPut = s.storage.put.bind(s.storage);
    s.storage.put = async (key, d) => {
      await new Promise<void>((r) => (release = r));
      return realPut(key, d);
    };
    void s.host.handle({ t: 'state', action: 'save', slot: 1 });
    await yieldTurn();
    const stopping = s.host.stop();
    await yieldTurn();
    expect(s.posted.some((m) => m.t === 'stopped')).toBe(false);
    release();
    await stopping;
    expect(s.storage.data.has(slotKey(1))).toBe(true);
    expect(s.posted.at(-1)).toEqual({ t: 'stopped' });
  });

  test('las órdenes van de una en una: cargar justo después de guardar encuentra el estado', async () => {
    const s = await started(setup());
    await framesFor(s, 10);
    let release: () => void = () => {};
    const realPut = s.storage.put.bind(s.storage);
    s.storage.put = async (key, d) => {
      await new Promise<void>((r) => (release = r));
      return realPut(key, d);
    };
    const saving = s.host.handle({ t: 'state', action: 'save', slot: 1 });
    await yieldTurn(); // el estado se toma al recibir la orden; su escritura se queda esperando
    await framesFor(s, 5);
    const loading = s.host.handle({ t: 'state', action: 'load', slot: 1 });
    await yieldTurn();
    release();
    await Promise.all([saving, loading]);
    expect(s.emulator.frames).toBe(10);
  });
});

describe('EngineHost: cargar un estado no escribe el .sav hasta que el juego guarde', () => {
  /** Estado en T0; el juego guarda en T1 y se escribe el .sav; luego se carga el estado de T0. */
  const loadedAfterSaving = async () => {
    const s = setup();
    s.storage.data.set(SAV, new Uint8Array(8));
    await started(s);
    await s.host.handle({ t: 'state', action: 'save', slot: 1 });
    s.emulator.save[0] = 1; // el juego guarda (T1)
    await fiveSeconds(s);
    expect(s.storage.data.get(SAV)?.[0]).toBe(1);
    await s.host.handle({ t: 'state', action: 'load', slot: 1 });
    expect(s.emulator.save[0]).toBe(0); // el emulador lleva la memoria de guardado del estado
    s.storage.puts.length = 0;
    return s;
  };

  test('tras cargar, ni el guardado periódico ni el de cerrar escriben el .sav', async () => {
    const s = await loadedAfterSaving();
    await fiveSeconds(s);
    await fiveSeconds(s);
    await s.host.stop();
    expect(s.storage.puts).toEqual([]);
    expect(s.storage.data.get(SAV)?.[0]).toBe(1);
  });

  test('cuando el juego guarda después de cargar, se escribe el .sav y antes se copia el que había', async () => {
    const s = await loadedAfterSaving();
    s.emulator.save[1] = 9; // el juego guarda sobre la partida del estado
    await fiveSeconds(s);
    expect(s.storage.puts).toEqual([AFTER_STATE_BAK, SAV]);
    expect(s.storage.data.get(AFTER_STATE_BAK)).toEqual(Uint8Array.of(1, 0, 0, 0, 0, 0, 0, 0));
    expect(s.storage.data.get(SAV)).toEqual(Uint8Array.of(0, 9, 0, 0, 0, 0, 0, 0));
  });

  test('la copia es solo antes de la primera escritura tras la carga', async () => {
    const s = await loadedAfterSaving();
    s.emulator.save[1] = 9;
    await fiveSeconds(s);
    s.emulator.save[1] = 10;
    await fiveSeconds(s);
    expect(s.storage.puts).toEqual([AFTER_STATE_BAK, SAV, SAV]);
  });

  test('si la copia falla, el .sav no se toca', async () => {
    const s = await loadedAfterSaving();
    const realPut = s.storage.put.bind(s.storage);
    s.storage.put = async (key, d) => {
      if (key === AFTER_STATE_BAK) throw new Error('disco lleno');
      return realPut(key, d);
    };
    s.emulator.save[1] = 9;
    await fiveSeconds(s);
    expect(s.storage.data.get(SAV)?.[0]).toBe(1);
    expect(s.posted.some((m) => m.t === 'error' && m.saving && /copia de seguridad/.test(m.message))).toBe(true);
  });

  test('deshacer la carga tampoco escribe el .sav', async () => {
    const s = await loadedAfterSaving();
    await s.host.handle({ t: 'state', action: 'undo' });
    expect(s.emulator.save[0]).toBe(1);
    await fiveSeconds(s);
    await s.host.stop();
    expect(s.storage.puts).toEqual([]);
  });

  test('lo que el juego acaba de guardar se escribe antes de cargar: no se pierde', async () => {
    const s = setup();
    s.storage.data.set(SAV, new Uint8Array(8));
    await started(s);
    await s.host.handle({ t: 'state', action: 'save', slot: 1 });
    s.emulator.save[0] = 1; // el juego guarda, y aún no han pasado 5 s
    await framesFor(s, 60);
    await s.host.handle({ t: 'state', action: 'load', slot: 1 });
    expect(s.storage.data.get(SAV)?.[0]).toBe(1);
    await fiveSeconds(s);
    await s.host.stop();
    expect(s.storage.data.get(SAV)?.[0]).toBe(1);
  });

  test('lo mismo al deshacer: lo guardado en la partida del estado se escribe antes', async () => {
    const s = await loadedAfterSaving();
    s.emulator.save[2] = 7; // el juego guarda sobre la partida del estado, y enseguida se deshace la carga
    await framesFor(s, 60);
    await s.host.handle({ t: 'state', action: 'undo' });
    expect(s.storage.data.get(SAV)?.[2]).toBe(7);
  });

  test('mientras se escribe lo que el juego acaba de guardar, el juego se para: no puede volver a guardar a medias', async () => {
    const s = setup();
    await started(s);
    await framesFor(s, 10);
    await s.host.handle({ t: 'state', action: 'save', slot: 1 });
    let release: () => void = () => {};
    const realPut = s.storage.put.bind(s.storage);
    s.storage.put = async (key, d) => {
      if (key === SAV) await new Promise<void>((r) => (release = r));
      return realPut(key, d);
    };
    s.emulator.save[0] = 1;
    await framesFor(s, 5);
    const loading = s.host.handle({ t: 'state', action: 'load', slot: 1 });
    await yieldTurn();
    const waiting = s.emulator.frames;
    for (let i = 0; i < 30; i++) s.advance(17); // la ventana sigue pidiendo fotogramas
    expect(s.emulator.frames).toBe(waiting);
    release();
    await loading;
    expect(s.emulator.frames).toBe(10);
    expect(s.storage.data.get(SAV)?.[0]).toBe(1);
  });

  test('si la ventana estaba atascada al cargar, el juego no se queda parado cuando vuelve', async () => {
    const s = await started(setup());
    let at = 5000; // el reloj de la ventana no es el del motor
    const refresh = () => s.host.handle({ t: 'refresh', at });
    await refresh();
    await s.host.handle({ t: 'state', action: 'save', slot: 1 });
    /** La ventana no refresca: el ritmo lo lleva el bucle de repuesto, con un turno cada 4 ms. */
    const stuck = (ms: number) => {
      for (let i = 0; i < ms; i += 4) s.advance(4);
      at += ms;
    };
    stuck(100);
    let release: () => void = () => {};
    const realPut = s.storage.put.bind(s.storage);
    s.storage.put = async (key, d) => {
      if (key === SAV) await new Promise<void>((r) => (release = r));
      return realPut(key, d);
    };
    s.emulator.save[0] = 1;
    const loading = s.host.handle({ t: 'state', action: 'load', slot: 1 });
    await yieldTurn();
    stuck(100);
    release();
    await loading;
    const before = s.emulator.frames;
    for (let i = 0; i < 60; i++) {
      s.pass(1000 / 60);
      at += 1000 / 60;
      await refresh();
    }
    expect(s.emulator.frames - before).toBeGreaterThanOrEqual(59);
    expect(s.emulator.frames - before).toBeLessThanOrEqual(61);
  });

  test('si no se puede escribir lo que el juego acaba de guardar, no se carga', async () => {
    const s = setup();
    await started(s);
    await framesFor(s, 10);
    await s.host.handle({ t: 'state', action: 'save', slot: 1 });
    s.storage.put = async () => {
      throw new Error('disco lleno');
    };
    s.emulator.save[0] = 1;
    await framesFor(s, 5);
    await s.host.handle({ t: 'state', action: 'load', slot: 1 });
    expect(s.emulator.frames).toBe(15);
    expect(s.emulator.save[0]).toBe(1);
    expect(done(s.posted).at(-1)).toMatchObject({ ok: false, text: expect.stringMatching(/disco lleno/) });
    s.advance(17);
    expect(s.emulator.frames).toBe(16); // el juego sigue en marcha
    expect(s.posted.filter((m) => m.t === 'states' && m.canUndo)).toEqual([]);
  });

  test('si se para el motor mientras la carga espera a un guardado, no carga', async () => {
    const s = setup();
    await started(s);
    await framesFor(s, 10);
    await s.host.handle({ t: 'state', action: 'save', slot: 1 });
    let release: () => void = () => {};
    const realPut = s.storage.put.bind(s.storage);
    s.storage.put = async (key, d) => {
      if (key === SAV) await new Promise<void>((r) => (release = r));
      return realPut(key, d);
    };
    s.emulator.save[0] = 1;
    await framesFor(s, 5);
    const loading = s.host.handle({ t: 'state', action: 'load', slot: 1 });
    await yieldTurn();
    const stopping = s.host.stop();
    release();
    await Promise.all([loading, stopping]);
    expect(s.emulator.frames).toBe(15);
  });

  test('cargar espera a que termine un guardado del .sav en curso', async () => {
    const s = setup();
    await started(s);
    await s.host.handle({ t: 'state', action: 'save', slot: 1 });
    let release: () => void = () => {};
    const realPut = s.storage.put.bind(s.storage);
    s.storage.put = async (key, d) => {
      if (key === SAV) await new Promise<void>((r) => (release = r));
      return realPut(key, d);
    };
    s.emulator.save[0] = 1;
    await fiveSeconds(s); // empieza a escribirse el .sav (lento)
    const loading = s.host.handle({ t: 'state', action: 'load', slot: 1 });
    await yieldTurn();
    expect(s.emulator.save[0]).toBe(1); // aún no ha cargado
    release();
    await loading;
    expect(s.emulator.save[0]).toBe(0);
    expect(s.storage.data.get(SAV)?.[0]).toBe(1);
  });
});

test.each(['challenged', 'joining', 'fighting'] as DuoPhase[])('no se puede cambiar de juego durante %s', async (phase) => {
  const duel = { phase: () => phase } as DuoBattle;
  const feature: FeaturePlugin = {
    kind: 'feature',
    id: 'combate',
    name: 'Combate',
    requires: [],
    activate: (ctx) => ctx.capabilities.provide(DUO_BATTLE, duel, 'engine'),
  };
  const s = await started(setup({ features: [feature] }));
  await expect(s.host.stop(true)).rejects.toThrow(/combate en pareja/);
  expect(s.emulator.unloaded).toBe(false);
  await framesFor(s, 2);
});
test('el fallo de escritura al cambiar deja el juego abierto y permite reintentar', async () => {
  const s = await started(setup());
  s.emulator.save[0] = 42;
  const put = s.storage.put.bind(s.storage);
  s.storage.put = async () => {
    throw Error('disco lleno');
  };
  await expect(s.host.stop(true)).rejects.toThrow(/disco lleno/);
  expect(s.emulator.unloaded).toBe(false);
  s.advance(20);
  expect(s.emulator.frames).toBeGreaterThan(0);
  s.storage.put = put;
  await s.host.stop(true);
  expect(s.storage.data.get(SAV)?.[0]).toBe(42);
  expect(s.emulator.unloaded).toBe(true);
});
