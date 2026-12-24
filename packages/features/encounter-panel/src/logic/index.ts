import { type FeaturePlugin, isUnavailable, UI_BRIDGE } from '@ss-link/core';
import { BATTLE, GAME_TEXT, LEARNSETS, serveLearnset, serveNames, serveSprites, SPRITES } from '@ss-link/family-pokemon';
import type { EncounterMsg, EncounterPanelMessage } from '../messages';
import { Seen } from './seen';

export const ENCOUNTER_PANEL_ID = 'encounter-panel';
const REFRESH_EVERY_FRAMES = 6;
/** En cuál de ellos: así no coincide con los demás paneles (ver `apps/desktop/CLAUDE.md`). */
const REFRESH_AT = 3;

/**
 * Rival en combate: cada 6 fotogramas lee BATTLE y envía a su interfaz los bandos rivales, con lo que ya se ha desvelado
 * de cada uno, o el motivo si no hay combate; y los nombres del juego (ADR 0042) y lo que aprende cada uno (ADR 0066).
 */
export const encounterPanelLogic: FeaturePlugin = {
  kind: 'feature',
  id: ENCOUNTER_PANEL_ID,
  name: 'Rival en combate',
  requires: [BATTLE], // sin ella, la columna dice por qué no está
  requiresPorts: [UI_BRIDGE],
  activate(ctx) {
    const channel = ctx.ports.get(UI_BRIDGE)!.channel<EncounterPanelMessage>(ENCOUNTER_PANEL_ID);
    const seen = new Seen();
    const read = (): EncounterMsg => {
      const cap = ctx.capabilities.get(BATTLE);
      const battle = isUnavailable(cap) ? cap : cap.read();
      if (isUnavailable(battle)) {
        seen.none();
        return { reason: battle.reason };
      }
      const revealed = seen.see(battle.kind, battle.foes);
      return { kind: battle.kind, foes: battle.foes.map((side, i) => ({ ...side, seen: revealed[i] })) };
    };
    const sendNames = () => void serveNames(ctx.capabilities.get(GAME_TEXT), (n) => channel.post(n));
    const subs = [
      channel.on((m) => {
        if (typeof m !== 'object' || m === null || !('t' in m)) return;
        if (m.t === 'sprites') void serveSprites(ctx.capabilities.get(SPRITES), m.looks, (s) => channel.post(s));
        else if (m.t === 'names') sendNames();
        else if (m.t === 'learnset' && !('moves' in m)) void serveLearnset(ctx.capabilities.get(LEARNSETS), m, (l) => channel.post(l));
      }),
      ctx.events.on('frame', (n) => {
        if (n % REFRESH_EVERY_FRAMES === REFRESH_AT) channel.post(read());
      }),
    ];
    // Sin que se los pidan, para que un cambio de ROM renueve los de la ventana; si aún no escucha, los pide al montarse.
    sendNames();
    return { dispose: () => subs.forEach((s) => s.dispose()) };
  },
};
