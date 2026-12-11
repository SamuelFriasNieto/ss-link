import type { PartyMon } from '@ss-link/family-pokemon';

/** Lo que la lógica del panel (motor) envía a su interfaz (ventana). */
export interface StatusMsg {
  position: { world: string; mapId: number; x: number; y: number } | { reason: string };
  party: { mons: PartyMon[]; source: 'engine' | 'scan' } | { reason: string };
}
