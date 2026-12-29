import { interpolate, useCurrentFrame } from 'remotion';
import { color, font } from '../theme.ts';
import { at, ease } from '../words.ts';

/** Una línea del título; lo que va entre asteriscos es la palabra clave: con la letra de píxeles y en `tint`. */
export interface TitleLine { readonly text: string; readonly tint?: string; readonly from: number }

/** El título de una escena, arriba. Sale en `to`, para dejar sitio al siguiente. */
export function Title({ lines, to }: { lines: readonly TitleLine[]; to: number }) {
  const frame = useCurrentFrame();
  const out = interpolate(frame, [at(to) - 9, at(to)], [1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  if (frame < at(lines[0]!.from) || out === 0) return null;
  return (
    <div style={{ position: 'absolute', top: 196, width: '100%', textAlign: 'center', fontFamily: font.text, fontWeight: 750, fontSize: 96, lineHeight: 1.08, letterSpacing: -2, color: color.ink, opacity: out, transform: `translateY(${(1 - out) * -24}px)` }}>
      {lines.map((line) => {
        const t = line.from <= 0 ? 1 : ease(frame, at(line.from), 26);
        return (
          <div key={line.text} style={{ opacity: t, transform: `translateY(${(1 - t) * 34}px)`, filter: `blur(${(1 - t) * 8}px)` }}>
            {line.text.split('*').map((part, i) => (i % 2 ? <span key={i} style={{ color: line.tint, fontFamily: font.pixel, fontWeight: 400, letterSpacing: -3, WebkitTextStroke: `3px ${line.tint}` }}>{part}</span> : part))}
          </div>
        );
      })}
    </div>
  );
}
