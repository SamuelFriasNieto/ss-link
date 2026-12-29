import type { Locale } from '@ss-link/core';
import type { CareBlock } from '@ss-link/family-pokemon';
import { useEffect, useState } from 'react';
import type { HealResultMsg } from '../messages';
import { texts } from '../texts';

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
 * queda, desactivado, con el motivo al pasar el ratón). `result` es la última respuesta de la lógica: cierra el «Curando…» (cómo
 * ha ido lo cuenta la app, como notificación).
 */
export function HealButton({ locale, care, result, onHeal }: { locale: Locale; care: CareBlock | null; result: HealResultMsg | null; onHeal(): void }) {
  const t = texts[locale].heal;
  const [healing, setHealing] = useState(false);

  useEffect(() => {
    if (result) setHealing(false);
  }, [result]);

  if (care === 'unsupported') return null;
  // `aria-disabled` y no `disabled`: un botón desactivado no enseña su `title` al pasar el ratón.
  const off = care !== null || healing;
  const pulse = () => {
    if (off) return;
    setHealing(true);
    onHeal();
  };
  return (
    <button
      type="button"
      className={`heal-button${healing ? ' healing' : ''}`}
      aria-disabled={off}
      aria-label={t.label}
      aria-busy={healing}
      title={care === null ? t.ready : t.blocked[care]}
      onClick={pulse}
    >
      <CenterMark />
      <span>{healing ? t.healing : t.button}</span>
    </button>
  );
}
