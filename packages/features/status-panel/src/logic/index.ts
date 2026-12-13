import { type FeaturePlugin, isUnavailable, UI_BRIDGE } from '@ss-link/core';
import { PARTY, serveSprites, SPRITES } from '@ss-link/family-pokemon';
import type { StatusMsg, StatusPanelMessage } from '../messages';

export const STATUS_PANEL_ID = 'status-panel';
const REFRESH_EVERY_FRAMES = 6;

/** «Tu equipo»: cada 6 fotogramas lee el equipo y lo envía a su interfaz, o el motivo si no está; y los sprites que pide ella. */
export const statusPanelLogic: FeaturePlugin = {
  kind: 'feature',
  id: STATUS_PANEL_ID,
  name: 'Tu equipo',
  requires: [], // muestra los motivos en vez de desactivarse
  requiresPorts: [UI_BRIDGE],
  activate(ctx) {
    const channel = ctx.ports.get(UI_BRIDGE)!.channel<StatusPanelMessage>(STATUS_PANEL_ID);
    const read = (): StatusMsg => {
      const partyCap = ctx.capabilities.get(PARTY);
      const party = isUnavailable(partyCap) ? partyCap : partyCap.read();
      return { party: isUnavailable(party) ? { reason: party.reason } : party };
    };
    const subs = [
      channel.on((m) => {
        if (typeof m === 'object' && m !== null && 't' in m && m.t === 'sprites') void serveSprites(ctx.capabilities.get(SPRITES), m.looks, (s) => channel.post(s));
      }),
      ctx.events.on('frame', (n) => {
        if (n % REFRESH_EVERY_FRAMES === 0) channel.post(read());
      }),
    ];
    return { dispose: () => subs.forEach((s) => s.dispose()) };
  },
};
