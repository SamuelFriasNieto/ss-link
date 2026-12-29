// Qué se dibuja encima del juego (ADR 0048), sin dibujarlo: los emotes, una etiqueta por amigo seguido y su flecha. Todo
// en píxeles de la pantalla de la consola; quien lo dibuja lo lleva al tamaño de la ventana.
import type { Locale } from '@ss-link/core';
import type { Emote, FriendsOnMapMsg, MapFriend } from '../messages';
import { texts } from '../texts';

/** Un color por amigo seguido, por orden de seguirlo. Se leen sobre el juego, de día y de noche. */
export const COLORS = ['#ff5a5f', '#3fa7ff', '#ffc531', '#4cd18a', '#c77dff', '#ff8f3f', '#3fe0d0'] as const;

/** Desde el borde de la pantalla hasta la flecha que apunta fuera de ella. */
const EDGE = 10;

export interface Bubble {
  screen: number;
  x: number;
  y: number;
  emote: Emote;
}

export interface Label {
  text: string;
  color: string;
}

/** `edge`: en el borde, apuntando hacia fuera; si no, sobre su cabeza. `angle`: hacia dónde apunta (0 a la derecha, y abajo positivo). */
export interface Arrow {
  screen: number;
  x: number;
  y: number;
  edge: boolean;
  angle: number;
  color: string;
}

export interface OverlayPlan {
  bubbles: Bubble[];
  labels: Label[];
  arrows: Arrow[];
}

/** Lo más largo que se enseña de un nombre en su etiqueta: más, se saldría de la pantalla. */
const NAME_MAX = 15;

/** «Ana · 11 casillas», «Ana · en otro mapa», «Ana · juega a HeartGold». */
export function labelOf({ name: full, where }: MapFriend, locale: Locale): string {
  const t = texts[locale].where;
  const chars = Array.from(full);
  const name = chars.length > NAME_MAX ? `${chars.slice(0, NAME_MAX).join('')}…` : full;
  switch (where.kind) {
    case 'near':
      return `${name} · ${where.tiles === 0 ? t.here : t.tiles(where.tiles)}`;
    case 'map':
      return `${name} · ${t.otherMap}`;
    case 'game':
      return `${name} · ${t.playing(where.game)}`;
    case 'unknown':
      return name;
  }
}

const inside = (p: { x: number; y: number }, size: { width: number; height: number }) => p.x >= 0 && p.y >= 0 && p.x < size.width && p.y < size.height;

/** Donde la línea que sale del centro con ese ángulo llega al borde (con un margen). */
function onEdge(angle: number, { width, height }: { width: number; height: number }): { x: number; y: number } {
  const [cx, cy] = [width / 2, height / 2];
  const [dx, dy] = [Math.cos(angle), Math.sin(angle)];
  const reach = Math.min(dx === 0 ? Infinity : (cx - EDGE) / Math.abs(dx), dy === 0 ? Infinity : (cy - EDGE) / Math.abs(dy));
  return { x: cx + dx * reach, y: cy + dy * reach };
}

/** `followed`: los ids de los amigos seguidos, en el orden en que se siguieron. `screen`: el tamaño de la pantalla del mapa. */
export function planOverlay(locale: Locale, msg: FriendsOnMapMsg, followed: readonly string[], screen: { width: number; height: number }): OverlayPlan {
  const { spots, emotes } = msg;
  const bubbles: Bubble[] = [];
  if (spots) {
    if (emotes.self && spots.self && inside(spots.self, screen)) bubbles.push({ ...spots.self, emote: emotes.self });
    for (const [id, emote] of Object.entries(emotes.friends)) {
      const spot = spots.friends[id];
      if (spot && inside(spot, screen)) bubbles.push({ ...spot, emote });
    }
  }

  const labels: Label[] = [];
  const arrows: Arrow[] = [];
  const friends = new Map(msg.friends.map((f) => [f.id, f]));
  for (const id of followed) {
    const friend = friends.get(id);
    if (!friend) continue;
    const color = COLORS[labels.length % COLORS.length];
    labels.push({ text: labelOf(friend, locale), color });
    if (!spots) continue;
    const spot = spots.friends[id];
    if (spot && inside(spot, screen)) {
      arrows.push({ ...spot, edge: false, angle: Math.PI / 2, color });
      continue;
    }
    const angle = spot
      ? Math.atan2(spot.y - screen.height / 2, spot.x - screen.width / 2)
      : friend.where.kind === 'near' && friend.where.tiles > 0
        ? Math.atan2(friend.where.dy, friend.where.dx)
        : null;
    if (angle !== null) arrows.push({ screen: spot?.screen ?? spots.self?.screen ?? 0, ...onEdge(angle, screen), edge: true, angle, color });
  }
  return { bubbles, labels, arrows };
}
