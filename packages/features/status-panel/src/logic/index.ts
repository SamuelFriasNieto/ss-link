import { type FeaturePlugin, isUnavailable, UI_BRIDGE } from '@ss-link/core';
import { BATTLE, GAME_TEXT, PARTY, serveNames, serveSprites, SPRITES } from '@ss-link/family-pokemon';
import type { StatusMsg, StatusPanelMessage } from '../messages';

export const STATUS_PANEL_ID = 'status-panel';
const REFRESH_EVERY_FRAMES = 6;

/**
 * «Tu equipo»: cada 6 fotogramas lee el equipo y lo envía a su interfaz, o el motivo si no está; y los sprites y los
 * nombres del juego (ADR 0042) que pide ella. En combate, si `BATTLE` da tu bando, el equipo de combate (#127).
 */
export const statusPanelLogic: FeaturePlugin = {
  kind: 'feature',
  id: STATUS_PANEL_ID,
  name: 'Tu equipo',
  requires: [], // muestra los motivos en vez de desactivarse
  requiresPorts: [UI_BRIDGE],
  activate(ctx) {
    const channel = ctx.ports.get(UI_BRIDGE)!.channel<StatusPanelMessage>(STATUS_PANEL_ID);
    const read = (): StatusMsg => {
      // En combate, tu bando: el juego lucha con su copia del equipo y solo la vuelca a la partida al acabar (#127).
      const battleCap = ctx.capabilities.get(BATTLE);
      const battle = isUnavailable(battleCap) ? battleCap : battleCap.read();
      if (!isUnavailable(battle) && battle.player) return { party: { mons: battle.player.mons, source: battle.source, active: battle.player.active } };
      const partyCap = ctx.capabilities.get(PARTY);
      const party = isUnavailable(partyCap) ? partyCap : partyCap.read();
      return { party: isUnavailable(party) ? { reason: party.reason } : party };
    };
    const sendNames = () => void serveNames(ctx.capabilities.get(GAME_TEXT), (n) => channel.post(n));
    const subs = [
      channel.on((m) => {
        if (typeof m !== 'object' || m === null || !('t' in m)) return;
        if (m.t === 'sprites') void serveSprites(ctx.capabilities.get(SPRITES), m.looks, (s) => channel.post(s));
        else if (m.t === 'names') sendNames();
      }),
      ctx.events.on('frame', (n) => {
        if (n % REFRESH_EVERY_FRAMES === 0) channel.post(read());
      }),
    ];
    // Sin que se los pidan, para que un cambio de ROM renueve los de la ventana; si aún no escucha, no pasa nada: los pide al montarse.
    sendNames();
    return { dispose: () => subs.forEach((s) => s.dispose()) };
  },
};
