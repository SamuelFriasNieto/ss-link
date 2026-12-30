import type { Locale } from '@ss-link/core';
import { MON_FIELDS, type MonField } from '@ss-link/family-pokemon';
import { MonFieldsPicker, useEvYields } from '@ss-link/family-pokemon/ui';
import type { ReactNode } from 'react';
import { texts } from '../texts';
import { type EncounterSettings, useEncounterSettings } from './settings';

const ALL: MonField[] = [...MON_FIELDS];

/** Lo que tienen en común los dos grupos. */
type Group = EncounterSettings['wild'];

/** `name`: cuál de los dos grupos es, en los textos. */
function GroupFields({
  locale,
  name,
  group,
  onChange,
  children,
}: {
  locale: Locale;
  name: 'wild' | 'trainers';
  group: Group;
  onChange(patch: Partial<Group>): void;
  children?: ReactNode;
}) {
  const t = texts[locale].settings;
  return (
    <fieldset className="encounter-settings-group">
      <legend>{t[name].title}</legend>
      <label>
        <input type="checkbox" checked={group.show} onChange={() => onChange({ show: !group.show })} />
        {t.show}
      </label>
      <MonFieldsPicker locale={locale} hidden={group.hidden} disabled={!group.show} label={t[name].fields} onChange={(hidden) => onChange({ hidden })} />
      <div className="encounter-settings-all">
        <button type="button" disabled={!group.show} onClick={() => onChange({ hidden: [] })}>
          {t.all}
        </button>
        <button type="button" disabled={!group.show} onClick={() => onChange({ hidden: ALL })}>
          {t.none}
        </button>
      </div>
      {children}
    </fieldset>
  );
}

/**
 * Lo que se ve del rival, en Ajustes → Partida: un grupo para los salvajes y otro para los entrenadores, cada uno con
 * «Verlos» y una casilla por dato. «Marcar todo» y «Desmarcar todo» cambian solo los datos, no «Ocultar». Lo elegido
 * se guarda en la ventana (`useEncounterSettings`) y el panel lo ve al momento.
 */
export function EncounterSettingsTab({ locale }: { locale: Locale }) {
  const t = texts[locale].settings;
  const [settings, setSettings] = useEncounterSettings();
  const { wild, trainer } = settings;
  const [evYields, setEvYields] = useEvYields();
  return (
    <section className="encounter-settings">
      <h3>{t.title}</h3>
      <p className="muted">{t.help}</p>
      <GroupFields locale={locale} name="wild" group={wild} onChange={(patch) => setSettings({ ...settings, wild: { ...wild, ...patch } })} />
      <GroupFields locale={locale} name="trainers" group={trainer} onChange={(patch) => setSettings({ ...settings, trainer: { ...trainer, ...patch } })}>
        <label>
          <input
            type="checkbox"
            disabled={!trainer.show}
            checked={trainer.hideUnseen}
            onChange={() => setSettings({ ...settings, trainer: { ...trainer, hideUnseen: !trainer.hideUnseen } })}
          />
          {t.hideUnseen}
        </label>
      </GroupFields>
      <label className="encounter-settings-ev">
        <input type="checkbox" checked={evYields} onChange={() => setEvYields(!evYields)} />
        {t.evYields}
      </label>
    </section>
  );
}
