// La hora de siempre (ADR 0026), con la zona horaria del núcleo puesta por Rust (src-tauri/src/clock.rs) en vez de por koffi.
import type { ZoneOfTheCore } from '../../../../packages/adapters/libretro-desktop/src/core-clock';
import { native } from './globals';
export * from '../../../../packages/adapters/libretro-desktop/src/core-clock';

export const msvcrtZone = (): ZoneOfTheCore => ({ set: (west) => native.setZone(west), restore: () => native.setZone(null) });
