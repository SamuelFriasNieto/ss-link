import type { Locale, UiChannel } from '@ss-link/core';
import { type GameNames, lookOf, speciesName, speciesTypes } from '@ss-link/family-pokemon';
import { Hp, MonBanner, MonSheet, PartyList, type Shows, useEvYields, useGameNames, useShows, useSprites } from '@ss-link/family-pokemon/ui';
import { useEffect, useState } from 'react';
import type { EncounterMsg, EncounterPanelMessage, EncounterSide } from '../messages';
import { texts } from '../texts';
import { type EncounterSettings, useEncounterSettings } from './settings';

/**
 * El rival en combate, con lo que se ha elegido ver en Ajustes → Partida (`useEncounterSettings`). Fuera de combate, o
 * en un tipo de combate que no se quiere ver, no enseña nada. Todo el texto va como texto.
 */
export function EncounterPanel({ channel, locale, shows }: { channel: UiChannel<EncounterPanelMessage>; locale: Locale; shows(what: Shows): void }) {
  const [msg, setMsg] = useState<EncounterMsg | null>(null);
  const [settings] = useEncounterSettings();
  // Al montarse, aunque aún no haya combate: así los nombres de la ROM ya están cuando empieza uno.
  const names = useGameNames(channel, locale);
  useEffect(() => {
    // Por el canal van también los nombres y los sprites, que no son del combate.
    const sub = channel.on((m) => {
      if (typeof m === 'object' && m !== null && ('reason' in m || 'foes' in m)) setMsg(m);
    });
    return () => sub.dispose();
  }, [channel]);

  const fight = msg && 'foes' in msg && settings[msg.kind].show ? msg : null;
  useShows(shows, fight ? 'all' : 'nothing');
  if (!fight) return null;
  const { foes, kind } = fight;
  return kind === 'wild' ? (
    <Wild locale={locale} foes={foes} hidden={settings.wild.hidden} names={names} channel={channel} />
  ) : (
    <Trainers locale={locale} foes={foes} settings={settings.trainer} channel={channel} />
  );
}

/** Los salvajes, cada uno con su ficha abierta (`MonSheet`), sin lo que se ha ocultado. */
function Wild({
  locale,
  foes,
  hidden,
  names,
  channel,
}: {
  locale: Locale;
  foes: EncounterSide[];
  hidden: EncounterSettings['wild']['hidden'];
  names: GameNames;
  channel: UiChannel<EncounterPanelMessage>;
}) {
  const [evYields] = useEvYields();
  const t = texts[locale];
  const mons = foes.flatMap((side) => side.mons);
  const spriteOf = useSprites(channel, mons.map(lookOf));
  return (
    <>
      {mons.map((mon, i) => (
        <div key={`${mon.pid}-${i}`} className="encounter">
          <MonBanner locale={locale} types={hidden.includes('types') ? [] : speciesTypes(mon.species, mon.form, mon.generation)} sprite={spriteOf(lookOf(mon))}>
            <h2>{t.wildMon(speciesName(mon.species, locale))}</h2>
            {!hidden.includes('level') && <small>{t.level(mon.level)}</small>}
          </MonBanner>
          {!hidden.includes('hp') && (
            <p className="mon-life">
              <Hp locale={locale} hp={mon.hp} maxHp={mon.maxHp} />
              <span className="mon-hp">{`${mon.hp}/${mon.maxHp}`}</span>
            </p>
          )}
          <MonSheet locale={locale} mon={mon} level={mon.level} learnsets={channel} hidden={hidden} names={names} evYield={evYields} />
        </div>
      ))}
    </>
  );
}

/**
 * Un bloque por entrenador: su nombre y su equipo en una lista como «Tu equipo», con los que están en el campo marcados
 * y, si se ha elegido, los que aún no han salido como «?». Al pasar el ratón, la tarjeta, que se fija con un clic.
 */
function Trainers({
  locale,
  foes,
  settings,
  channel,
}: {
  locale: Locale;
  foes: EncounterSide[];
  settings: EncounterSettings['trainer'];
  channel: UiChannel<EncounterPanelMessage>;
}) {
  const [evYields] = useEvYields();
  return (
    <>
      {foes.map((side, i) => (
        <div key={i} className="encounter-trainer">
          <h2>{side.trainer ?? texts[locale].trainer}</h2>
          <PartyList
            locale={locale}
            mons={side.mons}
            channel={channel}
            hidden={settings.hidden}
            active={side.active}
            unseen={settings.hideUnseen ? side.mons.map((_, j) => j).filter((j) => !side.seen.includes(j)) : undefined}
            evYield={evYields}
            learnsets={channel}
          />
        </div>
      ))}
    </>
  );
}
