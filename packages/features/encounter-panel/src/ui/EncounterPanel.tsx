import type { UiChannel } from '@ss-link/core';
import { type GameNames, hidesLearnset, lookOf, type MonField, speciesName } from '@ss-link/family-pokemon';
import { Hp, MonSprite, MonSummary, PartyList, type StripSlot, TabbedCard, useChartKind, useEvYields, useGameNames, useShows, useSprites } from '@ss-link/family-pokemon/ui';
import { useEffect, useId, useState } from 'react';
import type { EncounterMsg, EncounterPanelMessage, EncounterSide } from '../messages';
import { type EncounterSettings, useEncounterSettings } from './settings';

/**
 * El rival en combate, con lo que se ha elegido ver en Ajustes → Juego (`useEncounterSettings`). Fuera de combate, o
 * en un tipo de combate que no se quiere ver, no enseña nada. En la tira, quién es y sus PS; en la tarjeta, su ficha. Todo el texto va como texto.
 */
export function EncounterPanel({ channel, slot }: { channel: UiChannel<EncounterPanelMessage>; slot: StripSlot }) {
  const [msg, setMsg] = useState<EncounterMsg | null>(null);
  const [settings] = useEncounterSettings();
  // Al montarse, aunque aún no haya combate: así los nombres de la ROM ya están cuando empieza uno.
  const names = useGameNames(channel);
  useEffect(() => {
    // Por el canal van también los nombres y los sprites, que no son del combate.
    const sub = channel.on((m) => {
      if (typeof m === 'object' && m !== null && ('reason' in m || 'foes' in m)) setMsg(m);
    });
    return () => sub.dispose();
  }, [channel]);

  const fight = msg && 'foes' in msg && settings[msg.kind].show ? msg : null;
  useShows(slot, fight ? 'all' : 'nothing');
  if (!fight) return null;
  const { foes, kind } = fight;
  return (
    <>
      <InStrip foes={foes} wild={kind === 'wild'} hidden={settings[kind].hidden} hideUnseen={kind === 'trainer' && settings.trainer.hideUnseen} channel={channel} />
      {slot.card?.(
        kind === 'wild' ? (
          <Wild foes={foes} hidden={settings.wild.hidden} names={names} channel={channel} />
        ) : (
          <Trainers foes={foes} settings={settings.trainer} channel={channel} />
        ),
      )}
    </>
  );
}

/** El resumen: cada salvaje con su nivel y sus PS, o cada entrenador con su equipo en pequeño, sin lo que se ha ocultado. */
function InStrip({ foes, wild, hidden, hideUnseen, channel }: { foes: EncounterSide[]; wild: boolean; hidden: MonField[]; hideUnseen: boolean; channel: UiChannel<EncounterPanelMessage> }) {
  const isSeen = (side: EncounterSide, i: number) => !hideUnseen || side.seen.includes(i);
  const spriteOf = useSprites(channel, foes.flatMap((side) => side.mons.filter((_, i) => isSeen(side, i))).map(lookOf));
  if (wild)
    return foes
      .flatMap((side) => side.mons)
      .map((mon, i) => (
        <div key={`${mon.pid}-${i}`} className="strip-foe">
          <MonSprite sprite={spriteOf(lookOf(mon))} />
          <strong className="strip-title">{speciesName(mon.species)} salvaje</strong>
          {!hidden.includes('level') && <small>{`Nv. ${mon.level}`}</small>}
          {!hidden.includes('hp') && <Hp hp={mon.hp} maxHp={mon.maxHp} />}
        </div>
      ));
  return foes.map((side, i) => (
    <div key={i} className="strip-foe">
      <strong className="strip-title">{side.trainer ?? 'Entrenador'}</strong>
      <span className="strip-team">
        {side.mons.map((mon, j) =>
          isSeen(side, j) ? (
            <MonSprite key={j} sprite={spriteOf(lookOf(mon))} />
          ) : (
            <span key={j} className="mon-unknown" aria-hidden="true">
              ?
            </span>
          ),
        )}
      </span>
    </div>
  ));
}

/**
 * Los salvajes, con su tarjeta abierta (las gráficas debajo de la tabla, para que quepa en la columna) y, si lo oculto no
 * lo impide, la pestaña de lo que aprende por nivel (ADR 0066).
 */
function Wild({ foes, hidden, names, channel }: { foes: EncounterSide[]; hidden: EncounterSettings['wild']['hidden']; names: GameNames; channel: UiChannel<EncounterPanelMessage> }) {
  const [chart, setChart] = useChartKind();
  const [evYields] = useEvYields();
  const baseId = useId();
  return (
    <>
      {foes.flatMap((side) => side.mons).map((mon, i) => {
        const facts = [!hidden.includes('level') && `Nv. ${mon.level}`, !hidden.includes('hp') && `PS ${mon.hp}/${mon.maxHp}`].filter(Boolean);
        const card = { mon, chart, onChart: setChart, layout: 'inline', hidden, names, evYield: evYields } as const;
        return (
          <div key={`${mon.pid}-${i}`} className="encounter">
            <h2>{speciesName(mon.species)} salvaje</h2>
            {facts.length > 0 && <p className="mono">{facts.join(' · ')}</p>}
            {hidesLearnset(hidden) ? <MonSummary id={`${baseId}-${i}`} {...card} /> : <TabbedCard level={mon.level} learnsets={channel} {...card} />}
          </div>
        );
      })}
    </>
  );
}

/**
 * Un bloque por entrenador: su nombre y su equipo en una lista como «Tu equipo», con los que están en el campo marcados
 * y, si se ha elegido, los que aún no han salido como «?». Al pasar el ratón, la tarjeta, que se fija con un clic.
 */
function Trainers({ foes, settings, channel }: { foes: EncounterSide[]; settings: EncounterSettings['trainer']; channel: UiChannel<EncounterPanelMessage> }) {
  const [evYields] = useEvYields();
  return (
    <>
      {foes.map((side, i) => (
        <div key={i} className="encounter-trainer">
          <h2>{side.trainer ?? 'Entrenador'}</h2>
          <PartyList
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
