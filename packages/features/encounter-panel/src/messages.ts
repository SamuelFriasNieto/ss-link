import type { PartyMon } from '@ss-link/family-pokemon';

/** Lo que la lógica (motor) envía a la interfaz: los rivales en el campo, o por qué no hay. */
export type EncounterMsg = { opponents: PartyMon[] } | { reason: string };
