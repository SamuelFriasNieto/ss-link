// El hueco del juego: un lienzo por pantalla, colocados según la disposición elegida (ADR 0022).
import type { PlacedScreen, ScreenArea } from '@ss-link/core';
import { useEffect, useState, type CSSProperties, type ReactNode, type RefObject } from 'react';
import type { Notice } from './notices';
import { placeScreens, type Arrangement } from './screen-layout';

export interface GameViewProps {
  /** Las pantallas de la consola; vacío si no hay juego. */
  screens: ScreenArea[];
  arrangement: Arrangement;
  /** Cuánto del hueco ocupan, en %. */
  size: number;
  notices: Notice[];
  /** Solo a pantalla completa: fuera ya sale bajo la barra. */
  error: string | null;
  box: RefObject<HTMLDivElement | null>;
  canvases: RefObject<(HTMLCanvasElement | null)[]>;
  /** Lo que se dibuja encima de las pantallas (ADR 0048), sabiendo dónde está cada una y cuánto mide el hueco. */
  over?: (screens: PlacedScreen[], size: { width: number; height: number }) => ReactNode;
}

export function GameView({ screens, arrangement, size, notices, error, box, canvases, over }: GameViewProps) {
  const [space, setSpace] = useState({ width: 0, height: 0 });
  useEffect(() => {
    const observer = new ResizeObserver(([e]) => setSpace({ width: e.contentRect.width, height: e.contentRect.height }));
    observer.observe(box.current!);
    return () => observer.disconnect();
  }, [box]);

  const [full, setFull] = useState(false);
  useEffect(() => {
    const changed = () => setFull(document.fullscreenElement !== null && document.fullscreenElement === box.current);
    document.addEventListener('fullscreenchange', changed);
    return () => document.removeEventListener('fullscreenchange', changed);
  }, [box]);

  const boxes = screens.length ? placeScreens(space, screens, arrangement, size) : [];
  return (
    <div id="game" ref={box} tabIndex={-1}>
      {screens.length === 0 && <p className="muted">Carga una ROM para empezar a jugar</p>}
      {screens.map((s, i) => (
        <canvas
          key={i}
          ref={(c) => {
            canvases.current[i] = c;
          }}
          width={s.width}
          height={s.height}
          style={boxes[i]}
        />
      ))}
      {over && screens.length > 0 && over(screens.map((area, i) => ({ area, ...boxes[i] })), space)}
      {full && error && <p className="alert">{error}</p>}
      <div className="notices" role="status">
        {notices.map((n) => (
          <p key={n.id} className={n.failed ? 'notice failed' : 'notice'} style={{ '--ms': `${n.ms}ms` } as CSSProperties}>
            {n.text}
          </p>
        ))}
      </div>
    </div>
  );
}
