import type { LearnedMove } from '../capabilities';
import { hidesLearnset, type MonField } from '../mon-fields';
import { STAT_ORDER } from '../mon';
import { gameNames } from '../names';
import { texts } from '../texts';
import type { Texts } from '../texts/es';
import { evFact, Facts, natureFact } from './Facts';
import { Fold } from './Fold';
import { IV_MAX, type MonFactsProps, MoveBoxes, StatTable } from './MonSummary';
import { type LearnsetChannel, MoveList, useLearnset } from './MoveList';
import { TypeTag } from './TypeTag';

const powerOf = ({ category, power }: LearnedMove, { moves: t }: Texts) => (category === 'status' ? t.categories.status : t.power(power));

/**
 * Los movimientos de un salvaje, con su tipo y su potencia: conoce los que su especie aprende por nivel, y de esos la ROM ya
 * dice los datos (ADR 0066). De uno que no esté en la lista, o si no se puede leer, solo el nombre y los PP.
 */
function WildMoves({ locale, mon, learnsets, names }: Required<Pick<MonFactsProps, 'locale' | 'mon' | 'names'>> & { learnsets: LearnsetChannel }) {
  const learned = useLearnset(learnsets, mon.species, mon.form);
  const more = (id: number) => {
    const move = learned?.find((m) => m.id === id);
    if (move)
      return (
        <>
          <TypeTag locale={locale} type={move.type} />
          <span className="mon-move-power">{powerOf(move, texts[locale])}</span>
        </>
      );
    // Mientras llega la lista, su hueco: las casillas no crecen al llegar.
    return learned === undefined && <span className="mon-move-wait" />;
  };
  return <MoveBoxes locale={locale} moves={mon.moves} names={names} more={more} />;
}

/**
 * La ficha de un Pokémon siempre abierta en la columna (el salvaje en combate): lo que decide si merece la pena, a la vista
 * (movimientos, naturaleza, habilidad, IVs), y lo demás, plegado. `hidden` quita lo que no se debe enseñar.
 */
export function MonSheet({
  locale,
  mon,
  hidden = [],
  names = gameNames({}, locale),
  evYield: gives,
  level,
  learnsets,
}: { level: number; learnsets: LearnsetChannel } & MonFactsProps) {
  const t = texts[locale];
  const shows = (f: MonField) => !hidden.includes(f);
  return (
    <>
      {shows('moves') && !!mon.moves?.length && <WildMoves locale={locale} mon={mon} learnsets={learnsets} names={names} />}
      <Facts
        of={[
          shows('nature') ? natureFact(locale, mon.nature) : [t.facts.nature, null],
          [t.facts.ability, shows('ability') && !!mon.ability && names.ability(mon.ability)],
          gives ? evFact(locale, mon.species, mon.form, mon.generation) : [t.facts.evYield, null],
        ]}
      />
      {shows('ivs') && (
        <ul className="iv-list" aria-label={t.monFields.ivs}>
          {STAT_ORDER.map((stat) => (
            <li key={stat}>
              <span>{t.stats[stat]}</span>
              <meter min={0} max={IV_MAX} value={mon.ivs[stat]} aria-label={t.ivOf(t.stats[stat])} />
              <b>{mon.ivs[stat]}</b>
            </li>
          ))}
        </ul>
      )}
      {/* Con solo los IVs, la tabla repetiría lo de arriba. */}
      {(shows('stats') || shows('evs')) && (
        <Fold title={t.sheet.allData}>
          <StatTable locale={locale} mon={mon} hidden={hidden} />
        </Fold>
      )}
      {!hidesLearnset(hidden) && (
        <Fold title={t.sheet.learns}>
          <MoveList key={`${mon.species}.${mon.form}`} locale={locale} channel={learnsets} species={mon.species} form={mon.form} level={level} names={names} />
        </Fold>
      )}
    </>
  );
}
