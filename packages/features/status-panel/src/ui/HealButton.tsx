import type { CareBlock } from '@ss-link/family-pokemon';
import { useEffect, useState } from 'react';
import type { HealResultMsg } from '../messages';

/** Por qué no se puede curar ahora, al pasar el ratón por el botón. */
const BLOCKED: Record<Exclude<CareBlock, 'unsupported'>, string> = {
  battle: 'No se puede durante un combate',
  'not-on-field': 'Sal al mapa para curar',
  healthy: 'Tu equipo ya está en plena forma',
};
const RESULT: Record<HealResultMsg['result'], string> = {
  ...BLOCKED,
  healed: '¡Tu equipo está como nuevo!',
  timeout: 'El juego no ha respondido: prueba otra vez',
  unsupported: 'Este juego no sabe curar',
};
const READY = 'Curar el equipo como en un Centro Pokémon: todos los PS, sin estados y los PP al máximo';
/** Lo que se ve el aviso tras curar. */
const NOTE_MS = 4000;

/** El cartel del Centro Pokémon, dibujado aquí: media Poké Ball roja con una cruz blanca encima. */
function CenterMark() {
  return (
    <svg className="heal-mark" viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
      <path className="heal-mark-top" d="M1.5 8a6.5 6.5 0 0 1 13 0z" />
      <path className="heal-mark-bottom" d="M14.5 8a6.5 6.5 0 0 1-13 0z" />
      <circle className="heal-mark-ring" cx="8" cy="8" r="6.5" />
      <path className="heal-mark-cross" d="M7 2.5h2v1.75h1.75v2H9V8H7V6.25H5.25v-2H7z" />
    </svg>
  );
}

/**
 * El botón de curar el equipo (ADR 0063), junto al título del panel. `care`: null si se puede, o por qué no (el botón se
 * queda, desactivado, con el motivo al pasar el ratón). `result` es la última respuesta de la lógica: cierra el «Curando…» y
 * deja un aviso unos segundos.
 */
export function HealButton({ care, result, onHeal }: { care: CareBlock | null; result: HealResultMsg | null; onHeal(): void }) {
  const [healing, setHealing] = useState(false);
  const [note, setNote] = useState<{ text: string; ok: boolean } | null>(null);

  useEffect(() => {
    if (!result) return;
    setHealing(false);
    setNote({ text: RESULT[result.result], ok: result.result === 'healed' });
    const hide = setTimeout(() => setNote(null), NOTE_MS);
    return () => clearTimeout(hide);
  }, [result]);

  if (care === 'unsupported') return null;
  // `aria-disabled` y no `disabled`: un botón desactivado no enseña su `title` al pasar el ratón.
  const off = care !== null || healing;
  const pulse = () => {
    if (off) return;
    setHealing(true);
    setNote(null);
    onHeal();
  };
  return (
    <>
      <button
        type="button"
        className={`heal-button${healing ? ' healing' : ''}`}
        aria-disabled={off}
        aria-label="Curar el equipo"
        aria-busy={healing}
        title={care === null ? READY : BLOCKED[care]}
        onClick={pulse}
      >
        <CenterMark />
        <span>{healing ? 'Curando…' : 'Curar'}</span>
      </button>
      {note && (
        <p className={`heal-note${note.ok ? ' ok' : ''}`} role="status">
          {note.text}
        </p>
      )}
    </>
  );
}
