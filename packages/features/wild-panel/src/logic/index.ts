import { type FeaturePlugin, isUnavailable, UI_BRIDGE } from '@ss-link/core';
import {
  GAME_TEXT,
  LEARNSETS,
  POKEDEX,
  POSITION,
  serveLearnset,
  serveNames,
  serveSprites,
  SPRITES,
  WILD_ENCOUNTERS,
  type WildHere,
} from '@ss-link/family-pokemon';
import type { NamedArea, WildDex, WildMsg, WildPanelMessage } from '../messages';

export const WILD_PANEL_ID = 'wild-panel';
const REFRESH_EVERY_FRAMES = 30;
/** En cuál de ellos: así no coincide con los demás paneles (ver `apps/desktop/CLAUDE.md`). */
const REFRESH_AT = 8;

const speciesOf = ({ groups }: Pick<WildHere, 'groups'>): number[] => groups.flatMap((g) => g.mons.map((m) => m.species));

/**
 * Salvajes: cada 30 fotogramas lee WILD_ENCOUNTERS (ADR 0060) y manda a su interfaz los del mapa actual, con el nombre
 * del sitio de GAME_TEXT.place. Sin mapa en marcha (un combate, un menú) sigue mandando los últimos. Si la interfaz los
 * pide, manda los de todos los mapas, para el buscador. Solo lee y no viaja por la sala.
 */
export const wildPanelLogic: FeaturePlugin = {
  kind: 'feature',
  id: WILD_PANEL_ID,
  name: 'Salvajes',
  requires: [WILD_ENCOUNTERS], // sin ella, la columna dice por qué no está
  requiresPorts: [UI_BRIDGE],
  activate(ctx) {
    const channel = ctx.ports.get(UI_BRIDGE)!.channel<WildPanelMessage>(WILD_PANEL_ID);
    /** El nombre de cada mapa, una vez pedido (undefined: aún no ha llegado). */
    const places = new Map<number, string | null | undefined>();
    /** Los últimos salvajes leídos y su mapa: se siguen mandando sin mapa en marcha, con el nombre en cuanto llegue. */
    let last: { here: WildHere; mapId: number | null; at: { x: number; y: number } | null } | null = null;
    /** Las especies del buscador, desde que la interfaz lo pide: de esas también dice lo que hay en la Pokédex. */
    let searched: number[] = [];
    const askPlace = async (mapId: number): Promise<string | null> => {
      const text = ctx.capabilities.get(GAME_TEXT);
      return isUnavailable(text) || !text.place ? null : text.place(mapId).catch(() => null);
    };
    const placeOf = (mapId: number): string | null => {
      if (!places.has(mapId)) {
        places.set(mapId, undefined);
        void askPlace(mapId).then((p) => places.set(mapId, p));
      }
      return places.get(mapId) ?? null;
    };
    /** Lo de la Pokédex (ADR 0061), solo de las especies del mapa y del buscador: se relee siempre, también en un combate. */
    const dexOf = (here: WildHere): WildDex | null => {
      const dex = ctx.capabilities.get(POKEDEX);
      if (isUnavailable(dex)) return null;
      const caught = dex.caught();
      const seen = dex.seen();
      if (isUnavailable(caught) || isUnavailable(seen)) return null;
      const species = [...new Set([...speciesOf(here), ...searched])];
      return { caught: species.filter((s) => caught.has(s)), seen: species.filter((s) => seen.has(s)) };
    };
    const read = (): WildMsg => {
      const cap = ctx.capabilities.get(WILD_ENCOUNTERS);
      const here = isUnavailable(cap) ? cap : cap.here();
      if (isUnavailable(here)) {
        if (!last) return { reason: here.reason };
      } else {
        const position = ctx.capabilities.get(POSITION);
        const at = isUnavailable(position) ? position : position.read();
        last = { here, mapId: isUnavailable(at) ? null : at.mapId, at: isUnavailable(at) ? null : { x: at.x, y: at.y } };
      }
      const offers = isUnavailable(cap) ? {} : { ...(cap.all && { search: true as const }), ...(cap.extras && { extras: cap.extras }) };
      const at = last.at && last.here.groups.some((g) => g.tiles) ? { at: last.at } : {};
      return { ...last.here, place: last.mapId === null ? null : placeOf(last.mapId), dex: dexOf(last.here), ...offers, ...at };
    };
    /** Los de todos los mapas (`WILD_ENCOUNTERS.all`), cada uno con el nombre de su sitio. */
    const sendAreas = async () => {
      const cap = ctx.capabilities.get(WILD_ENCOUNTERS);
      const areas = isUnavailable(cap) || !cap.all ? null : await cap.all().catch(() => null);
      const named: NamedArea[] | null = areas && (await Promise.all(areas.map(async ({ mapId, groups }) => ({ place: await askPlace(mapId), groups }))));
      searched = areas ? areas.flatMap(speciesOf) : [];
      channel.post({ t: 'areas', areas: named });
    };
    const sendNames = () => void serveNames(ctx.capabilities.get(GAME_TEXT), (n) => channel.post(n));
    const subs = [
      channel.on((m) => {
        if (typeof m !== 'object' || m === null || !('t' in m)) return;
        if (m.t === 'sprites') void serveSprites(ctx.capabilities.get(SPRITES), m.looks, (s) => channel.post(s));
        else if (m.t === 'names') sendNames();
        else if (m.t === 'learnset' && !('moves' in m)) void serveLearnset(ctx.capabilities.get(LEARNSETS), m, (l) => channel.post(l));
        else if (m.t === 'areas') void sendAreas();
      }),
      ctx.events.on('frame', (n) => {
        if (n % REFRESH_EVERY_FRAMES === REFRESH_AT) channel.post(read());
      }),
    ];
    sendNames();
    return { dispose: () => subs.forEach((s) => s.dispose()) };
  },
};
