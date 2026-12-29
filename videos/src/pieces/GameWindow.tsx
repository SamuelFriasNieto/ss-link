import type { ReactNode } from 'react';
import { player, font, color, type Player } from '../theme.ts';
import { mix } from '../words.ts';

/** Dónde va una ventana. `rows`: cuántas filas se ven de las 192 de la pantalla (160 en el mapa; todas, si hay texto del juego). */
export interface Place { readonly x: number; readonly y: number; readonly w: number; readonly tilt?: number; readonly rows?: number }

const ROWS = 160;
/** Las `rows` de una toma de 3DS: su pantalla es más ancha (400×240), y así se ve entera. */
export const ROWS_3DS = 153.6;

export const between = (a: Place, b: Place, t: number): Place => ({ x: mix(a.x, b.x, t), y: mix(a.y, b.y, t), w: mix(a.w, b.w, t), tilt: mix(a.tilt ?? 0, b.tilt ?? 0, t), rows: mix(a.rows ?? ROWS, b.rows ?? ROWS, t) });

/** La ventana de una partida, con el nombre de quien juega. Los hijos son sus tomas, una encima de otra. */
export function GameWindow({ who, place, flash = 0, opacity = 1, children }: { who: Player; place: Place; flash?: number; opacity?: number; children: ReactNode }) {
  const c = player[who];
  return (
    <div style={{ position: 'absolute', left: place.x, top: place.y, width: place.w, height: (place.w * (place.rows ?? ROWS)) / 256, opacity, transform: `rotate(${place.tilt ?? 0}deg)` }}>
      <div style={{ position: 'absolute', inset: 0, borderRadius: 26, overflow: 'hidden', background: color.panel, boxShadow: `0 0 0 5px ${c}, 0 0 ${50 + flash * 90}px ${c}${flash > 0.02 ? '88' : '33'}, 0 34px 70px #000a` }}>
        {children}
        <div style={{ position: 'absolute', inset: 0, background: '#fff', opacity: flash * 0.28 }} />
      </div>
      <div style={{ position: 'absolute', left: 26, top: -29, display: 'flex', alignItems: 'center', gap: 13, height: 58, padding: '0 24px 0 20px', borderRadius: 29, background: color.page, boxShadow: `0 0 0 4px ${c}`, color: c, fontFamily: font.pixel, fontSize: 36 }}>
        <span style={{ width: 13, height: 13, borderRadius: 7, background: c }} />
        {who}
      </div>
    </div>
  );
}
