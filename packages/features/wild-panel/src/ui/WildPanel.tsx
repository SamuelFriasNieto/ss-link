import type { UiChannel } from '@ss-link/core';
import { evYield, evYieldText, type MonLook, speciesName, type WildGroup, type WildMethod, type WildMon, type WildPeriod, type WildVariant } from '@ss-link/family-pokemon';
import { type DexState, MonSprite, MovesCard, PokeBallMark, type StripSlot, useEvYields, useGameNames, usePin, useShows, useSprites } from '@ss-link/family-pokemon/ui';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { NamedArea, WildMsg, WildPanelMessage } from '../messages';
import { bySpecies, canSearch, hereFirst, type Hit, searchAreas } from './search';

const METHODS: Record<WildMethod, string> = {
  grass: 'Hierba',
  surf: 'Surf',
  'rock-smash': 'Golpe Roca',
  'old-rod': 'Caña Vieja',
  'good-rod': 'Caña Buena',
  'super-rod': 'Supercaña',
};
const PERIODS: Record<WildPeriod, string> = {
  morning: 'Mañana',
  day: 'Día',
  night: 'Noche',
  spring: 'Primavera',
  summer: 'Verano',
  autumn: 'Otoño',
  winter: 'Invierno',
};
const VARIANTS: Record<WildVariant, string> = {
  swarm: 'Enjambre',
  'poke-radar': 'Pokéradar',
  daily: 'Pokémon del día',
};
/** Un método, una variante o un momento de un juego que esta versión de la app aún no conoce (ADR 0060). */
const methodName = (m: WildMethod): string => (Object.hasOwn(METHODS, m) ? METHODS[m] : 'Otros');
const variantName = (v: WildVariant): string => (Object.hasOwn(VARIANTS, v) ? VARIANTS[v] : 'Otros');
/** El método y, si solo es lo que cambia algo del juego, qué lo cambia y si es hoy. */
const groupName = ({ method, variant, active }: WildGroup): string =>
  variant ? `${methodName(method)} · ${variantName(variant)}${active === undefined ? '' : active ? ' (hoy)' : ' (hoy no)'}` : methodName(method);
const periodName = (p: WildPeriod): string | null => (Object.hasOwn(PERIODS, p) ? PERIODS[p] : null);

const NO_PLACE = 'Sitio sin nombre';

const lookOf = (species: number): MonLook => ({ species, form: 0, egg: false });
const levels = (m: Pick<WildMon, 'min' | 'max'>) => (m.min === m.max ? `Nv. ${m.min}` : `Nv. ${m.min}–${m.max}`);

/** Hasta cuántos sitios se enseñan: una búsqueda corta puede dar casi todos. */
const MAX_PLACES = 40;
/** Cuántas especies caben en la tira; el resto, en los detalles. */
const IN_STRIP = 6;
/** Dónde sale lo encontrado: el método, lo que lo cambia y, si no es siempre, las franjas. */
const hitWhere = ({ method, variant, periods }: Hit): string =>
  [groupName({ method, variant, mons: [] }), ...(periods ?? []).map(periodName)].filter(Boolean).join(' · ');
/** Cada fila, para saber cuál tiene la tarjeta fija: otro sitio u otro método es otra fila. */
const rowKey = (place: string | null, { method, variant, active }: Pick<WildGroup, 'method' | 'variant' | 'active'>, species: number) =>
  [place, method, variant, active, species].join('/');
const chanceOf = ([min, max]: Hit['chance']) => (min === max ? `${max} %` : `${min}–${max} %`);

/**
 * Los salvajes que pueden salir en el mapa donde está el jugador. En la tira, el sitio, las especies del primer método con su
 * probabilidad y el buscador. En la tarjeta, un grupo por método (y, aparte, lo que cambian un enjambre, el Pokéradar o los
 * Pokémon del día) con cada especie, sus niveles, su probabilidad, los objetos que puede llevar y, si se quiere
 * (`useEvYields`), los puntos de esfuerzo que da al derrotarlo; mientras se busca, en su lugar, lo encontrado: cada especie una
 * vez, con sus sitios. Un clic en una especie enseña lo que aprende por nivel (ADR 0066). Sin nada que enseñar, no pinta nada.
 */
