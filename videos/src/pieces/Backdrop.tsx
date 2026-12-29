import { AbsoluteFill, useCurrentFrame } from 'remotion';
import { color } from '../theme.ts';

/** El fondo casi negro con las dos luces, la dorada y la azul, que se mueven despacio. `glow` las sube. */
export function Backdrop({ glow = 0 }: { glow?: number }) {
  const t = useCurrentFrame() / 60;
  const light = (c: string, x: number, y: number, a: number) => `radial-gradient(circle at ${x}% ${y}%, ${c}${Math.round((a + glow * 0.16) * 255).toString(16).padStart(2, '0')}, transparent 46%)`;
  return (
    <AbsoluteFill
      style={{
        backgroundColor: color.page,
        backgroundImage: [light(color.gold, 14 + 5 * Math.sin(t * 0.7), 24 + 3 * Math.cos(t * 0.6), 0.13), light(color.silver, 88 + 5 * Math.cos(t * 0.6), 74 + 4 * Math.sin(t * 0.5), 0.16)].join(','),
      }}
    />
  );
}
