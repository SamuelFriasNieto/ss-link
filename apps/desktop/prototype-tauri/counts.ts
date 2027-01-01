// PROTOTIPO (#544). Reparte el tiempo del motor entre el núcleo (C++), las lecturas de memoria y lo demás (TypeScript).
import { LibretroEmulator } from '@ss-link/adapter-libretro-desktop';
import { counts } from './stamp';

const real = LibretroEmulator.prototype;
const timed = (name: 'runFrame' | 'read' | 'write', ms: 'coreMs' | 'readMs', n: 'frames' | 'reads') => {
  const call = real[name] as (...a: unknown[]) => unknown;
  (real as unknown as Record<string, unknown>)[name] = function (this: unknown, ...a: unknown[]) {
    const t = performance.now();
    try {
      return call.apply(this, a);
    } finally {
      counts[ms] += performance.now() - t;
      counts[n]++;
    }
  };
};
timed('runFrame', 'coreMs', 'frames');
// En Android no: nadie las mira, y con una consola de 3DS son miles por segundo.
const env = (globalThis as { native?: { env(): string[] } }).native?.env() ?? [];
if (!env.includes('ANDROID_ROOT')) {
  timed('read', 'readMs', 'reads');
  timed('write', 'readMs', 'reads');
}
