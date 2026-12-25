import type { UiChannel } from '@ss-link/core';
import { type MonLook, speciesName, speciesTypes, type WildGroup, type WildMethod, type WildMon, type WildPeriod, type WildVariant } from '@ss-link/family-pokemon';
import { evFact, Facts, Fold, MonSprite, MoveList, PokeBallMark, type Shows, TypeTags, useEvYields, useGameNames, usePin, useShows, useSprites } from '@ss-link/family-pokemon/ui';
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
  'dark-grass': 'Hierba oscura',
  'shaking-grass': 'Hierba que se mueve',
  'dust-cloud': 'Nube de polvo',
  'bridge-shadow': 'Sombra en el puente',
  'rippling-surf': 'Surf en las ondas',
  'rippling-rod': 'Supercaña en las ondas',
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
/** Cuántos sprites asoman en un método plegado. */
const PEEK = 6;
/** Dónde sale lo encontrado: el método, lo que lo cambia y, si no es siempre, las franjas. */
const hitWhere = ({ method, variant, periods }: Hit): string =>
  [groupName({ method, variant, mons: [] }), ...(periods ?? []).map(periodName)].filter(Boolean).join(' · ');
/** Cada fila, para saber cuál está abierta: otro sitio u otro método es otra fila. */
const rowKey = (place: string | null, { method, variant, active }: Pick<WildGroup, 'method' | 'variant' | 'active'>, species: number) =>
  [place, method, variant, active, species].join('/');
/** Con decimales solo si los tiene: un enjambre deja a los demás en fracciones. */
const percent = (chance: number) => chance.toLocaleString('es');
const chanceOf = ([min, max]: Hit['chance']) => `${min === max ? '' : `${percent(min)}–`}${percent(max)} %`;

/**
 * Los salvajes que pueden salir en el mapa donde está el jugador: el sitio, el buscador y las especies del primer método con sus
 * tipos, sus niveles, su probabilidad y su Poké Ball de la Pokédex. Los demás métodos, y lo que cambian un enjambre, el Pokéradar o los Pokémon
 * del día, van plegados. Al pulsar una especie se abre debajo lo demás: qué puede llevar, los puntos de esfuerzo que da (si se
 * quiere, `useEvYields`) y lo que aprende por nivel (ADR 0066). Mientras se busca, en su lugar, lo encontrado: cada especie una
 * vez, con sus sitios. Sin nada que enseñar, no pinta nada.
 */
export function WildPanel({ channel, shows }: { channel: UiChannel<WildPanelMessage>; shows(what: Shows): void }) {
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
  const pin = usePin<string>(lists, (key) => (keys.includes(key) ? key : null), { stay: true });
  const ready = msg !== null && 'groups' in msg;
  useShows(shows, !ready ? 'nothing' : searching ? 'all' : 'some');

  if (!msg || 'reason' in msg) return null;
  const dex = msg.dex;
  const itemsText = (items: WildMon['items']) => items.map((it) => `${names.item(it.item) ?? `#${it.item}`}, ${it.chance} %`).join(' · ');
  /** Lo que dice la Pokédex de una especie (ADR 0061): capturada, solo vista o, si ni eso o no se puede leer, nada. */
  const mark = (species: number) =>
    dex?.caught.includes(species) ? <PokeBallMark dex="caught" /> : dex?.seen.includes(species) ? <PokeBallMark dex="seen" /> : null;
  /** Lo que lleva una fila que se puede pulsar. */
  const pressable = (key: string) => ({ tabIndex: 0, title: pin.at === key ? undefined : 'Pulsa para ver sus datos', ...pin.rowProps(key, key) });
  /** Lo que se abre debajo de ella. */
  const more = (key: string, species: number, from: number, items = '') =>
    pin.at === key && (
      <div className="mon-more">
        <Facts of={[['Puede llevar', items], ...(evYields ? [evFact(species)] : [])]} />
        <Fold title="Movimientos que aprende">
          <MoveList channel={channel} species={species} form={0} level={from} names={names} whole />
        </Fold>
      </div>
    );
  const monsOf = (g: WildGroup) => (
    <ul className="wild-list" aria-label={groupName(g)}>
      {g.mons.map((m) => {
        const key = rowKey(here, g, m.species);
        return (
          <li key={key} className="wild-mon" {...pressable(key)}>
            <MonSprite sprite={spriteOf(lookOf(m.species))} />
            <span className="mon-name">{speciesName(m.species)}</span>
            {mark(m.species)}
            <TypeTags types={speciesTypes(m.species)} />
            <span className="mon-level">{levels(m)}</span>
            <span className="wild-chance">{`${percent(m.chance)} %`}</span>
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
          <h2>{msg.place ?? 'Salvajes'}</h2>
          {msg.period && <small>{periodName(msg.period)}</small>}
        </header>
      )}
      {msg.search && (
        <input
          key="search"
          type="search"
          className="wild-search"
          aria-label="Buscar en todos los mapas"
          placeholder="Buscar Pokémon u objeto"
          title="Busca en todos los mapas del juego"
          value={query}
          onChange={(e) => search(e.target.value)}
        />
      )}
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
                  No sale en ninguna tabla de encuentros. Aquí no están los árboles, la Zona Safari, el Bosque Blanco, algunos enjambres, los errantes, los regalos ni las evoluciones.
                </p>
              )
            )}
            {shown.map(({ species, min, places }) => {
              const key = foundKey(species);
              const sites = new Set(places.map((p) => p.place)).size;
              return (
                <section key={species} className="wild-found">
                  <div className="wild-species" {...pressable(key)}>
                    <MonSprite sprite={spriteOf(lookOf(species))} />
                    <h2 className="mon-name">{speciesName(species)}</h2>
                    {mark(species)}
                    <TypeTags types={speciesTypes(species)} />
                    <small>{sites === 1 ? 'En 1 sitio' : `En ${sites} sitios`}</small>
                    {more(key, species, min)}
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
                        <span className="wild-chance">{chanceOf(hit.chance)}</span>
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
            {!first && <p className="muted">Aquí no salen Pokémon salvajes.</p>}
            {first && (
              <section className="wild-group">
                <h3>{groupName(first)}</h3>
                {monsOf(first)}
              </section>
            )}
            {others.map((g, i) => (
              <Fold
                key={`${here}/${g.method}/${g.variant}/${i}`}
                title={groupName(g)}
                peek={
                  <span className="fold-peek">
                    {[...new Set(g.mons.map((m) => m.species))].slice(0, PEEK).map((species) => (
                      <MonSprite key={species} sprite={spriteOf(lookOf(species))} />
                    ))}
                  </span>
                }
              >
                {monsOf(g)}
              </Fold>
            ))}
          </>
        )}
      </div>
    </>
  );
}
