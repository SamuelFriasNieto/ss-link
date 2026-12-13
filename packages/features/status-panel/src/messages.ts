import type { PartyMon } from '@ss-link/family-pokemon';

/** Lo que la lógica del panel (motor) envía a su interfaz (ventana): tu equipo, o por qué no está. */
export interface StatusMsg {
  party: { mons: PartyMon[]; source: 'engine' | 'scan' } | { reason: string };
}
