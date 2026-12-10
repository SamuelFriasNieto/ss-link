import { type FeaturePlugin, isUnavailable, UI_BRIDGE } from '@ss-link/core';
import { PARTY, POSITION } from '@ss-link/family-pokemon';
import type { StatusMsg } from '../messages';

export const STATUS_PANEL_ID = 'status-panel';
const REFRESH_EVERY_FRAMES = 6;

/** Panel de estado: cada 6 fotogramas lee posición y equipo y los envía a su interfaz, o el motivo si no están. */
export const statusPanelLogic: FeaturePlugin = {
  kind: 'feature',
  id: STATUS_PANEL_ID,
  name: 'Panel de estado',
  requires: [], // muestra los motivos en vez de desactivarse
  requiresPorts: [UI_BRIDGE],
  activate(ctx) {
    const channel = ctx.ports.get(UI_BRIDGE)!.channel<StatusMsg>(STATUS_PANEL_ID);
    const read = (): StatusMsg => {
      const positionCap = ctx.capabilities.get(POSITION);
      const partyCap = ctx.capabilities.get(PARTY);
      const position = isUnavailable(positionCap) ? positionCap : positionCap.read();
      const party = isUnavailable(partyCap) ? partyCap : partyCap.read();
      return {
        position: isUnavailable(position) ? { reason: position.reason } : position,
        party: isUnavailable(party) ? { reason: party.reason } : party,
      };
    };
    return ctx.events.on('frame', (n) => {
      if (n % REFRESH_EVERY_FRAMES === 0) channel.post(read());
    });
  },
};
