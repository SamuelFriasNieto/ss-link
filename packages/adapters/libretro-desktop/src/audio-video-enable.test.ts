// GET_AUDIO_VIDEO_ENABLE (ADR 0032): el núcleo pregunta antes de cada fotograma si se quiere su imagen. El núcleo propio
// (`-sslink`) deja de dibujar el 2D cuando no; el oficial no pregunta. En su propio archivo: un proceso, una ROM.
import koffi from 'koffi';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, expect, test, vi } from 'vitest';
import { MELONDS } from './core-profiles';
import { LibretroCore } from './libretro';
import { AUDIO_VIDEO, ENV } from './libretro-types';
import { idleRom } from './test-rom';

const DLL = join(__dirname, '..', '..', '..', '..', 'cores', MELONDS.file);
const EXPERIMENTAL = 0x10000;
const { VIDEO, AUDIO } = AUDIO_VIDEO;

/** Lo que el núcleo leería si preguntara ahora: la respuesta, o null si no la hay. */
function ask(core: LibretroCore): number | null {
  const answer = koffi.alloc('int', 1);
  try {
    koffi.encode(answer, 'int', -1);
    const ok = (core as any).environment(ENV.GET_AUDIO_VIDEO_ENABLE | EXPERIMENTAL, answer);
    return ok ? (koffi.decode(answer, 'int') as number) : null;
  } finally {
    koffi.free(answer);
  }
}

const dir = mkdtempSync(join(tmpdir(), 'sslink-av-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

test.skipIf(!existsSync(DLL))('la imagen se pide solo en los fotogramas que se van a ver; el sonido, siempre', () => {
  const asked: number[] = [];
  const environment = (LibretroCore.prototype as any).environment;
  const spy = vi.spyOn(LibretroCore.prototype as any, 'environment').mockImplementation(function (this: unknown, ...args: unknown[]) {
    const [cmd, data] = args as [number, unknown];
    const ok = environment.call(this, cmd, data);
    if ((cmd & 0xffff) === ENV.GET_AUDIO_VIDEO_ENABLE && ok) asked.push(koffi.decode(data, 'int') as number);
    return ok;
  });
  const core = new LibretroCore(DLL, { system: dir, save: dir }, { video: () => {}, audio: () => {}, input: () => 0 });
  try {
    core.loadGame('quieta.nds', idleRom());
    core.runFrame(false);
    expect(ask(core)).toBe(AUDIO);
    core.runFrame(true);
    expect(ask(core)).toBe(AUDIO | VIDEO);

    // Solo el núcleo propio pregunta, una vez por fotograma y con la respuesta de ese fotograma.
    const { version } = core.systemInfo();
    if (version.includes('-sslink')) {
      asked.length = 0;
      core.runFrame(false);
      core.runFrame(false);
      core.runFrame(true);
      expect(asked).toEqual([AUDIO, AUDIO, AUDIO | VIDEO]);
    }
  } finally {
    spy.mockRestore();
    core.unload();
  }
});
