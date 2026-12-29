import type { MemoryPart } from '@ss-link/core';
import type { MappedAccess } from './game-memory';
import type { LibretroCore } from './libretro';

/** Zonas que se le piden de una vez al núcleo. Pokémon Y tiene menos de 30. */
const MAX_ZONES = 512;

/** La memoria del juego en nuestro Azahar (`tools/core/azahar/LEEME.md`). Nunca dentro de un fotograma. */
export function azaharMemory(core: LibretroCore): MappedAccess {
  const read = core.func('bool sslink_read(uint32_t address, _Out_ uint8_t *out, uint32_t size)');
  const write = core.func('bool sslink_write(uint32_t address, const uint8_t *data, uint32_t size)');
  const regions = core.func('uint32_t sslink_regions(_Out_ uint32_t *out, uint32_t max)');
  return {
    read(address, length) {
      const out = new Uint8Array(length);
      return read(address, out, length) ? out : null;
    },
    write: (address, bytes) => write(address, bytes, bytes.length),
    zones(): MemoryPart[] {
      const out = new Uint32Array(MAX_ZONES * 2);
      const count = Math.min(Number(regions(out, MAX_ZONES)), MAX_ZONES);
      return Array.from({ length: count }, (_, i) => ({ address: out[i * 2], length: out[i * 2 + 1] }));
    },
  };
}
