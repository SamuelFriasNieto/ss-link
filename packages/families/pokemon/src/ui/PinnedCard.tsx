import { type ComponentProps, type ReactNode, useState } from 'react';
import { type GameNames, gameNames } from '../names';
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
function CardTabs({ start, level, learnsets, note, ...facts }: { start: (typeof TABS)[number]['id'] } & TabsProps) {
  const [tab, setTab] = useState(start);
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
      <CardTabs start="moves" {...tabs} />
    </PinnedFrame>
  );
}

/** La tarjeta siempre abierta dentro de un panel (el salvaje en combate), con las mismas pestañas. Se abre por los datos. */
export function TabbedCard(tabs: TabsProps) {
  return (
    <div className="mon-card">
      <CardTabs start="data" {...tabs} />
    </div>
  );
}

/**
 * La tarjeta fija de una especie de la que no hay un Pokémon concreto (los salvajes de la ruta): solo la lista entera de
 * movimientos, con los que aprende después del nivel `from` marcados.
 */
export function MovesCard({ title, species, from, learnsets, names = gameNames(), onClose }: { title: string; species: number; from: number; learnsets: LearnsetChannel; names?: GameNames; onClose: () => void }) {
  return (
    <PinnedFrame title={title} onClose={onClose}>
      <div className="mon-card-scroll">
        <MoveList key={species} channel={learnsets} species={species} form={0} level={from} names={names} whole />
      </div>
    </PinnedFrame>
  );
}
