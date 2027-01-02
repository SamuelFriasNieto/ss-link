// Exportar e importar la partida guardada (ADR 0081).
import { type EnginePlugin, SAVE_CHECK, STATE_LOCK } from '@ss-link/core';
import { gen4Engine } from '@ss-link/engine-pokemon-gen4';
import { DUO_BATTLE } from '@ss-link/family-pokemon';
import { expect, test, vi } from 'vitest';
import { PATH, setup } from './fakes';

const SAV = 'saves/juego.sav';
const mine = new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]);
const other = new Uint8Array([9, 9, 9, 9, 9, 9, 9, 9]);

/** `accepts`: lo que dice el motor del archivo; sin él, un juego sin motor. */
async function start({
  accepts = (() => true) as ((save: Uint8Array) => boolean) | null,
  saved = mine as Uint8Array | null,
  duo = 'none',
  locked = false,
} = {}) {
  const engine: EnginePlugin = {
    ...gen4Engine,
    activate(ctx) {
      const provided = [ctx.capabilities.provide(DUO_BATTLE, { phase: () => duo } as never, 'engine')];
      if (locked) provided.push(ctx.capabilities.provide(STATE_LOCK, { locked }, 'engine'));
      if (accepts) provided.push(ctx.capabilities.provide(SAVE_CHECK, { accepts }, 'engine'));
      return { dispose: () => provided.forEach((p) => p.dispose()) };
    },
  };
  const s = setup({ engines: [engine] });
  if (saved) s.storage.data.set(SAV, saved);
  await s.host.handle({ t: 'load', romPath: PATH });
  s.advance(100);
  const answers = () => s.posted.filter((m) => m.t.startsWith('save-'));
  const backups = () => s.storage.puts.filter((k) => k.includes('antes-de-importar'));
  return {
    ...s,
    answers,
    backups,
    exportSave: () => s.host.handle({ t: 'save-file', action: 'export' }),
    check: (data: Uint8Array) => s.host.handle({ t: 'save-file', action: 'check', data }),
    importSave: () => s.host.handle({ t: 'save-file', action: 'import' }),
  };
}
const failed = (text: string) => ({ t: 'save-failed', text: expect.stringContaining(text) as string });

test('exporta lo último que se ha guardado en el juego, aunque aún no se haya escrito', async () => {
  const s = await start();
  s.emulator.save.fill(7);
  await s.exportSave();
  expect(s.answers()).toEqual([{ t: 'save-exported', data: new Uint8Array(8).fill(7) }]);
  expect(s.storage.data.get(SAV)).toEqual(new Uint8Array(8).fill(7));
});

test('sin haber guardado nunca no hay nada que exportar', async () => {
  const s = await start({ saved: null });
  await s.exportSave();
  expect(s.answers()).toEqual([failed('no has guardado')]);
});

test('comprobar un archivo no toca nada, e importarlo copia la partida, la cambia y para el juego', async () => {
  const s = await start();
  await s.check(other);
  expect(s.answers()).toEqual([{ t: 'save-checked', known: true }]);
  expect(s.storage.puts).toEqual([]);
  s.emulator.save.fill(7); // guardado en el juego mientras se decide: también va en la copia
  await s.importSave();
  expect(s.answers().at(-1)).toEqual({ t: 'save-imported' });
  expect(s.storage.data.get(SAV)).toEqual(other);
  expect(s.backups()).toHaveLength(1);
  expect(s.storage.data.get(s.backups()[0])).toEqual(new Uint8Array(8).fill(7));

  const { frames } = s.emulator;
  s.emulator.save.fill(3);
  s.advance(6000);
  expect(s.emulator.frames).toBe(frames);
  await s.host.handle({ t: 'stop', changing: true });
  expect(s.storage.data.get(SAV)).toEqual(other);
});

