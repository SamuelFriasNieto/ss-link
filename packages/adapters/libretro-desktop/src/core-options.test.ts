import koffi from 'koffi';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { CoreOptions, CoreVariable } from './core-options';
import { MELONDS } from './core-profiles';
import { LibretroCore } from './libretro';

const DLL = join(__dirname, '..', '..', '..', '..', 'cores', MELONDS.file);

const cString = (s: string) => {
  const bytes = Buffer.from(`${s}\0`, 'utf8');
  const mem = koffi.alloc('uint8_t', bytes.length);
  koffi.encode(mem, koffi.array('uint8_t', bytes.length), bytes);
  return mem;
};

/** Lo que el núcleo pasa con SET_VARIABLES: una lista de { clave, descripción } terminada en una clave nula. */
function announcement(entries: [string, string][]) {
  const size = koffi.sizeof(CoreVariable);
  const mem = koffi.alloc(CoreVariable, entries.length + 1);
  entries.forEach(([key, value], i) => koffi.encode(mem, i * size, CoreVariable, { key: cString(key), value: cString(value) }));
  koffi.encode(mem, entries.length * size, CoreVariable, { key: null, value: null });
  return mem;
}

/** Lo que pasa con GET_VARIABLE: la clave que quiere, y un hueco para el valor. */
function question(key: string) {
  const mem = koffi.alloc(CoreVariable, 1);
  koffi.encode(mem, CoreVariable, { key: cString(key), value: null });
  return mem;
}

const answer = (mem: unknown) => {
  const { value } = koffi.decode(mem, CoreVariable) as { value: unknown };
  return value ? koffi.decode(value, 'char', -1) : null;
};

describe('CoreOptions', () => {
  test('acepta las opciones que anuncia el núcleo y apunta cuáles son', () => {
    const options = new CoreOptions();
    expect(
      options.announce(
        announcement([
          ['uno', 'Uno; a|b'],
          ['dos', 'Dos; c|d'],
        ]),
      ),
    ).toBe(true);
    expect(options.known).toEqual(['uno', 'dos']);
  });

  test('responde con el valor elegido', () => {
    const options = new CoreOptions({ uno: 'b' });
    const q = question('uno');
    expect(options.answer(q)).toBe(true);
    expect(answer(q)).toBe('b');
  });

  test('de las que no se han elegido no dice nada: el núcleo usa su valor por defecto', () => {
    const options = new CoreOptions({ uno: 'b' });
    const q = question('dos');
    expect(options.answer(q)).toBe(false);
    expect(answer(q)).toBeNull();
  });

  test('sin datos no falla', () => {
    const options = new CoreOptions({ uno: 'b' });
    expect(options.announce(null)).toBe(false);
    expect(options.answer(null)).toBe(false);
  });
});

// Si el núcleo no puede anunciar sus opciones, arranca sin JIT y el juego va a menos de la mitad de velocidad.
test.skipIf(!existsSync(DLL))('el núcleo real consigue anunciar sus opciones, entre ellas el JIT', () => {
  const tmp = mkdtempSync(join(tmpdir(), 'sslink-options-'));
  try {
    const core = new LibretroCore(DLL, { system: tmp, save: tmp }, { video: () => {}, audio: () => {}, input: () => 0 });
    // Las anuncia al cargar un juego, antes de mirar la ROM: una que no vale basta.
    expect(() => core.loadGame('vacia.nds', new Uint8Array(0x200))).toThrow(/no pudo cargar la ROM/);
    expect(core.options.known).toContain('melonds_jit_enable');
    core.unload();
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});
