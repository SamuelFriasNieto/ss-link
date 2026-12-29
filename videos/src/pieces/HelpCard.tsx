import { useCurrentFrame } from 'remotion';
import { color, font } from '../theme.ts';
import { at, ease } from '../words.ts';

/** Una forma de colaborar: el verbo, en grande, y qué es. Entra en el segundo `from`. */
export function HelpCard({ verb, text, tint, from, top }: { verb: string; text: string; tint: string; from: number; top: number }) {
  const t = ease(useCurrentFrame(), at(from) - 4, 28);
  return (
    <div style={{ position: 'absolute', left: 90, right: 90, top, height: 178, boxSizing: 'border-box', padding: '0 46px', display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 10, borderRadius: 30, background: color.panel, boxShadow: `inset 10px 0 0 ${tint}, 0 24px 60px #0009`, opacity: t, transform: `translateX(${(1 - t) * 70}px)`, filter: `blur(${(1 - t) * 8}px)` }}>
      <div style={{ fontFamily: font.pixel, fontSize: 62, lineHeight: 1, color: tint }}>{verb}</div>
      <div style={{ fontFamily: font.text, fontSize: 40, fontWeight: 550, lineHeight: 1.1, color: color.ink }}>{text}</div>
    </div>
  );
}
