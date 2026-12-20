import { EV_MAX_STAT, IV_MAX } from './StatStar';

/** Ancho de una barra llena, en unidades del SVG (que se pinta a ese tamaño en píxeles). */
const BAR_W = 90;
const BAR_H = 4;
const GAP = 3;

const fill = (value: number, max: number) => (Math.min(Math.max(value, 0), max) / max) * BAR_W;

/** Dos barras finas para una estadística: IV sobre 31 arriba y EV sobre 252 abajo, con escala absoluta. Sin uno, solo la otra. */
export function StatBars({ iv, ev }: { iv?: number; ev?: number }) {
  return (
    <svg className="stat-bars-svg" width={BAR_W} height={BAR_H * 2 + GAP} aria-hidden="true">
      {iv !== undefined && (
        <>
          <rect className="bar-track" x="0" y="0" width={BAR_W} height={BAR_H} rx="2" />
          <rect className="bar-iv" x="0" y="0" width={fill(iv, IV_MAX)} height={BAR_H} rx="2" />
        </>
      )}
      {ev !== undefined && (
        <>
          <rect className="bar-track" x="0" y={BAR_H + GAP} width={BAR_W} height={BAR_H} rx="2" />
          <rect className="bar-ev" x="0" y={BAR_H + GAP} width={fill(ev, EV_MAX_STAT)} height={BAR_H} rx="2" />
        </>
      )}
    </svg>
  );
}
