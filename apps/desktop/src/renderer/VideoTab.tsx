// Ajustes → Vídeo: cómo se ve el juego.
import type { WideRatio } from '../engine/protocol';

const OPTIONS: [WideRatio | null, string][] = [
  [null, 'No'],
  ['16:10', '16:10'],
  ['16:9', '16:9'],
];

/** `canWiden`: si el juego cargado puede; null si no hay ninguno. */
export function VideoTab({ wide, canWiden, onPick }: { wide: WideRatio | null; canWiden: boolean | null; onPick(wide: WideRatio | null): void }) {
  return (
    <fieldset className="wide-view">
      <legend>Panorámica</legend>
      <div className="choices">
        {OPTIONS.map(([id, label]) => (
          <label key={label}>
            <input type="radio" name="wide" checked={wide === id} onChange={() => onPick(id)} />
            {label}
          </label>
        ))}
      </div>
      <p className="muted">
        En el mapa, la pantalla de arriba enseña más mundo a los lados. Sus textos salen más anchos. Los combates y los menús se quedan en 4:3, con negro a los lados.
      </p>
      {canWiden === false && wide !== null && <p>Este juego no la admite.</p>}
    </fieldset>
  );
}
