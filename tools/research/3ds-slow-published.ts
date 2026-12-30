// Investigación (#505): frena el sonido con el núcleo publicado, sin compilar nada. Hace lo mismo que
// docs/research/3ds-sonido.patch: el tiempo entre tramos de sonido es una constante (1 310 720 ciclos) que el núcleo divide
// por 1, y aquí se cambia en la memoria del proceso. Hay dos: la del DSP y la de CSND. El archivo no se toca.
// Solo vale para la versión publicada que dice SHA256; con otra se niega.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';

const SHA256 = 'ca0c73c07a0ca31dc5611a21337928c21c6312da7a9fd3c6530fdeda97b8c802';
const DLL = resolve(__dirname, '../../cores/azahar_libretro.dll');
/** Dónde está cada constante, desde el principio de la DLL cargada. */
const SITES = { dsp: 0x1c097e8, csnd: 0x1c31e30 };
const TICKS = 160 * 4096 * 2;
const READ_WRITE = 0x04;

/** Con el núcleo ya abierto, devuelve la función que lo frena: `slow(3)` deja el sonido tres veces más lento que el juego. */
export function publishedSlowdown(): (by: number) => void {
  const found = createHash('sha256').update(readFileSync(DLL)).digest('hex');
  if (found !== SHA256) throw new Error(`No es el núcleo publicado: ${found}`);
  const koffi = createRequire(resolve(__dirname, '../../packages/adapters/libretro-desktop/package.json'))('koffi');
  const kernel = koffi.load('kernel32.dll');
  const base: bigint = kernel.func('uint64_t GetModuleHandleW(str16 name)')('azahar_libretro.dll');
  if (!base) throw new Error('El núcleo no está abierto');
  const protect = kernel.func('bool VirtualProtect(uint64_t address, size_t size, uint32_t protection, _Out_ uint32_t *before)');
  const copyIn = kernel.func('void RtlMoveMemory(uint64_t to, const void *from, size_t size)');
  const copyOut = kernel.func('RtlMoveMemory', 'void', [koffi.out('void *'), 'uint64_t', 'size_t']);
  const sites = Object.values(SITES).map((at) => BigInt(base) + BigInt(at));
  const now = (at: bigint) => {
    const bytes = Buffer.alloc(8);
    copyOut(bytes, at, 8);
    return bytes.readDoubleLE();
  };
  for (const at of sites) if (now(at) !== TICKS) throw new Error(`En 0x${at.toString(16)} no está la constante, sino ${now(at)}`);
  return (by) => {
    if (!(by >= 0.1 && by <= 10)) throw new Error('El freno va de 0,1 a 10');
    for (const at of sites) {
      const before = [0];
      if (!protect(at, 8, READ_WRITE, before)) throw new Error('Windows no deja cambiar la constante');
      const bytes = Buffer.alloc(8);
      bytes.writeDoubleLE(TICKS * by);
      copyIn(at, bytes, 8);
      protect(at, 8, before[0], before);
      if (now(at) !== TICKS * by) throw new Error('La constante no ha cambiado');
    }
  };
}
