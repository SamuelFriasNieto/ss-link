import { expect, test } from 'vitest';
import { SaveFiles, type SaveFilesDeps } from '../../src/main/save-files';

const bytes = new Uint8Array([1, 2, 3]);
function setup(over: Partial<SaveFilesDeps> = {}) {
  const written: [string, Uint8Array][] = [];
  const asked: string[] = [];
  let reads = 0;
  const files = new SaveFiles({
    askWhere: async (name) => (asked.push(name), 'D:/copia.sav'),
    askWhich: async () => 'D:/otra/partida.sav',
    size: async () => bytes.length,
    read: async () => (reads++, bytes),
    write: async (path, data) => void written.push([path, data]),
    playing: () => 'Platino',
    backups: 'C:/datos/saves',
    tooBig: () => 'no es una partida',
    ...over,
  });
  return { files, written, asked, reads: () => reads };
}

test('exportar propone el nombre de la partida y escribe donde diga el jugador; si lo cancela, nada', async () => {
  const s = setup();
  expect(await s.files.store(bytes)).toBe(true);
  expect([s.asked, s.written]).toEqual([['Platino.sav'], [['D:/copia.sav', bytes]]]);
  const cancelled = setup({ askWhere: async () => null });
  expect(await cancelled.files.store(bytes)).toBe(false);
  expect(cancelled.written).toEqual([]);
});

test('solo se escriben bytes', async () => {
  const s = setup();
  await expect(s.files.store('hola')).rejects.toThrow('no es una partida');
  expect([s.asked, s.written]).toEqual([[], []]);
});

test('importar da los bytes, el nombre sin su carpeta y dónde irá la copia', async () => {
  expect(await setup().files.pick()).toEqual({ data: bytes, name: 'partida.sav', backups: 'C:/datos/saves' });
  expect(await setup({ askWhich: async () => null }).files.pick()).toBeNull();
});

test('un archivo enorme ni se lee', async () => {
  const s = setup({ size: async () => 2 ** 31 });
  await expect(s.files.pick()).rejects.toThrow('no es una partida');
  expect(s.reads()).toBe(0);
});
