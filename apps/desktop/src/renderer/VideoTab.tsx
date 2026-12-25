// Ajustes → Vídeo: cómo se ve el juego.
import { useMemo } from 'react';
import { RESOLUTIONS, type WideRatio } from '../engine/protocol';
import { canFilter, isShader, type ImageFilter } from './image-filter';

const FILTERS: [ImageFilter | null, string][] = [
  [null, 'Píxeles'],
  ['smooth', 'Suave'],
  ['xbrz', 'xBRZ'],
  ['lcd', 'LCD'],
];
const SCALES = RESOLUTIONS.map((n): [number, string] => [n, `${n}×`]);
const WIDE: [WideRatio | null, string][] = [
  [null, 'No'],
  ['16:10', '16:10'],
  ['16:9', '16:9'],
];

/** `canWiden`: si el juego cargado puede; null si no hay ninguno. */
export interface VideoTabProps {
  resolution: number;
  /** La resolución que se pidió para el juego cargado y la que tiene; null si no hay ninguno. */
  opened: { wanted: number; shown: number } | null;
  filter: ImageFilter | null;
  wide: WideRatio | null;
  canWiden: boolean | null;
  onChange(patch: { resolution: number } | { filter: ImageFilter | null } | { wide: WideRatio | null }): void;
}

export function VideoTab({ resolution, opened, filter, wide, canWiden, onChange }: VideoTabProps) {
  const needsGpu = isShader(filter);
  const missing = useMemo(() => needsGpu && !canFilter(), [needsGpu]);
  return (
    <>
      <fieldset className="video">
        <legend>Resolución</legend>
        <Choices name="resolution" options={SCALES} value={resolution} onPick={(n) => onChange({ resolution: n })} />
        <p className="muted">
          Cuántas veces la de la consola. Con más, el mapa y lo demás en 3D sale más definido; los textos, los menús y los personajes se quedan con sus
          píxeles. Necesita una tarjeta gráfica con OpenGL 4.3, y el juego acelerado puede ir más lento.
        </p>
        {opened && opened.wanted !== resolution && opened.shown !== resolution && <p>Se verá la próxima vez que abras un juego.</p>}
        {opened && opened.wanted === resolution && opened.shown < resolution && <p>Este equipo no puede con más resolución: se ve a la de la consola.</p>}
      </fieldset>
      <fieldset className="video">
        <legend>Filtro de imagen</legend>
        <Choices name="filter" options={FILTERS} value={filter} onPick={(id) => onChange({ filter: id })} />
        <p className="muted">
          Cómo se amplía la imagen del juego. «Píxeles» la deja tal cual, «Suave» la difumina un poco, «xBRZ» redibuja los bordes y «LCD» imita la
          rejilla de la pantalla de la consola.
        </p>
        {missing && <p>Este equipo no puede con este filtro: se ve como «Píxeles».</p>}
      </fieldset>
      <fieldset className="video">
        <legend>Panorámica</legend>
        <Choices name="wide" options={WIDE} value={wide} onPick={(id) => onChange({ wide: id })} />
        <p className="muted">
          En el mapa, la pantalla de arriba enseña más mundo a los lados. Sus textos salen más anchos. Los combates y los menús se quedan en 4:3, con negro a los lados.
        </p>
        {canWiden === false && wide !== null && <p>Este juego no la admite.</p>}
      </fieldset>
    </>
  );
}

function Choices<T extends string | number | null>({ name, options, value, onPick }: { name: string; options: [T, string][]; value: T; onPick(id: T): void }) {
  return (
    <div className="choices">
      {options.map(([id, label]) => (
        <label key={label}>
          <input type="radio" name={name} checked={value === id} onChange={() => onPick(id)} />
          {label}
        </label>
      ))}
    </div>
  );
}
