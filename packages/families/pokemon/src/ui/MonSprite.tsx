import type { Disposable } from '@ss-link/core';
import { useEffect, useRef, useState } from 'react';
import type { MonLook, Sprite } from '../capabilities';
import { spriteKey, type SpriteMsg, type SpriteRequest } from '../sprites';

/** El canal de una funcionalidad, visto por quien solo habla de sprites por él. */
export interface SpriteChannel {
  post(m: SpriteRequest): void;
  on(cb: (m: unknown) => void): Disposable;
}

const isSprite = (m: unknown): m is SpriteMsg => typeof m === 'object' && m !== null && (m as { t?: unknown }).t === 'sprite';

/**
 * Los sprites de esos Pokémon (ADR 0035). Pide a la lógica los que falten, cada uno una vez, y los guarda mientras la
 * lista siga montada. Devuelve cómo encontrarlos; null: todavía no ha llegado, o no lo hay.
 */
export function useSprites(channel: SpriteChannel, looks: MonLook[]): (look: MonLook) => Sprite | null {
  const [known, setKnown] = useState<ReadonlyMap<string, Sprite | null>>(new Map());
  const asked = useRef(new Set<string>());
  useEffect(() => {
    const sub = channel.on((m) => {
      if (isSprite(m)) setKnown((before) => new Map(before).set(m.key, m.sprite));
    });
    return () => sub.dispose();
  }, [channel]);
  // En cada pintado: el equipo cambia a menudo y casi nunca falta ninguno.
  useEffect(() => {
    const missing = looks.filter((l) => !asked.current.has(spriteKey(l)) && asked.current.add(spriteKey(l)));
    if (missing.length) channel.post({ t: 'sprites', looks: missing });
  });
  return (look) => known.get(spriteKey(look)) ?? null;
}

/** El hueco del sprite, y el sprite cuando está. En un lienzo: la ventana no deja imágenes `data:` (CSP). */
export function MonSprite({ sprite }: { sprite: Sprite | null }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (sprite) canvas.current?.getContext('2d')?.putImageData(new ImageData(new Uint8ClampedArray(sprite.rgba), sprite.width, sprite.height), 0, 0);
  }, [sprite]);
  return <span className="mon-sprite">{sprite && <canvas ref={canvas} width={sprite.width} height={sprite.height} aria-hidden="true" />}</span>;
}
