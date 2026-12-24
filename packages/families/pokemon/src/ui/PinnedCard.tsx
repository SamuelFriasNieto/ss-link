import { type ComponentProps, useState } from 'react';
import { gameNames } from '../names';
import { MonFacts } from './MonSummary';
import { type LearnsetChannel, MoveList } from './MoveList';

const TABS = [
  { id: 'data', label: 'Datos' },
  { id: 'moves', label: 'Movimientos' },
] as const;

/**
 * La tarjeta de un Pokémon, fija tras un clic: «Datos», lo mismo que enseña `MonSummary`, y «Movimientos», lo que aprende
 * por nivel, por donde se abre. Se desplaza lo de dentro: el nombre, la ✕ y las pestañas están siempre a la vista.
 */
export function PinnedCard({ title, level, learnsets, onClose, ...facts }: { title: string; level: number; learnsets: LearnsetChannel; onClose: () => void } & ComponentProps<typeof MonFacts>) {
  const [tab, setTab] = useState<(typeof TABS)[number]['id']>('moves');
  const { mon, names = gameNames() } = facts;
  return (
    <div className="mon-card mon-card-pinned" role="dialog" aria-label={title}>
      <header className="mon-card-head">
        <p className="mon-card-title">{title}</p>
        <button type="button" aria-label="Cerrar" title="Cerrar" onClick={onClose}>
          ✕
        </button>
      </header>
      <div className="mon-card-tabs" role="group" aria-label="Qué se ve">
        {TABS.map(({ id, label }) => (
          <button key={id} type="button" aria-pressed={tab === id} onClick={() => setTab(id)}>
            {label}
          </button>
        ))}
      </div>
      <div className="mon-card-scroll">
        {tab === 'data' ? <MonFacts {...facts} /> : <MoveList key={`${mon.species}.${mon.form}`} channel={learnsets} species={mon.species} form={mon.form} level={level} names={names} />}
      </div>
    </div>
  );
}
