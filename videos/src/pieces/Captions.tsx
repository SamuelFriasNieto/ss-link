import { useCurrentFrame } from 'remotion';
import { color, font } from '../theme.ts';
import { phrases, type Word } from '../script.ts';
import { at, ease } from '../words.ts';

/** Los subtítulos: cada palabra entra a su tiempo. `tint` da color a las palabras clave (sin puntuación). */
export function Captions({ words, tint }: { words: readonly Word[]; tint: Readonly<Record<string, string>> }) {
  const frame = useCurrentFrame();
  const now = phrases(words).findLast((p) => frame >= at(p[0]!.start) - 3);
  if (!now || frame > at(now.at(-1)!.end + 0.7)) return null; // en las pausas, solo el juego
  return (
    <div style={{ position: 'absolute', top: 1516, width: '100%', display: 'flex', justifyContent: 'center', gap: 15, fontFamily: font.text, fontWeight: 650, fontSize: 58, color: color.ink, textShadow: '0 3px 14px #000c' }}>
      {now.map((word, i) => {
        const t = ease(frame, at(word.start) - 3, 14);
        return <span key={i} style={{ opacity: t, transform: `translateY(${(1 - t) * 20}px)`, filter: `blur(${(1 - t) * 6}px)`, color: tint[word.text.replace(/[.,?!]/g, '')] }}>{word.text}</span>;
      })}
    </div>
  );
}
