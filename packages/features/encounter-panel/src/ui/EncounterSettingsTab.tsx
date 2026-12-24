import { MON_FIELDS, type MonField } from '@ss-link/family-pokemon';
import { MonFieldsPicker, useEvYields } from '@ss-link/family-pokemon/ui';
import type { ReactNode } from 'react';
import { type EncounterSettings, useEncounterSettings } from './settings';

const ALL: MonField[] = MON_FIELDS.map((f) => f.id);

/** Lo que tienen en común los dos grupos. */
type Group = EncounterSettings['wild'];

function GroupFields({ title, group, onChange, children }: { title: string; group: Group; onChange(patch: Partial<Group>): void; children?: ReactNode }) {
  return (
    <fieldset className="encounter-settings-group">
      <legend>{title}</legend>
      <label>
        <input type="checkbox" checked={group.show} onChange={() => onChange({ show: !group.show })} />
        Verlos
      </label>
      <MonFieldsPicker hidden={group.hidden} disabled={!group.show} label={`Datos de ${title.toLowerCase()}`} onChange={(hidden) => onChange({ hidden })} />
      <div className="encounter-settings-all">
        <button type="button" disabled={!group.show} onClick={() => onChange({ hidden: [] })}>
          Marcar todo
        </button>
        <button type="button" disabled={!group.show} onClick={() => onChange({ hidden: ALL })}>
          Desmarcar todo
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
export function EncounterSettingsTab() {
  const [settings, setSettings] = useEncounterSettings();
  const { wild, trainer } = settings;
  const [evYields, setEvYields] = useEvYields();
  return (
    <section className="encounter-settings">
      <h3>Rival en combate</h3>
      <p className="muted">Qué datos del rival se ven en el panel durante un combate.</p>
      <GroupFields title="Salvajes" group={wild} onChange={(patch) => setSettings({ ...settings, wild: { ...wild, ...patch } })} />
      <GroupFields title="Entrenadores" group={trainer} onChange={(patch) => setSettings({ ...settings, trainer: { ...trainer, ...patch } })}>
        <label>
          <input
            type="checkbox"
            disabled={!trainer.show}
            checked={trainer.hideUnseen}
            onChange={() => setSettings({ ...settings, trainer: { ...trainer, hideUnseen: !trainer.hideUnseen } })}
          />
          Ocultar los que aún no han salido
        </label>
      </GroupFields>
      <label className="encounter-settings-ev">
        <input type="checkbox" checked={evYields} onChange={() => setEvYields(!evYields)} />
        Mostrar los puntos de esfuerzo que da al derrotarlo (también en Salvajes)
      </label>
    </section>
  );
}
