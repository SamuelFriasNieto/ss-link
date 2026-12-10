import { describe, expect, test } from 'vitest';
import { RomAccess } from '../../src/main/rom-access';

function setup(opts: { last?: string; chosen?: string | null; files?: string[]; rememberFails?: boolean } = {}) {
  const files = new Set(opts.files ?? ['C:/roms/elegida.nds', 'C:/roms/ultima.nds', 'C:/roms/arg.nds', 'C:/otra/cosa.nds']);
  const loaded: string[] = [];
  const remembered: string[] = [];
  const dialogStarts: (string | undefined)[] = [];
  const roms = new RomAccess({
    choose: async (last) => (dialogStarts.push(last), opts.chosen === undefined ? 'C:/roms/elegida.nds' : opts.chosen),
    lastRom: () => opts.last,
    rememberLastRom: (p) => {
      if (opts.rememberFails) throw new Error('disco lleno');
      remembered.push(p);
    },
    exists: (p) => files.has(p),
    load: async (p) => void loaded.push(p),
  });
  return { roms, loaded, remembered, dialogStarts, files };
}

describe('RomAccess: la ventana solo puede cargar ROMs que haya elegido la app', () => {
  test('una ruta que no ha entregado la app se rechaza aunque exista, y no se carga', async () => {
    const { roms, loaded } = setup();
    await expect(roms.load('C:/otra/cosa.nds')).rejects.toThrow(/Cargar ROM/);
    expect(loaded).toEqual([]);
  });

  test('lo que no es una ruta se rechaza', async () => {
    const { roms, loaded } = setup();
    await expect(roms.load(42)).rejects.toThrow();
    await expect(roms.load(undefined)).rejects.toThrow();
    expect(loaded).toEqual([]);
  });

  test('la ROM elegida en el diálogo se puede cargar y queda como última ROM', async () => {
    const { roms, loaded, remembered, dialogStarts } = setup({ last: 'C:/roms/ultima.nds' });
    expect(await roms.pick()).toBe('C:/roms/elegida.nds');
    expect(dialogStarts).toEqual(['C:/roms/ultima.nds']);
    expect(remembered).toEqual(['C:/roms/elegida.nds']);
    await roms.load('C:/roms/elegida.nds');
    expect(loaded).toEqual(['C:/roms/elegida.nds']);
  });

  test('cancelar el diálogo no autoriza nada ni cambia la última ROM', async () => {
    const { roms, remembered, loaded } = setup({ chosen: null });
    expect(await roms.pick()).toBeNull();
    expect(remembered).toEqual([]);
    await expect(roms.load('C:/roms/elegida.nds')).rejects.toThrow(/Cargar ROM/);
    expect(loaded).toEqual([]);
  });

  test('si no se puede recordar la última ROM (p. ej. disco lleno), la elegida se carga igualmente', async () => {
    const { roms, loaded } = setup({ rememberFails: true });
    expect(await roms.pick()).toBe('C:/roms/elegida.nds');
    await roms.load('C:/roms/elegida.nds');
    expect(loaded).toEqual(['C:/roms/elegida.nds']);
  });

  test('la última ROM se ofrece si existe y entonces se puede cargar', async () => {
    const { roms, loaded } = setup({ last: 'C:/roms/ultima.nds' });
    expect(roms.last()).toBe('C:/roms/ultima.nds');
    await roms.load('C:/roms/ultima.nds');
    expect(loaded).toEqual(['C:/roms/ultima.nds']);
  });

  test('una última ROM que ya no existe no se ofrece ni se puede cargar', async () => {
    const { roms, loaded } = setup({ last: 'C:/roms/borrada.nds' });
    expect(roms.last()).toBeNull();
    await expect(roms.load('C:/roms/borrada.nds')).rejects.toThrow();
    expect(loaded).toEqual([]);
  });

  test('la ROM que se pasa al arrancar (--rom) se puede cargar', async () => {
    const { roms, loaded } = setup();
    expect(roms.allow('C:/roms/arg.nds')).toBe('C:/roms/arg.nds');
    await roms.load('C:/roms/arg.nds');
    expect(loaded).toEqual(['C:/roms/arg.nds']);
  });

  test('una ROM entregada que después desaparece se rechaza', async () => {
    const { roms, loaded, files } = setup();
    await roms.pick();
    files.delete('C:/roms/elegida.nds');
    await expect(roms.load('C:/roms/elegida.nds')).rejects.toThrow(/no existe/);
    expect(loaded).toEqual([]);
  });
});
