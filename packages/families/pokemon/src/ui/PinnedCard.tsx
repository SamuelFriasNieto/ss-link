import { useState } from 'react';
import { gameNames } from '../names';
import { texts } from '../texts';
import { MonFacts, type MonFactsProps, MonHead, type MonHeadProps } from './MonSummary';
import { type LearnsetChannel, MoveList } from './MoveList';

const TABS = ['data', 'moves'] as const;

type TabsProps = {
  level: number;
  learnsets: LearnsetChannel;
  /** Lo que hay que saber de la lista, encima de ella: que sale de otro juego. */
  note?: string;
} & MonFactsProps;

/** «Datos», lo mismo que enseña `MonSummary`, y «Movimientos», lo que aprende por nivel. Se desplaza lo de dentro. */
function CardTabs({ level, learnsets, note, ...facts }: TabsProps) {
  const [tab, setTab] = useState<(typeof TABS)[number]>('moves');
  const { mon, locale, names = gameNames({}, locale) } = facts;
  const t = texts[locale].card;
  return (
    <>
      <div className="mon-card-tabs" role="group" aria-label={t.tabs}>
        {TABS.map((id) => (
          <button key={id} type="button" aria-pressed={tab === id} onClick={() => setTab(id)}>
            {t[id]}
          </button>
        ))}
      </div>
      {tab === 'moves' && note && <p className="mon-card-note">{note}</p>}
      <div className={tab === 'moves' ? 'mon-card-scroll mon-card-moves-tab' : 'mon-card-scroll'}>
        {tab === 'data' ? (
          <MonFacts {...facts} />
        ) : (
          <MoveList key={`${mon.species}.${mon.form}`} locale={locale} channel={learnsets} species={mon.species} form={mon.form} level={level} names={names} />
        )}
      </div>
    </>
  );
}

/** La tarjeta de un Pokémon, fija tras un clic: la cabecera de siempre con una ✕, siempre a la vista, y sus pestañas. Se abre por los movimientos. */
export function PinnedCard({
  title,
  onClose,
  name,
  sprite,
  ...tabs
}: { title: string; onClose: () => void } & Pick<MonHeadProps, 'name' | 'sprite'> & TabsProps) {
  const { close } = texts[tabs.locale];
  return (
    <div className="mon-card mon-card-pinned" role="dialog" aria-label={title}>
      <MonHead locale={tabs.locale} mon={tabs.mon} name={name} level={tabs.level} sprite={sprite} hidden={tabs.hidden} />
      <button type="button" className="mon-card-close" aria-label={close} title={close} onClick={onClose}>
        ✕
      </button>
      <CardTabs {...tabs} />
    </div>
  );
}
