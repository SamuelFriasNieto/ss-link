import type { Locale, PlacedScreen, UiChannel } from '@ss-link/core';
import { useEffect, useRef } from 'react';
import type { FriendsOnMapMsg, FriendsOnMapRequest } from '../messages';
import { drawOverlay } from './draw';
import { keepOnly, useFollowed } from './follow';
import { planOverlay } from './plan';

/** La pantalla del mapa, en DS: la de arriba. Sin pantallas, la de la DS. */
const MAP_SCREEN = { width: 256, height: 192 };

export interface OverlayProps {
  locale: Locale;
  channel: UiChannel<FriendsOnMapMsg | FriendsOnMapRequest>;
  /** Dónde se ve cada pantalla de la consola dentro del hueco del juego. */
  screens: PlacedScreen[];
  /** El tamaño del hueco del juego, en píxeles de la ventana. */
  width: number;
  height: number;
}

/**
 * Encima del juego (ADR 0048): los emotes sobre quien los manda, y por cada amigo seguido su etiqueta y su flecha. Un
 * lienzo que cubre el hueco del juego, también a pantalla completa; no recibe el ratón, así que el táctil sigue llegando.
 */
export function FriendsOnMapOverlay({ locale, channel, screens, width, height }: OverlayProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const last = useRef<FriendsOnMapMsg | null>(null);
  const followed = useFollowed();
  const ratio = typeof window === 'undefined' ? 1 : window.devicePixelRatio || 1;

  const draw = useRef(() => {});
  draw.current = () => {
    const pen = canvas.current?.getContext('2d');
    if (!pen) return;
    const map = screens[0]?.area ?? MAP_SCREEN;
    const plan = last.current ? planOverlay(locale, last.current, followed, map) : { bubbles: [], labels: [], arrows: [] };
    drawOverlay(pen, plan, screens, ratio, { width, height });
  };

  useEffect(() => {
    const sub = channel.on((m) => {
      if (!('friends' in m)) return;
      last.current = m;
      keepOnly(new Set(m.friends.map((f) => f.id))); // aquí y no en su botón, que solo está con la persona abierta
      draw.current();
    });
    channel.post({ ready: true });
    return () => sub.dispose();
  }, [channel]);
  useEffect(() => draw.current(), [followed, screens, width, height, ratio, locale]);

  // Sin tamaño (la ventana aún no se ve), nada: un lienzo de 0 px no se puede copiar en una captura.
  const [w, h] = [Math.round(width * ratio), Math.round(height * ratio)];
  if (w < 1 || h < 1) return null;
  return <canvas ref={canvas} className="game-overlay" aria-hidden="true" width={w} height={h} />;
}
