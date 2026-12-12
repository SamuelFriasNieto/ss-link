// El hueco del juego: un lienzo por pantalla, colocados según la disposición elegida (ADR 0022).
import type { ScreenArea } from '@ss-link/core';
import { useEffect, useState, type RefObject } from 'react';
import { placeScreens, type Arrangement } from './screen-layout';

/** Lo que se dice un momento encima del juego. */
export interface Notice {
  text: string;
  id: number;
  /** Cuánto dura, en ms. */
  ms: number;
  /** También con la ventana normal. Sin esto, solo a pantalla completa: lo que dice ya se ve en la barra. */
  always: boolean;
}

export interface GameViewProps {
  /** Las pantallas de la consola; vacío si no hay juego. */
  screens: ScreenArea[];
  arrangement: Arrangement;
  /** Cuánto del hueco ocupan, en %. */
  size: number;
  notice: Notice | null;
  /** También solo a pantalla completa: fuera ya sale bajo la barra. */
  error: string | null;
  box: RefObject<HTMLDivElement | null>;
  canvases: RefObject<(HTMLCanvasElement | null)[]>;
}

export function GameView({ screens, arrangement, size, notice, error, box, canvases }: GameViewProps) {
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
      {full && error && <p className="alert">{error}</p>}
      {notice && (full || notice.always) && (
        <span className="notice" key={notice.id} style={{ animationDuration: `${notice.ms}ms` }}>
          {notice.text}
        </span>
      )}
    </div>
  );
}
