import { type FeaturePlugin, isUnavailable, UI_BRIDGE } from '@ss-link/core';
import { BATTLE } from '@ss-link/family-pokemon';
import type { EncounterMsg } from '../messages';

export const ENCOUNTER_PANEL_ID = 'encounter-panel';
const REFRESH_EVERY_FRAMES = 6;

/** Rival en combate: cada 6 fotogramas lee BATTLE y envía los rivales a su interfaz, o el motivo si no hay. */
export const encounterPanelLogic: FeaturePlugin = {
  kind: 'feature',
  id: ENCOUNTER_PANEL_ID,
  name: 'Rival en combate',
  requires: [], // sin BATTLE manda el motivo en vez de desactivarse
  requiresPorts: [UI_BRIDGE],
  activate(ctx) {
    const channel = ctx.ports.get(UI_BRIDGE)!.channel<EncounterMsg>(ENCOUNTER_PANEL_ID);
    const read = (): EncounterMsg => {
      const cap = ctx.capabilities.get(BATTLE);
      const battle = isUnavailable(cap) ? cap : cap.read();
      return isUnavailable(battle) ? { reason: battle.reason } : { opponents: battle.opponents };
    };
    return ctx.events.on('frame', (n) => {
      if (n % REFRESH_EVERY_FRAMES === 0) channel.post(read());
    });
  },
};
