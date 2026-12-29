import { interpolate, spring } from 'remotion';
import { FPS } from './theme.ts';

export const at = (seconds: number): number => Math.round(seconds * FPS);

/** De 0 a 1 desde el fotograma `from`, con frenada suave y sin rebote. */
export const ease = (frame: number, from: number, frames = 40): number => spring({ frame: frame - from, fps: FPS, config: { damping: 200 }, durationInFrames: frames });

export const mix = (a: number, b: number, t: number): number => interpolate(t, [0, 1], [a, b]);