test('sin partida anterior se importa sin copia', async () => {
  const s = await start({ saved: null });
  await s.check(other);
  await s.importSave();
  expect(s.storage.puts).toEqual([SAV]);
});

test('una de otro tamaño, o que el motor no reconoce, se rechaza, y entonces no hay nada que importar', async () => {
  const s = await start({ accepts: (save) => save[0] === 9 });
  await s.check(new Uint8Array(4).fill(9));
  await s.check(new Uint8Array(8));
  await s.importSave();
  expect(s.answers()).toEqual([failed('no es de este juego'), failed('no es de este juego'), failed('Elige otra vez')]);
  expect(s.storage.puts).toEqual([]);
});

test('un archivo rechazado olvida el que se había aceptado antes', async () => {
  const s = await start();
  await s.check(other);
  await s.check(new Uint8Array(4));
  await s.importSave();
  expect(s.storage.puts).toEqual([]);
});

test('en un juego sin motor solo se mira el tamaño, y lo dice', async () => {
  const s = await start({ accepts: null });
  await s.check(other);
  await s.check(new Uint8Array(4));
  expect(s.answers()).toEqual([{ t: 'save-checked', known: false }, failed('no es de este juego')]);
});

test('en la 3DS no se sabe el tamaño hasta que hay partida: decide el motor, y sin él no se puede', async () => {
  const known = await start({ saved: null });
  known.emulator.saveRam = () => null as never;
  await known.check(new Uint8Array(20));
  expect(known.answers()).toEqual([{ t: 'save-checked', known: true }]);
  const unknown = await start({ saved: null, accepts: null });
  unknown.emulator.saveRam = () => null as never;
  await unknown.check(new Uint8Array(20));
  expect(unknown.answers()).toEqual([failed('guarda una vez dentro del juego')]);
});

test('en un combate en pareja no se importa', async () => {
  const s = await start({ duo: 'fighting' });
  await s.check(other);
  await s.importSave();
  expect(s.answers()).toEqual([failed('combate en pareja'), failed('combate en pareja')]);
  expect(s.storage.puts).toEqual([]);
});

test.each(['la copia', 'la partida'])('si no se puede escribir %s, lo dice, el juego sigue y se puede volver a pedir', async (which) => {
  const s = await start();
  const put = s.storage.put.bind(s.storage);
  s.storage.put = async (key, data) => {
    if ((key === SAV) === (which === 'la partida')) throw new Error('disco lleno');
    return put(key, data);
  };
  vi.spyOn(console, 'error').mockImplementation(() => {});
  await s.check(other);
  await s.importSave();
  expect(s.answers().at(-1)).toEqual(failed('disco lleno'));
  expect(s.storage.data.get(SAV)).toEqual(mine);
  const { frames } = s.emulator;
  s.advance(100);
  expect(s.emulator.frames).toBeGreaterThan(frames);
  s.storage.put = put;
  await s.importSave();
  expect(s.storage.data.get(SAV)).toEqual(other);
  vi.restoreAllMocks();
});

test('una segunda orden seguida no hace otra copia', async () => {
  const s = await start();
  await s.check(other);
  await Promise.all([s.importSave(), s.importSave()]);
  expect(s.backups()).toHaveLength(1);
});

test('lo que manda la ventana se valida: ni una acción desconocida ni algo que no son bytes', async () => {
  const s = await start();
  await s.host.handle({ t: 'save-file', action: 'delete' } as never);
  await s.host.handle({ t: 'save-file', action: 'check', data: 'x' } as never);
  expect(s.answers()).toEqual([]);
});

test('con el candado puesto no se exporta ni se importa (ADR 0082)', async () => {
  const s = await start({ locked: true });
  await s.exportSave();
  await s.check(other);
  await s.importSave();
  expect(s.answers()).toEqual([failed('Espera a que acabe'), failed('Espera a que acabe'), failed('Espera a que acabe')]);
  expect(s.storage.puts).toEqual([]);
});
