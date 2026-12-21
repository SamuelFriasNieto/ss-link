import { type FeaturePlugin, isUnavailable, UI_BRIDGE } from '@ss-link/core';
import { GAME_TEXT, POSITION, serveNames, serveSprites, SPRITES, WILD_ENCOUNTERS, type WildHere } from '@ss-link/family-pokemon';
import type { WildMsg, WildPanelMessage } from '../messages';

export const WILD_PANEL_ID = 'wild-panel';
const REFRESH_EVERY_FRAMES = 30;

/**
 * Salvajes: cada 30 fotogramas lee WILD_ENCOUNTERS (ADR 0060) y manda a su interfaz los del mapa actual, con el nombre
 * del sitio de GAME_TEXT.place. Sin mapa en marcha (un combate, un menú) sigue mandando los últimos. Solo lee y no viaja
 * por la sala.
 */
export const wildPanelLogic: FeaturePlugin = {
  kind: 'feature',
  id: WILD_PANEL_ID,
  name: 'Salvajes',
  requires: [], // sin WILD_ENCOUNTERS manda el motivo en vez de desactivarse
  requiresPorts: [UI_BRIDGE],
  activate(ctx) {
    const channel = ctx.ports.get(UI_BRIDGE)!.channel<WildPanelMessage>(WILD_PANEL_ID);
    /** El nombre de cada mapa, una vez pedido (undefined: aún no ha llegado). */
    const places = new Map<number, string | null | undefined>();
    /** Los últimos salvajes leídos y su mapa: se siguen mandando sin mapa en marcha, con el nombre en cuanto llegue. */
    let last: { here: WildHere; mapId: number | null } | null = null;
    const placeOf = (mapId: number): string | null => {
      if (!places.has(mapId)) {
        places.set(mapId, undefined);
        const text = ctx.capabilities.get(GAME_TEXT);
        const ask = isUnavailable(text) || !text.place ? Promise.resolve(null) : text.place(mapId);
        ask.then((p) => places.set(mapId, p), () => places.set(mapId, null));
      }
      return places.get(mapId) ?? null;
    };
    const read = (): WildMsg => {
      const cap = ctx.capabilities.get(WILD_ENCOUNTERS);
      const here = isUnavailable(cap) ? cap : cap.here();
      if (isUnavailable(here)) {
        if (!last) return { reason: here.reason };
      } else {
        const position = ctx.capabilities.get(POSITION);
        const at = isUnavailable(position) ? position : position.read();
        last = { here, mapId: isUnavailable(at) ? null : at.mapId };
      }
      return { ...last.here, place: last.mapId === null ? null : placeOf(last.mapId) };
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
    sendNames();
    return { dispose: () => subs.forEach((s) => s.dispose()) };
  },
};
