import { Img } from 'remotion';
import icon from '../assets/app-icon.png';
import { color, font } from '../theme.ts';

/** El icono de la app (apps/desktop/assets/icon.ico, a 256 px) y el nombre. */
export function Logo({ size }: { size: number }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: size * 0.24, fontFamily: font.pixel, fontSize: size, lineHeight: 1, color: color.ink }}>
      <Img src={icon} style={{ width: size * 1.35, height: size * 1.35 }} />
      ss-link
    </div>
  );
}
