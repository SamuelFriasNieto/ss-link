// Ajustes → Vídeo: cómo se ve el juego.
import { useMemo } from 'react';
import type { WideRatio } from '../engine/protocol';
import { canFilter, isShader, type ImageFilter } from './image-filter';

const FILTERS: [ImageFilter | null, string][] = [
  [null, 'Píxeles'],
  ['smooth', 'Suave'],
  ['xbrz', 'xBRZ'],
  ['lcd', 'LCD'],
];
const WIDE: [WideRatio | null, string][] = [
  [null, 'No'],
  ['16:10', '16:10'],
  ['16:9', '16:9'],
];

/** `canWiden`: si el juego cargado puede; null si no hay ninguno. */
export interface VideoTabProps {
  filter: ImageFilter | null;
  wide: WideRatio | null;
  canWiden: boolean | null;
  onChange(patch: { filter: ImageFilter | null } | { wide: WideRatio | null }): void;
}

export function VideoTab({ filter, wide, canWiden, onChange }: VideoTabProps) {
  const needsGpu = isShader(filter);
  const missing = useMemo(() => needsGpu && !canFilter(), [needsGpu]);
  return (
    <>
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

function Choices<T extends string | null>({ name, options, value, onPick }: { name: string; options: [T, string][]; value: T; onPick(id: T): void }) {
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
