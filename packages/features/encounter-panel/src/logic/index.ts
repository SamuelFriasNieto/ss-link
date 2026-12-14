import { type FeaturePlugin, isUnavailable, UI_BRIDGE } from '@ss-link/core';
import { BATTLE, GAME_TEXT, serveNames } from '@ss-link/family-pokemon';
import type { EncounterMsg, EncounterPanelMessage } from '../messages';

export const ENCOUNTER_PANEL_ID = 'encounter-panel';
const REFRESH_EVERY_FRAMES = 6;

/** Rival en combate: cada 6 fotogramas lee BATTLE y envía los rivales a su interfaz, o el motivo si no hay; y los nombres del juego (ADR 0042). */
export const encounterPanelLogic: FeaturePlugin = {
  kind: 'feature',
  id: ENCOUNTER_PANEL_ID,
  name: 'Rival en combate',
  requires: [], // sin BATTLE manda el motivo en vez de desactivarse
  requiresPorts: [UI_BRIDGE],
  activate(ctx) {
    const channel = ctx.ports.get(UI_BRIDGE)!.channel<EncounterPanelMessage>(ENCOUNTER_PANEL_ID);
    const read = (): EncounterMsg => {
      const cap = ctx.capabilities.get(BATTLE);
      const battle = isUnavailable(cap) ? cap : cap.read();
      return isUnavailable(battle) ? { reason: battle.reason } : { opponents: battle.opponents };
    };
    const sendNames = () => void serveNames(ctx.capabilities.get(GAME_TEXT), (n) => channel.post(n));
    const subs = [
      channel.on((m) => {
        if (typeof m === 'object' && m !== null && 't' in m && m.t === 'names') sendNames();
      }),
      ctx.events.on('frame', (n) => {
        if (n % REFRESH_EVERY_FRAMES === 0) channel.post(read());
      }),
    ];
    // Sin que se los pidan, para que un cambio de ROM renueve los de la ventana; si aún no escucha, los pide al montarse.
    sendNames();
    return { dispose: () => subs.forEach((s) => s.dispose()) };
  },
};
