import type { Locale, UiChannel } from '@ss-link/core';
import {
  type MonLook,
  speciesName,
  speciesTypes,
  type WildGroup,
  type WildMethod,
  type WildMon,
  type WildPeriod,
  type WildVariant,
} from '@ss-link/family-pokemon';
import {
  evFact,
  Facts,
  Fold,
  MonSprite,
  MoveList,
  PokeBallMark,
  type Shows,
  stepsTo,
  type Tile,
  TypeTags,
  useEvYields,
  useGameNames,
  usePin,
  useShows,
  useSprites,
  wayTo,
} from '@ss-link/family-pokemon/ui';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { NamedArea, WildMsg, WildPanelMessage } from '../messages';
import { type Texts, texts } from '../texts';
import { ExtrasPicker } from './ExtrasPicker';
import { useWildExtras } from './useWildExtras';
import { bySpecies, canSearch, hereFirst, type Hit, searchAreas } from './search';

/** Un método, una variante o un momento de un juego que esta versión de la app aún no conoce (ADR 0060). */
const methodName = (t: Texts, m: WildMethod): string => (Object.hasOwn(t.methods, m) ? t.methods[m] : t.other);
const variantName = (t: Texts, v: WildVariant): string => (Object.hasOwn(t.variants, v) ? t.variants[v] : t.other);
/** El método y, si solo es lo que cambia algo del juego, qué lo cambia y si es hoy; o qué día sale. Si no sale siempre, cuántas veces. */
const groupName = (t: Texts, { method, variant, active, rate, weekday }: Omit<WildGroup, 'mons'>): string => {
  const [yes, no] = variant === 'roaming' ? [t.isHere, t.isNotHere] : [t.today, t.notToday];
  const today = active === undefined ? '' : ` ${active ? yes : no}`;
  const name = [methodName(t, method), variant && `${variantName(t, variant)}${today}`, weekday !== undefined && t.weekdays[weekday]]
    .filter(Boolean)
    .join(' · ');
  return rate === undefined ? name : `${name} (${t.percent(`${rate}`)})`;
};
const periodName = (t: Texts, p: WildPeriod): string | null => (Object.hasOwn(t.periods, p) ? t.periods[p] : null);

const lookOf = (species: number): MonLook => ({ species, form: 0, egg: false });
const levels = (t: Texts, m: Pick<WildMon, 'min' | 'max'>) => t.level(m.min === m.max ? `${m.min}` : `${m.min}–${m.max}`);

/** Hasta cuántos sitios se enseñan: una búsqueda corta puede dar casi todos. */
const MAX_PLACES = 40;
/** Cuántos sprites asoman en un método plegado. */
const PEEK = 6;
/** Dónde sale lo encontrado: el método, lo que lo cambia y, si no es siempre, las franjas. */
const hitWhere = (t: Texts, { method, variant, rate, weekday, periods }: Hit): string =>
  [groupName(t, { method, variant, rate, weekday }), ...(periods ?? []).map((p) => periodName(t, p))].filter(Boolean).join(' · ');
/** Cada fila, para saber cuál está abierta: otro sitio u otro método es otra fila. */
const rowKey = (place: string | null, { method, variant, active, weekday }: Pick<WildGroup, 'method' | 'variant' | 'active' | 'weekday'>, species: number) =>
  [place, method, variant, active, weekday, species].join('/');
/** Una casilla exacta: cuánto hay que subir o bajar, y cuánto a los lados. */
const exactWay = (locale: Locale, at: Tile, { x, y }: Tile): string => {
  const legs: [boolean, Tile][] = [
    [y !== at.y, { x: at.x, y }],
    [x !== at.x, { x, y: at.y }],
  ];
  return (
    legs
      .filter(([moves]) => moves)
      .map(([, to]) => wayTo(locale, at, to))
      .join(', ') || wayTo(locale, at, at)
  );
};
/** Con decimales solo si los tiene: un enjambre deja a los demás en fracciones. */
const percent = (locale: Locale, min: number, max = min) =>
  texts[locale].percent(`${min === max ? '' : `${min.toLocaleString(locale)}–`}${max.toLocaleString(locale)}`);

