import { execFileSync } from 'node:child_process';
import { describe, expect, test, vi } from 'vitest';
import { oneSetPerCore, separateCoreThreads } from './cpu-placement';

/** La lista que da Windows: una entrada de 32 bytes por procesador lógico. `extra`: bytes de más que traería una versión futura. */
function cpuSets(list: { id: number; group?: number; core: number; type?: number }[], extra = 0): Buffer {
  return Buffer.concat(
    list.map(({ id, group = 0, core, type = 0 }) => {
      const entry = Buffer.alloc(32 + extra);
      entry.writeUInt32LE(entry.length, 0);
      entry.writeUInt32LE(type, 4);
      entry.writeUInt32LE(id, 8);
      entry.writeUInt16LE(group, 12);
      entry[15] = core;
      return entry;
    }),
  );
}

describe('oneSetPerCore: un procesador lógico de cada núcleo físico', () => {
  test('de cada pareja, el primero', () => {
    expect(
      oneSetPerCore(
        cpuSets([
          { id: 256, core: 0 },
          { id: 257, core: 0 },
          { id: 258, core: 2 },
          { id: 259, core: 2 },
        ]),
      ),
    ).toEqual([256, 258]);
  });

  test('en un PC sin parejas no hay nada que separar', () => {
    expect(
      oneSetPerCore(
        cpuSets([
          { id: 256, core: 0 },
          { id: 257, core: 1 },
        ]),
      ),
    ).toBeNull();
  });

  test('con un solo núcleo, tampoco', () => {
    expect(
      oneSetPerCore(
        cpuSets([
          { id: 256, core: 0 },
          { id: 257, core: 0 },
        ]),
      ),
    ).toBeNull();
  });

  test('unos núcleos con pareja y otros sin ella (procesadores con núcleos de bajo consumo)', () => {
    expect(
      oneSetPerCore(
        cpuSets([
          { id: 1, core: 0 },
          { id: 2, core: 0 },
          { id: 3, core: 2 },
          { id: 4, core: 3 },
        ]),
      ),
    ).toEqual([1, 3, 4]);
  });

  test('el mismo número de núcleo en otro grupo es otro núcleo', () => {
    expect(
      oneSetPerCore(
        cpuSets([
          { id: 1, core: 0 },
          { id: 2, core: 0 },
          { id: 3, core: 0, group: 1 },
        ]),
      ),
    ).toEqual([1, 3]);
  });

  test('entradas más largas o de otro tipo: se leen las que se conocen', () => {
    expect(
      oneSetPerCore(
        cpuSets(
          [
            { id: 1, core: 0 },
            { id: 9, core: 7, type: 5 },
            { id: 2, core: 0 },
            { id: 3, core: 1 },
          ],
          8,
        ),
      ),
    ).toEqual([1, 3]);
  });

  test.each([[Buffer.alloc(0)], [Buffer.alloc(32)], [cpuSets([{ id: 1, core: 0 }]).subarray(0, 20)]])(
    'una lista que no se entiende no cuelga ni inventa',
    (raw) => {
      expect(oneSetPerCore(raw)).toBeNull();
    },
  );
});

// En un proceso aparte: es un ajuste de todo el proceso, y aquí corren más tests.
test.skipIf(process.platform !== 'win32')(
  'en este PC, o separa los hilos en todos los núcleos físicos, o no había nada que separar',
  () => {
    const physical = Number(
      execFileSync('powershell', ['-NoProfile', '-Command', '(Get-CimInstance Win32_Processor | Measure-Object NumberOfCores -Sum).Sum'], { encoding: 'utf8' }),
    );
    const logical = Number(
      execFileSync('powershell', ['-NoProfile', '-Command', '(Get-CimInstance Win32_Processor | Measure-Object NumberOfLogicalProcessors -Sum).Sum'], {
        encoding: 'utf8',
      }),
    );
    const out = execFileSync(
      process.execPath,
      ['-e', `require('tsx/cjs'); console.log(require(${JSON.stringify(require.resolve('./cpu-placement.ts'))}).separateCoreThreads())`],
      { cwd: __dirname, encoding: 'utf8' },
    );
    expect(Number(out)).toBe(physical > 1 && logical > physical ? physical : 0);
  },
  30000,
);

test('si Windows no lo permite, el juego arranca igual', () => {
  expect(
    separateCoreThreads(() => {
      throw new Error('no existe esa función');
    }),
  ).toBe(0);
});

// Un error aquí acabaría en los informes de fallos (ADR 0079), uno por cada juego que se abre.
test.skipIf(process.platform === 'win32')('fuera de Windows no hay nada que separar, y no es un fallo', () => {
  const failed = vi.spyOn(console, 'error').mockImplementation(() => {});
  try {
    expect(separateCoreThreads()).toBe(0);
    expect(failed).not.toHaveBeenCalled();
  } finally {
    failed.mockRestore();
  }
});
