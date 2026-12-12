import type { StatSet } from '../gen4/pk4';
import type { NatureStat } from '../nature';

/** Lo máximo que cuentan los EVs de una estadística: 252 llega al extremo (255 da lo mismo en combate). */
export const EV_MAX_STAT = 252;
/** El IV más alto de una estadística. */
export const IV_MAX = 31;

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

/** El pico de cada eje con escala absoluta: a `radius` con `max` (o más), a la mitad con `max / 2`, en el centro con 0. */
export function starPoints(values: StatSet, max: number, radius: number): [number, number][] {
  return STAR_AXES.map(({ stat }, i) => {
    const t = Math.min(Math.max(values[stat], 0), max) / max;
    const [x, y] = axis(i);
    return [x * radius * t, y * radius * t];
  });
}

const toPoints = (pts: [number, number][]) => pts.map(([x, y]) => `${x.toFixed(2)},${y.toFixed(2)}`).join(' ');
const ring = (t: number) => toPoints(STAR_AXES.map((_, i) => axis(i)).map(([x, y]) => [x * R * t, y * R * t]));

/**
 * Estrella de seis picos con escala absoluta sobre `max` (252 para los EVs, 31 para los IVs). Las etiquetas de la
 * estadística que sube la naturaleza y la que baja van en rojo y azul. El título lo pone quien la usa (la cabecera de
 * la tabla); aquí solo da la clase de color.
 */
export function StatStar({
  title,
  values,
  max,
  up,
  down,
}: {
  title: string;
  values: StatSet;
  max: number;
  up: NatureStat | null;
  down: NatureStat | null;
}) {
  return (
    <svg className="stat-star" viewBox="-64 -58 128 116" width="132" height="120" aria-hidden="true">
      {GRID.map((t) => (
        <polygon key={t} className="star-grid" points={ring(t)} />
      ))}
      {STAR_AXES.map((_, i) => {
        const [x, y] = axis(i);
        return <line key={i} className="star-grid" x1="0" y1="0" x2={x * R} y2={y * R} />;
      })}
      <polygon className={`star-shape star-${title.toLowerCase()}`} points={toPoints(starPoints(values, max, R))} />
      {STAR_AXES.map(({ stat, label }, i) => {
        const [x, y] = axis(i);
        const cls = stat === up ? 'nat-up' : stat === down ? 'nat-down' : undefined;
        return (
          <text
            key={stat}
            className={cls}
            x={x * LABEL_R}
            y={y * LABEL_R}
            textAnchor="middle"
            dominantBaseline="middle"
          >
            {label}
          </text>
        );
      })}
    </svg>
  );
}