/**
 * Los salvajes que pueden salir en el mapa donde está el jugador: el sitio, el buscador y las especies del primer método con sus
 * tipos, sus niveles, su probabilidad y su Poké Ball de la Pokédex. Los demás métodos, y lo que cambian un enjambre, el Pokéradar o los Pokémon
 * del día, van plegados. Al pulsar una especie se abre debajo lo demás: qué puede llevar, los puntos de esfuerzo que da (si se
 * quiere, `useEvYields`) y lo que aprende por nivel (ADR 0066). Mientras se busca, en su lugar, lo encontrado: cada especie una
 * vez, con sus sitios. Sin nada que enseñar, no pinta nada.
 */
export function WildPanel({ channel, locale, shows }: { channel: UiChannel<WildPanelMessage>; locale: Locale; shows(what: Shows): void }) {
  const t = texts[locale];
  const [msg, setMsg] = useState<WildMsg | null>(null);
  const names = useGameNames(channel, locale);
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
  const extras = useWildExtras();
  const asks = (g: Pick<WildGroup, 'extra'>) => g.extra === undefined || extras.has(g.extra);
  const all = msg && 'groups' in msg ? msg.groups : [];
  const groups = all.filter(asks);
  const everywhere = useMemo(() => (areas && searching ? searchAreas(areas, query, names.item, locale) : []), [areas, searching, query, names, locale]);
  const found = everywhere.map((p) => ({ ...p, hits: p.hits.filter(asks) })).filter((p) => p.hits.length > 0);
  const shown = bySpecies(hereFirst(found, here).slice(0, MAX_PLACES), here);
  const species = [...new Set([...groups.flatMap((g) => g.mons.map((m) => m.species)), ...shown.map((s) => s.species)])];
  const spriteOf = useSprites(channel, species.map(lookOf));

  const foundKey = (species: number) => `buscado/${species}`;
  const keys = searching ? shown.map((s) => foundKey(s.species)) : groups.flatMap((g) => g.mons.map((m) => rowKey(here, g, m.species)));
  const lists = useRef<HTMLDivElement>(null);
  const pin = usePin<string>(lists, (key) => (keys.includes(key) ? key : null), { stay: true });
  const ready = msg !== null && 'groups' in msg;
  useShows(shows, !ready ? 'nothing' : searching ? 'all' : 'some');

  if (!msg || 'reason' in msg) return null;
  const dex = msg.dex;
  const itemsText = (items: WildMon['items']) => items.map((it) => `${names.item(it.item) ?? `#${it.item}`}, ${percent(locale, it.chance)}`).join(' · ');
  /** Lo que dice la Pokédex de una especie (ADR 0061): capturada, solo vista o, si ni eso o no se puede leer, nada. */
  const mark = (species: number) =>
    dex?.caught.includes(species) ? (
      <PokeBallMark locale={locale} dex="caught" />
    ) : dex?.seen.includes(species) ? (
      <PokeBallMark locale={locale} dex="seen" />
    ) : null;
  /** Lo que lleva una fila que se puede pulsar. */
  const pressable = (key: string) => ({ tabIndex: 0, title: pin.at === key ? undefined : t.press, ...pin.rowProps(key, key) });
  /** Lo que se abre debajo de ella. */
  const more = (key: string, species: number, from: number, items = '') =>
    pin.at === key && (
      <div className="mon-more">
        <Facts of={[[t.mayHold, items], ...(evYields ? [evFact(locale, species, 0, names.generation)] : [])]} />
        <Fold title={t.learns}>
          <MoveList locale={locale} channel={channel} species={species} form={0} level={from} names={names} whole />
        </Fold>
      </div>
    );
  /** Las casillas donde sale, si se han pedido: de la más cercana a la más lejana. */
  const tilesOf = ({ tiles }: WildGroup) => {
    const { at } = msg;
    if (!tiles || !at || !extras.has('tiles')) return null;
    return (
      <ul className="wild-tiles" aria-label={t.tiles}>
        {tiles
          .toSorted((a, b) => stepsTo(at, a) - stepsTo(at, b))
          .map((tile) => (
            <li key={`${tile.x}/${tile.y}`}>{exactWay(locale, at, tile)}</li>
          ))}
      </ul>
    );
  };
  const monsOf = (g: WildGroup) => (
    <ul className="wild-list" aria-label={groupName(t, g)}>
      {g.mons.map((m) => {
        const key = rowKey(here, g, m.species);
        return (
          <li key={key} className="wild-mon" {...pressable(key)}>
            <MonSprite sprite={spriteOf(lookOf(m.species))} />
            <span className="mon-name">{speciesName(m.species, locale)}</span>
            {mark(m.species)}
            <TypeTags locale={locale} types={speciesTypes(m.species, 0, names.generation)} />
            <span className="mon-level">{levels(t, m)}</span>
            <span className="wild-chance">{percent(locale, m.chance)}</span>
            {more(key, m.species, m.min, itemsText(m.items))}
          </li>
        );
      })}
    </ul>
  );
  const [first, ...others] = groups;
  return (
    <>
      {!searching && (
        <header className="here-head">
          <h2>{msg.place ?? t.title}</h2>
          {msg.period && <small>{periodName(t, msg.period)}</small>}
        </header>
      )}
      {msg.search && (
        <input
          key="search"
          type="search"
          className="wild-search"
          aria-label={t.search.label}
          placeholder={t.search.placeholder}
          title={t.search.title}
          value={query}
          onChange={(e) => search(e.target.value)}
        />
      )}
      <div ref={lists}>
        {searching ? (
          <>
            {!canSearch(query) ? (
              <p className="muted">{t.search.tooShort}</p>
            ) : areas === undefined ? (
              <p className="muted">{t.search.reading}</p>
            ) : areas === null ? (
              <p className="muted">{t.search.unreadable}</p>
            ) : (
              found.length === 0 && <p className="muted">{everywhere.length > 0 ? t.search.onlyHidden : t.search.nothing}</p>
            )}
            {shown.map(({ species, min, places }) => {
              const key = foundKey(species);
              const sites = new Set(places.map((p) => p.place)).size;
              return (
                <section key={species} className="wild-found">
                  <div className="wild-species" {...pressable(key)}>
                    <MonSprite sprite={spriteOf(lookOf(species))} />
                    <h2 className="mon-name">{speciesName(species, locale)}</h2>
                    {mark(species)}
                    <TypeTags locale={locale} types={speciesTypes(species, 0, names.generation)} />
                    <small>{t.search.places(sites)}</small>
                    {more(key, species, min)}
                  </div>
                  <ul aria-label={speciesName(species, locale)}>
                    {places.map(({ place, hit }) => (
                      <li key={rowKey(place, hit, species)} className="wild-place">
                        <span className="mon-name">{place ?? t.search.noPlace}</span>
                        <span className="wild-where">
                          {place !== null && place === here && <strong className="wild-here">{t.search.here}</strong>}
                          {[hitWhere(t, hit), itemsText(hit.items)].filter(Boolean).join(' · ')}
                        </span>
                        <span className="mon-level">{levels(t, hit)}</span>
                        <span className="wild-chance">{percent(locale, ...hit.chance)}</span>
                      </li>
                    ))}
                  </ul>
                </section>
              );
            })}
            {found.length > MAX_PLACES && <p className="muted">{t.search.more(found.length - MAX_PLACES)}</p>}
          </>
        ) : (
          <>
            {!first && <p className="muted">{all.length > 0 ? t.extras.onlyHidden : t.noWild}</p>}
            {first && (
              <section className="wild-group">
                <h3>{groupName(t, first)}</h3>
                {monsOf(first)}
                {tilesOf(first)}
              </section>
            )}
            {others.map((g, i) => (
              <Fold
                key={`${here}/${g.method}/${g.variant}/${i}`}
                title={groupName(t, g)}
                peek={
                  <span className="fold-peek">
                    {[...new Set(g.mons.map((m) => m.species))].slice(0, PEEK).map((species) => (
                      <MonSprite key={species} sprite={spriteOf(lookOf(species))} />
                    ))}
                  </span>
                }
              >
                {monsOf(g)}
                {tilesOf(g)}
              </Fold>
            ))}
          </>
        )}
      </div>
      {msg.extras && msg.extras.length > 0 && <ExtrasPicker t={t} offered={msg.extras} chosen={extras} />}
    </>
  );
}
