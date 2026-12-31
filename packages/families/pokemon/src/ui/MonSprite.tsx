import type { Disposable } from '@ss-link/core';
import { type CSSProperties, useEffect, useMemo, useRef, useState } from 'react';
import type { MonLook, Sprite } from '../capabilities';
import type { NamesRequest } from '../names';
import { spriteKey, type SpriteMsg, type SpriteRequest } from '../sprites';

/** El canal de una funcionalidad, visto por quien solo habla de sprites y de nombres del juego por él. */
export interface SpriteChannel {
  post(m: SpriteRequest | NamesRequest): void;
  on(cb: (m: unknown) => void): Disposable;
}

const isSprite = (m: unknown): m is SpriteMsg => typeof m === 'object' && m !== null && (m as { t?: unknown }).t === 'sprite';

/**
 * Los sprites de esos Pokémon (ADR 0035). Pide a la lógica los que falten, cada uno una vez, y guarda solo los de quien
 * está: la especie y la forma de un amigo las dice él, y guardarlo todo crecería sin límite. Devuelve cómo encontrarlos;
 * null: todavía no ha llegado, o no lo hay.
 */
export function useSprites(channel: SpriteChannel, looks: MonLook[]): (look: MonLook) => Sprite | null {
  const [known, setKnown] = useState<ReadonlyMap<string, Sprite | null>>(new Map());
  /** Los de ahora, ya pedidos. */
  const asked = useRef<ReadonlySet<string>>(new Set());
  useEffect(() => {
    const sub = channel.on((m) => {
      if (isSprite(m)) setKnown((before) => new Map([...before, [m.key, m.sprite] as const].filter(([key]) => asked.current.has(key))));
    });
    return () => sub.dispose();
  }, [channel]);
  const wanted = new Map(looks.map((l) => [spriteKey(l), l]));
  // Solo cuando cambia quién está: el equipo llega muchas veces por segundo.
  useEffect(() => {
    const missing = [...wanted].filter(([key]) => !asked.current.has(key)).map(([, look]) => look);
    asked.current = new Set(wanted.keys());
    setKnown((before) => new Map([...before].filter(([key]) => wanted.has(key))));
    if (missing.length) channel.post({ t: 'sprites', looks: missing });
  }, [channel, [...wanted.keys()].join()]);
  return (look) => known.get(spriteKey(look)) ?? null;
}

/**
 * Cuánto mover el dibujo para que lo que se ve quede en el centro de su lienzo: los iconos del juego se apoyan abajo.
 * En porcentaje, para que valga a cualquier tamaño, y de puntos enteros, para que a su tamaño no salga borroso.
 */
function toCenter({ width, height, rgba }: Sprite): string {
  let [left, right, top, bottom] = [width, -1, height, -1];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (rgba[(y * width + x) * 4 + 3] === 0) continue;
      [left, right, top, bottom] = [Math.min(left, x), Math.max(right, x), Math.min(top, y), Math.max(bottom, y)];
    }
  }
  if (right < 0) return '0% 0%';
  const shift = (size: number, from: number, to: number) => (Math.trunc((size - 1 - from - to) / 2) / size) * 100;
  return `${shift(width, left, right)}% ${shift(height, top, bottom)}%`;
}

/**
 * El hueco del sprite, y el sprite cuando está. En un lienzo: la ventana no deja imágenes `data:` (CSP). `centered`, para
 * uno suelto en una caja; en una lista no, que todos se apoyen a la misma altura.
 */
export function MonSprite({ sprite, centered = false }: { sprite: Sprite | null; centered?: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (sprite) canvas.current?.getContext('2d')?.putImageData(new ImageData(new Uint8ClampedArray(sprite.rgba), sprite.width, sprite.height), 0, 0);
  }, [sprite]);
  // Lo que mide: el tamaño de cada punto lo pone el hueco (`--dot`, en el CSS).
  const style = useMemo(
    () => sprite && ({ '--sprite-width': sprite.width, '--sprite-height': sprite.height, ...(centered && { translate: toCenter(sprite) }) } as CSSProperties),
    [sprite, centered],
  );
  return (
    <span className="mon-sprite">
      {sprite && <canvas ref={canvas} width={sprite.width} height={sprite.height} style={style ?? undefined} aria-hidden="true" />}
    </span>
  );
}
