import { describe, expect, test } from 'vitest';
import { RomAccess } from '../../src/main/rom-access';

function setup(opts: { files?: string[]; rememberFails?: boolean } = {}) {
  const files = new Set(opts.files ?? ['C:/roms/elegida.nds', 'C:/roms/ultima.nds', 'C:/roms/arg.nds', 'C:/otra/cosa.nds']);
  const loaded: string[] = [];
  const remembered: string[] = [];
  const roms = new RomAccess({
    locale: () => 'es',
    rememberLastRom: (p) => {
      if (opts.rememberFails) throw new Error('disco lleno');
      remembered.push(p);
    },
    exists: (p) => files.has(p),
    load: async (p) => (loaded.push(p), 'rom-1'),
  });
  return { roms, loaded, remembered, files };
}

describe('RomAccess: la ventana solo puede cargar ROMs que haya elegido la app', () => {
  test('una ruta que no ha entregado la app se rechaza aunque exista, y no se carga', async () => {
    const { roms, loaded } = setup();
    await expect(roms.load('C:/otra/cosa.nds')).rejects.toThrow(/portada/);
    expect(loaded).toEqual([]);
  });

  test('lo que no es una ruta se rechaza', async () => {
    const { roms, loaded } = setup();
    await expect(roms.load(42)).rejects.toThrow();
    await expect(roms.load(undefined)).rejects.toThrow();
    expect(loaded).toEqual([]);
  });

  test('si no se puede recordar la última ROM (p. ej. disco lleno), la elegida se carga igualmente', async () => {
    const { roms, loaded } = setup({ rememberFails: true });
    roms.allow('C:/roms/elegida.nds');
    await roms.load('C:/roms/elegida.nds');
    expect(loaded).toEqual(['C:/roms/elegida.nds']);
  });

  test('la ROM que se pasa al arrancar (--rom) se puede cargar', async () => {
    const { roms, loaded } = setup();
    expect(roms.allow('C:/roms/arg.nds')).toBe('C:/roms/arg.nds');
    await roms.load('C:/roms/arg.nds');
    expect(loaded).toEqual(['C:/roms/arg.nds']);
  });

  test('una ROM entregada que después desaparece se rechaza', async () => {
    const { roms, loaded, files } = setup();
    roms.allow('C:/roms/elegida.nds');
    files.delete('C:/roms/elegida.nds');
    await expect(roms.load('C:/roms/elegida.nds')).rejects.toThrow(/no existe/);
    expect(loaded).toEqual([]);
  });
});

test('una autorización del selector sirve para una sola carga y recuerda la ruta', async () => {
  const { roms, remembered } = setup();
  const path = roms.allow('C:/roms/elegida.nds');
  expect(await roms.load(path)).toBe('rom-1');
  expect(remembered).toEqual([path]);
  await expect(roms.load(path)).rejects.toThrow();
});
