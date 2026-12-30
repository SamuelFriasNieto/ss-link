import { type FeaturePlugin, isUnavailable, UI_BRIDGE } from '@ss-link/core';
import { GAME_TEXT, MAP_ITEMS, type MapItem, POSITION, serveNames } from '@ss-link/family-pokemon';
import type { ItemPanelMessage, ItemsMsg } from '../messages';

export const ITEM_PANEL_ID = 'item-panel';
const REFRESH_EVERY_FRAMES = 30;
/** En cuál de ellos: así no coincide con los demás paneles (ver `apps/desktop/CLAUDE.md`). */
const REFRESH_AT = 14;
/** Cuántas veces seguidas se mandan los del mapa anterior mientras se leen los de este. */
const STALE_REFRESHES = 4;

/**
 * Objetos: cada 30 fotogramas lee MAP_ITEMS (ADR 0067) y manda a su interfaz los del mapa actual, con el nombre del sitio de
 * GAME_TEXT.place y la casilla del jugador. Sin mapa en marcha (un combate, un menú) sigue mandando los últimos; en otro
 * mapa, solo STALE_REFRESHES veces, y después el motivo. Solo lee y no viaja por la sala.
 */
export const itemPanelLogic: FeaturePlugin = {
  kind: 'feature',
  id: ITEM_PANEL_ID,
  name: 'Objetos',
  requires: [MAP_ITEMS], // sin ella, la columna dice por qué no está
  requiresPorts: [UI_BRIDGE],
  activate(ctx) {
    const channel = ctx.ports.get(UI_BRIDGE)!.channel<ItemPanelMessage>(ITEM_PANEL_ID);
    /** El nombre de cada mapa, una vez pedido (null: aún no ha llegado, o no se sabe). */
    const places = new Map<number, string | null>();
    let last: { items: MapItem[]; mapId: number | null } | null = null;
    let stale = 0;
    const placeOf = (mapId: number): string | null => {
      if (!places.has(mapId)) {
        places.set(mapId, null);
        const text = ctx.capabilities.get(GAME_TEXT);
        if (!isUnavailable(text))
          text.place?.(mapId).then(
            (p) => places.set(mapId, p),
            () => undefined,
          );
      }
      return places.get(mapId) ?? null;
    };
    const read = (): ItemsMsg => {
      const cap = ctx.capabilities.get(MAP_ITEMS);
      const here = isUnavailable(cap) ? cap : cap.here();
      const position = ctx.capabilities.get(POSITION);
      const at = isUnavailable(position) ? position : position.read();
      const mapId = isUnavailable(at) ? null : at.mapId;
      stale = isUnavailable(here) && last && mapId !== null && last.mapId !== mapId ? stale + 1 : 0;
      if (stale > STALE_REFRESHES) last = null; // no están llegando: mejor el motivo que los de otro mapa
      if (!isUnavailable(here)) last = { items: here, mapId };
      else if (!last) return { reason: here.reason };
      return {
        items: last.items,
        place: last.mapId === null ? null : placeOf(last.mapId),
        // Los de otro mapa (el de ahora aún se está leyendo) no se miden desde aquí.
        at: isUnavailable(at) || last.mapId !== mapId ? null : { x: at.x, y: at.y },
      };
    };
    const sendNames = () => void serveNames(ctx.capabilities.get(GAME_TEXT), (n) => channel.post(n));
    const subs = [
      channel.on((m) => {
        if (typeof m === 'object' && m !== null && 't' in m && m.t === 'names') sendNames();
      }),
      ctx.events.on('frame', (n) => {
        if (n % REFRESH_EVERY_FRAMES === REFRESH_AT) channel.post(read());
      }),
    ];
    sendNames();
    return { dispose: () => subs.forEach((s) => s.dispose()) };
  },
};
