import { type ComponentProps, type ReactNode, useState } from 'react';
import { gameNames } from '../names';
import { MonFacts } from './MonSummary';
import { type LearnsetChannel, MoveList } from './MoveList';

const TABS = [
  { id: 'data', label: 'Datos' },
  { id: 'moves', label: 'Movimientos' },
] as const;

type TabsProps = {
  level: number;
  learnsets: LearnsetChannel;
  /** Lo que hay que saber de la lista, encima de ella: que sale de otro juego. */
  note?: string;
} & ComponentProps<typeof MonFacts>;

/** «Datos», lo mismo que enseña `MonSummary`, y «Movimientos», lo que aprende por nivel. Se desplaza lo de dentro. */
function CardTabs({ level, learnsets, note, ...facts }: TabsProps) {
  const [tab, setTab] = useState<(typeof TABS)[number]['id']>('moves');
  const { mon, names = gameNames() } = facts;
  return (
    <>
      <div className="mon-card-tabs" role="group" aria-label="Qué se ve">
        {TABS.map(({ id, label }) => (
          <button key={id} type="button" aria-pressed={tab === id} onClick={() => setTab(id)}>
            {label}
          </button>
        ))}
      </div>
      {tab === 'moves' && note && <p className="mon-card-note">{note}</p>}
      <div className={tab === 'moves' ? 'mon-card-scroll mon-card-moves-tab' : 'mon-card-scroll'}>
        {tab === 'data' ? <MonFacts {...facts} /> : <MoveList key={`${mon.species}.${mon.form}`} channel={learnsets} species={mon.species} form={mon.form} level={level} names={names} />}
      </div>
    </>
  );
}

/** El marco de una tarjeta fija: el nombre y la ✕, siempre a la vista. */
function PinnedFrame({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  return (
    <div className="mon-card mon-card-pinned" role="dialog" aria-label={title}>
      <header className="mon-card-head">
        <p className="mon-card-title">{title}</p>
        <button type="button" aria-label="Cerrar" title="Cerrar" onClick={onClose}>
          ✕
        </button>
      </header>
      {children}
    </div>
  );
}

/** La tarjeta de un Pokémon, fija tras un clic, con sus pestañas. Se abre por los movimientos. */
export function PinnedCard({ title, onClose, ...tabs }: { title: string; onClose: () => void } & TabsProps) {
  return (
    <PinnedFrame title={title} onClose={onClose}>
      <CardTabs {...tabs} />
    </PinnedFrame>
  );
}