export function WildPanel({ channel, slot }: { channel: UiChannel<WildPanelMessage>; slot: StripSlot }) {
  const [msg, setMsg] = useState<WildMsg | null>(null);
  const names = useGameNames(channel);
  const [evYields] = useEvYields();
  const [query, setQuery] = useState('');
  /** Los de todos los mapas: undefined hasta que llegan, null si no se pueden leer. Se piden al empezar a buscar. */
  const [areas, setAreas] = useState<NamedArea[] | null>();
  const asked = useRef(false);
  const searching = query.trim() !== '';
  const search = (text: string) => {
    if (!searching && text.trim() !== '' && !areas && !asked.current) {
      asked.current = true;
      setAreas(undefined);
      channel.post({ t: 'areas' });
    }
    if ((text.trim() !== '') !== searching) slot.open(!searching);
    setQuery(text);
  };
  useEffect(() => {
    // Por el canal van también los nombres, los sprites y los de todos los mapas, que no son de los salvajes.
    const sub = channel.on((m) => {
      if (typeof m === 'object' && m !== null && ('reason' in m || 'groups' in m)) setMsg(m);
      else if (typeof m === 'object' && m !== null && 'areas' in m) {
        asked.current = false;
        setAreas(m.areas);
      }
    });
    return () => sub.dispose();
  }, [channel]);
  const here = msg && 'groups' in msg ? msg.place : null;
  const groups = msg && 'groups' in msg ? msg.groups : [];
  const found = useMemo(() => (areas && searching ? searchAreas(areas, query, names.item) : []), [areas, searching, query, names]);
  const shown = useMemo(() => bySpecies(hereFirst(found, here).slice(0, MAX_PLACES), here), [found, here]);
  const species = [...new Set([...groups.flatMap((g) => g.mons.map((m) => m.species)), ...shown.map((s) => s.species)])];
  const spriteOf = useSprites(channel, species.map(lookOf));

  const foundKey = (species: number) => `buscado/${species}`;
  const keys = searching ? shown.map((s) => foundKey(s.species)) : groups.flatMap((g) => g.mons.map((m) => rowKey(here, g, m.species)));
  const lists = useRef<HTMLDivElement>(null);
  const pin = usePin<string>(lists, (key) => (keys.includes(key) ? key : null));
  // Al cerrar la tarjeta se acaba la búsqueda y se suelta la especie fijada.
  const isOpen = slot.card !== null;
  const wasOpen = useRef(isOpen);
  const unpin = pin.close;
  useEffect(() => {
    if (wasOpen.current && !isOpen) {
      setQuery('');
      unpin();
    }
    wasOpen.current = isOpen;
  }, [isOpen, unpin]);
  const ready = msg !== null && 'groups' in msg;
  useShows(slot, !ready ? 'nothing' : searching ? 'card' : 'some');

  if (!msg || 'reason' in msg) return null;
  const dex = msg.dex;
  /** Lo que dice la Pokédex de la partida (ADR 0061): nada si no se ha visto o no se puede leer. */
  const dexOf = (species: number): DexState | null =>
    dex?.caught.includes(species) ? 'caught' : dex?.seen.includes(species) ? 'seen' : null;
  const itemsText = (items: WildMon['items']) => items.map((it) => `${names.item(it.item) ?? `#${it.item}`} ${it.chance} %`).join(' · ');
  const nameOf = (species: number) => {
    const mark = dexOf(species);
    const evs = evYields ? evYield(species) : null;
    return (
      <span className="mon-name">
        {speciesName(species)}
        {mark && <PokeBallMark dex={mark} />}
        {evs && (
          <small className="mon-ev" title={`PE al derrotarlo: ${evYieldText(evs)}`}>
            {evYieldText(evs, 'short')}
          </small>
        )}
      </span>
    );
  };
  /** Lo que lleva una fila que se puede pulsar, y su tarjeta si está abierta. */
  const pressable = (key: string) => ({ tabIndex: 0, title: pin.at === key ? undefined : 'Clic: ver movimientos', ...pin.rowProps(key, key) });
  const movesOf = (key: string, species: number, from: number, title: string) =>
    pin.at === key && <MovesCard title={title} species={species} from={from} learnsets={channel} names={names} onClose={pin.close} />;

  const inStrip = groups[0]?.mons ?? [];
  const title = [msg.place ?? 'Salvajes', msg.period && periodName(msg.period)].filter(Boolean).join(' · ');
  return (
    <>
      <strong className="strip-title">{title}</strong>
      {inStrip.length > 0 && (
        <ul className="strip-mons" aria-label={`Salvajes: ${groupName(groups[0])}`}>
          {inStrip.slice(0, IN_STRIP).map((m, i) => {
            const mark = dexOf(m.species);
            return (
              <li key={`${m.species}-${i}`} title={`${speciesName(m.species)} · ${levels(m)}`}>
                <MonSprite sprite={spriteOf(lookOf(m.species))} />
                {mark && <PokeBallMark dex={mark} />}
                <small>{`${m.chance} %`}</small>
              </li>
            );
          })}
        </ul>
      )}
      {msg.search && (
        <input
          type="search"
          className="wild-search"
          aria-label="Buscar en todos los mapas"
          placeholder="Buscar Pokémon u objeto"
          title="Busca en todos los mapas del juego"
          value={query}
          onChange={(e) => search(e.target.value)}
        />
      )}
      {slot.card?.(
        <div ref={lists}>
          {searching ? (
            <>
              {!canSearch(query) ? (
                <p className="muted">Escribe al menos dos letras.</p>
              ) : areas === undefined ? (
                <p className="muted">Leyendo los mapas…</p>
              ) : areas === null ? (
                <p className="muted">No se pueden leer los salvajes de la ROM.</p>
              ) : (
                found.length === 0 && (
                  <p className="muted">
                    No sale en ninguna tabla de encuentros. Aquí no están los árboles, la Zona Safari, algunos enjambres, los regalos ni las evoluciones.
                  </p>
                )
              )}
              {shown.map(({ species, min, places }) => {
                const key = foundKey(species);
                return (
                  <section key={species} className="wild-found">
                    <div className="wild-species" {...pressable(key)}>
                      <MonSprite sprite={spriteOf(lookOf(species))} />
                      {nameOf(species)}
                      {movesOf(key, species, min, speciesName(species))}
                    </div>
                    <ul aria-label={speciesName(species)}>
                      {places.map(({ place, hit }) => (
                        <li key={rowKey(place, hit, species)} className="wild-place">
                          <span className="mon-name">{place ?? NO_PLACE}</span>
                          <span className="wild-where">
                            {place !== null && place === here && <strong className="wild-here">Estás aquí</strong>}
                            {[hitWhere(hit), itemsText(hit.items)].filter(Boolean).join(' · ')}
                          </span>
                          <span className="mon-level">{levels(hit)}</span>
                          <span className="mon-hp">{chanceOf(hit.chance)}</span>
                        </li>
                      ))}
                    </ul>
                  </section>
                );
              })}
              {found.length > MAX_PLACES && <p className="muted">{`Y ${found.length - MAX_PLACES} sitios más: escribe algo más para afinar.`}</p>}
            </>
          ) : (
            <>
              <h2>{title}</h2>
              {groups.length === 0 && <p className="muted">Aquí no salen Pokémon salvajes.</p>}
              {groups.map((g, i) => (
                <section key={`${g.method}-${i}`} className="wild-group">
                  <h3>{groupName(g)}</h3>
                  <ul className="party" aria-label={groupName(g)}>
                    {g.mons.map((m) => {
                      const key = rowKey(here, g, m.species);
                      const items = itemsText(m.items);
                      return (
                        <li key={key} className="wild-mon" {...pressable(key)}>
                          <MonSprite sprite={spriteOf(lookOf(m.species))} />
                          {nameOf(m.species)}
                          {items && (
                            <span className="mon-item" title={items}>
                              {items}
                            </span>
                          )}
                          <span className="mon-level">{levels(m)}</span>
                          <span className="mon-hp">{`${m.chance} %`}</span>
                          {movesOf(key, m.species, m.min, `${speciesName(m.species)} · ${levels(m)}`)}
                        </li>
                      );
                    })}
                  </ul>
                </section>
              ))}
            </>
          )}
        </div>,
      )}
    </>
  );
}
