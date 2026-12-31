// El hueco del juego: un lienzo por pantalla, colocados según la disposición elegida (ADR 0022).
import type { Locale, PlacedScreen, ScreenArea } from '@ss-link/core';
import { useEffect, useState, type CSSProperties, type ReactNode, type RefObject } from 'react';
import { isShader, type ImageFilter } from './image-filter';
import type { Notice } from './notices';
import { fitInside, mainScreen, placeScreens, type Arrangement, type Box } from './screen-layout';
import { roomBesidePad } from './touch-pad';
import { TouchPad } from './TouchPad';

export interface GameViewProps {
  /** Las pantallas de la consola; vacío si no hay juego. */
  screens: ScreenArea[];
  arrangement: Arrangement;
  /** Lo que se dice mientras no hay juego («Cargando…»). */
  status: string;
  /** Cuánto del hueco ocupan, en %. */
  size: number;
  /** Con la panorámica elegida (ADR 0064), la proporción del hueco de la pantalla principal; null sin ella. */
  wide: number | null;
  /** La proporción que lleva la imagen de ahora; null: la suya. */
  shownWide: number | null;
  filter: ImageFilter | null;
  notices: Notice[];
  /** Solo a pantalla completa: fuera ya sale arriba. */
  error: string | null;
  /** Los botones en pantalla (`TouchPad`); null si no se usan. */
  touchPad: { locale: Locale; withoutXY: boolean; onButtons(buttons: number): void } | null;
  box: RefObject<HTMLDivElement | null>;
  canvases: RefObject<(HTMLCanvasElement | null)[]>;
  /** Los de la imagen con filtro, si el elegido los usa: uno encima de cada pantalla. */
  filtered: RefObject<(HTMLCanvasElement | null)[]>;
  /** Lo que se dibuja encima de las pantallas (ADR 0048), sabiendo dónde está cada una y cuánto mide el hueco. */
  over?: (screens: PlacedScreen[], size: { width: number; height: number }) => ReactNode;
}

export function GameView({
  screens,
  status,
  arrangement,
  size,
  wide,
  shownWide,
  filter,
  notices,
  error,
  touchPad,
  box,
  canvases,
  filtered,
  over,
}: GameViewProps) {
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

  const beside = touchPad && screens.length ? roomBesidePad(space) : null;
  const room: Box = beside?.room ?? { left: 0, top: 0, ...space };
  const slots = screens.length
    ? placeScreens(room, screens, arrangement, size, wide).map((b) => ({ ...b, left: b.left + room.left, top: b.top + room.top }))
    : [];
  // El hueco ancho no cambia al entrar en un combate o en un menú: la imagen se queda en medio, con negro a los lados.
  const main = wide === null ? -1 : mainScreen(screens);
  const sides: Box | undefined = slots[main];
  const boxes = slots.map((slot, i) => (i === main ? fitInside(slot, shownWide ?? screens[i].width / screens[i].height) : slot));
  return (
    <div id="game" ref={box} tabIndex={-1}>
      {screens.length === 0 && <p className="muted">{status}</p>}
      {sides && <div className="wide-sides" style={{ ...sides }} />}
      {screens.map((s, i) => (
        <canvas
          key={i}
          className={filter === 'smooth' ? 'smooth' : undefined}
          ref={(c) => {
            canvases.current[i] = c;
          }}
          width={s.width}
          height={s.height}
          style={boxes[i]}
        />
      ))}
      {isShader(filter) &&
        screens.map((_, i) => (
          <canvas
            key={i}
            className="filtered"
            ref={(c) => {
              filtered.current[i] = c;
            }}
            style={boxes[i]}
          />
        ))}
      {over &&
        screens.length > 0 &&
        over(
          screens.map((area, i) => ({ area, ...boxes[i] })),
          space,
        )}
      {touchPad && beside && <TouchPad place={beside.pad} {...touchPad} />}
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
