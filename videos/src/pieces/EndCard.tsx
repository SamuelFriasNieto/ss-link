import { AbsoluteFill, useCurrentFrame } from 'remotion';
import { color, font } from '../theme.ts';
import { at, ease } from '../words.ts';
import { Logo } from './Logo.tsx';

/** El cierre, igual en todos los vídeos. Entra en el segundo `from`. `offer`: la frase de debajo del logo, si el vídeo pide otra. */
export function EndCard({ from, offer = 'Free for Windows' }: { from: number; offer?: string }) {
  const frame = useCurrentFrame();
  const enter = (late: number) => {
    const t = ease(frame, at(from) + late, 30);
    return { opacity: t, transform: `translateY(${(1 - t) * 40}px)`, filter: `blur(${(1 - t) * 8}px)` };
  };
  if (frame < at(from)) return null;
  return (
    <AbsoluteFill style={{ alignItems: 'center', fontFamily: font.text, color: color.ink, paddingTop: 640 }}>
      <div style={enter(0)}><Logo size={164} /></div>
      <div style={{ ...enter(10), marginTop: 62, fontSize: 62, fontWeight: 700 }}>{offer}</div>
      <div style={{ ...enter(18), marginTop: 46, padding: '24px 54px', borderRadius: 60, background: color.gold, color: '#1a1303', fontSize: 50, fontWeight: 750 }}>Link in bio</div>
      <div style={{ ...enter(28), position: 'absolute', top: 1440, fontSize: 34, fontWeight: 500, color: color.soft }}>Unofficial fan project · Bring your own ROM</div>
    </AbsoluteFill>
  );
}
