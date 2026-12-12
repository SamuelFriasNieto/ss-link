import type { NatureStat, StatSet } from '@ss-link/family-pokemon';

/** Lo máximo que cuentan los EVs de una estadística: 252 llega al extremo del pico (255 da lo mismo en combate). */
export const EV_MAX_STAT = 252;
/** Lo máximo que puede sumar un Pokémon entre todas sus estadísticas. */
export const EV_MAX_TOTAL = 510;

/** Los ejes en el sentido de las agujas del reloj, empezando por arriba, como en el hexágono de los juegos. */
export const STAR_AXES: readonly { stat: keyof StatSet; label: string }[] = [
  { stat: 'hp', label: 'PS' },
  { stat: 'atk', label: 'Ata' },
  { stat: 'def', label: 'Def' },
  { stat: 'spe', label: 'Vel' },
  { stat: 'spd', label: 'DEs' },
  { stat: 'spa', label: 'AEs' },
];

const R = 40;
const LABEL_R = R + 11;
const GRID = [0.25, 0.5, 0.75, 1];

/** Dirección del eje i (y hacia abajo, como en SVG): el primero apunta hacia arriba. */
function axis(i: number): [number, number] {
  const angle = -Math.PI / 2 + (i * 2 * Math.PI) / STAR_AXES.length;
  return [Math.cos(angle), Math.sin(angle)];
}

/** El pico de cada eje: a `radius` con 252 EVs, a la mitad con 126, en el centro con 0. */
export function evStarPoints(evs: StatSet, radius: number): [number, number][] {
  return STAR_AXES.map(({ stat }, i) => {
    const t = Math.min(Math.max(evs[stat], 0), EV_MAX_STAT) / EV_MAX_STAT;
    const [x, y] = axis(i);
    return [x * radius * t, y * radius * t];
  });
}

const toPoints = (pts: [number, number][]) => pts.map(([x, y]) => `${x.toFixed(2)},${y.toFixed(2)}`).join(' ');
const ring = (t: number) => toPoints(STAR_AXES.map((_, i) => axis(i)).map(([x, y]) => [x * R * t, y * R * t]));

/** Estrella de EVs con escala absoluta. Las etiquetas de la estadística que sube y la que baja van en rojo y azul. */
export function EvStar({ evs, up, down }: { evs: StatSet; up: NatureStat | null; down: NatureStat | null }) {
  const total = STAR_AXES.reduce((sum, { stat }) => sum + evs[stat], 0);
  return (
    <figure className="ev-star">
      <svg viewBox="-64 -58 128 116" width="150" height="136" aria-hidden="true">
        {GRID.map((t) => (
          <polygon key={t} className="ev-grid" points={ring(t)} />
        ))}
        {STAR_AXES.map((_, i) => {
          const [x, y] = axis(i);
          return <line key={i} className="ev-grid" x1="0" y1="0" x2={x * R} y2={y * R} />;
        })}
        <polygon className="ev-shape" points={toPoints(evStarPoints(evs, R))} />
        {STAR_AXES.map(({ stat, label }, i) => {
          const [x, y] = axis(i);
          const cls = stat === up ? 'nat-up' : stat === down ? 'nat-down' : undefined;
          return (
            <text key={stat} className={cls} x={x * LABEL_R} y={y * LABEL_R} textAnchor="middle" dominantBaseline="middle">
              {label}
            </text>
          );
        })}
      </svg>
      <figcaption className="mono">{`EVs ${total}/${EV_MAX_TOTAL}`}</figcaption>
    </figure>
  );
}
