// Las casillas de qué datos de un Pokémon se ven (ver `MON_FIELDS`). Solo pinta y avisa: no guarda nada ni sabe dónde está.
import type { Locale } from '@ss-link/core';
import { MON_FIELDS, type MonField } from '../mon-fields';
import { texts } from '../texts';

export function MonFieldsPicker({
  locale,
  hidden,
  onChange,
  disabled = false,
  label,
}: {
  locale: Locale;
  /** Lo que no se ve. */
  hidden: readonly MonField[];
  /** Lo que no se ve tras el cambio, en el orden de las casillas. */
  onChange(hidden: MonField[]): void;
  disabled?: boolean;
  /** El nombre del grupo, para quien no lo ve (lectores de pantalla). */
  label?: string;
}) {
  const toggle = (id: MonField) => onChange(MON_FIELDS.filter((f) => (f === id ? !hidden.includes(f) : hidden.includes(f))));
  return (
    <fieldset className="mon-fields" disabled={disabled} aria-label={label}>
      {MON_FIELDS.map((id) => (
        <label key={id}>
          <input type="checkbox" disabled={disabled} checked={!hidden.includes(id)} onChange={() => toggle(id)} />
          {texts[locale].monFields[id]}
        </label>
      ))}
    </fieldset>
  );
}
