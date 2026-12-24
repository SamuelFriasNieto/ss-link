import type { UiChannel } from '@ss-link/core';
import { evYield, evYieldText, type MonLook, speciesName, type WildGroup, type WildMethod, type WildMon, type WildPeriod, type WildVariant } from '@ss-link/family-pokemon';
import { type DexState, MonSprite, MovesCard, PokeBallMark, useEvYields, useGameNames, usePin, useSprites } from '@ss-link/family-pokemon/ui';
import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import type { NamedArea, WildMsg, WildPanelMessage } from '../messages';
import { canSearch, type Hit, searchAreas } from './search';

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
/** Dónde sale lo encontrado: el método, lo que lo cambia y, si no es siempre, las franjas. */
const hitWhere = ({ method, variant, periods }: Hit): string =>
  [groupName({ method, variant, mons: [] }), ...(periods ?? []).map(periodName)].filter(Boolean).join(' · ');
/** Cada fila, para saber cuál tiene la tarjeta fija: otro sitio u otro método es otra fila. */
const rowKey = (place: string | null, { method, variant, active }: Pick<WildGroup, 'method' | 'variant' | 'active'>, species: number) =>
  [place, method, variant, active, species].join('/');
const chanceOf = ([min, max]: Hit['chance']) => (min === max ? `${max} %` : `${min}–${max} %`);

/**
 * Los salvajes que pueden salir en el mapa donde está el jugador: el sitio y la franja en el título, y un grupo por método
 * (y, aparte, lo que cambian un enjambre, el Pokéradar o los Pokémon del día) con cada especie, sus niveles, su probabilidad, los objetos que puede llevar y, si se quiere (`useEvYields`), los
 * puntos de esfuerzo que da al derrotarlo. Un clic en una fija una tarjeta con lo que aprende por nivel (ADR 0066). Con el buscador, donde salga lo que se escriba, por sitios, en lugar de los del mapa. Sin nada que enseñar, no pinta nada.
 */
export function WildPanel({ channel }: { channel: UiChannel<WildPanelMessage> }) {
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
  const groups = msg && 'groups' in msg ? msg.groups : [];
  const found = useMemo(() => (areas && searching ? searchAreas(areas, query, names.item) : []), [areas, searching, query, names]);
  const shown = found.slice(0, MAX_PLACES);
  const species = [...new Set(searching ? shown.flatMap((p) => p.hits.map((h) => h.species)) : groups.flatMap((g) => g.mons.map((m) => m.species)))];
  const spriteOf = useSprites(channel, species.map(lookOf));

  const here = msg && 'groups' in msg ? msg.place : null;
  const keys = searching
    ? shown.flatMap((p) => p.hits.map((h) => rowKey(p.place, h, h.species)))
    : groups.flatMap((g) => g.mons.map((m) => rowKey(here, g, m.species)));
  const lists = useRef<HTMLDivElement>(null);
  const pin = usePin<string>(lists, (key) => (keys.includes(key) ? key : null));

  if (!msg || 'reason' in msg) return null;
  const dex = msg.dex;
  /** Lo que dice la Pokédex de la partida (ADR 0061): nada si no se ha visto o no se puede leer. */
  const dexOf = (species: number): DexState | null =>
    dex?.caught.includes(species) ? 'caught' : dex?.seen.includes(species) ? 'seen' : null;
  const title = ['Salvajes', msg.place, msg.period && periodName(msg.period)].filter(Boolean).join(' · ');
  const row = (key: string, m: Pick<WildMon, 'species' | 'min' | 'max' | 'items'>, chance: string, where?: ReactNode) => {
    const mark = dexOf(m.species);
    const evs = evYields ? evYield(m.species) : null;
    const items = m.items.map((it) => `${names.item(it.item) ?? `#${it.item}`} ${it.chance} %`).join(' · ');
    return (
      <li
        key={key}
        className={where ? 'wild-mon wild-hit' : 'wild-mon'}
        tabIndex={0}
        title={pin.at === key ? undefined : 'Clic: ver movimientos'}
        {...pin.rowProps(key, key)}
      >
        <MonSprite sprite={spriteOf(lookOf(m.species))} />
        <span className="mon-name">
          {speciesName(m.species)}
          {mark && <PokeBallMark dex={mark} />}
          {evs && (
            <small className="mon-ev" title={`PE al derrotarlo: ${evYieldText(evs)}`}>
              {evYieldText(evs, 'short')}
            </small>
          )}
        </span>
        {where}
        {items && (
          <span className="mon-item" title={items}>
            {items}
          </span>
        )}
        <span className="mon-level">{levels(m)}</span>
        <span className="mon-hp">{chance}</span>
        {pin.at === key && <MovesCard title={`${speciesName(m.species)} · ${levels(m)}`} species={m.species} from={m.min} learnsets={channel} names={names} onClose={pin.close} />}
      </li>
    );
  };
  return (
    <>
      <h2>{title}</h2>
      {msg.search && (
        <input
          type="search"
          className="wild-search"
          aria-label="Buscar en todos los mapas"
          placeholder="Buscar Pokémon u objeto en todos los mapas"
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
                  No sale en ninguna tabla de encuentros. Aquí no están los árboles, la Zona Safari, algunos enjambres, los regalos ni las evoluciones.
                </p>
              )
            )}
            {shown.map(({ place, hits }) => (
              <section key={place ?? ''} className="wild-group">
                <h3>{place ?? NO_PLACE}</h3>
                <ul className="party" aria-label={place ?? NO_PLACE}>
                  {hits.map((h) => row(rowKey(place, h, h.species), h, chanceOf(h.chance), <span className="wild-where">{hitWhere(h)}</span>))}
                </ul>
              </section>
            ))}
            {found.length > shown.length && <p className="muted">{`Y ${found.length - shown.length} sitios más: escribe algo más para afinar.`}</p>}
          </>
        ) : (
          <>
            {groups.length === 0 && <p className="muted">Aquí no salen Pokémon salvajes.</p>}
            {groups.map((g, i) => (
              <section key={`${g.method}-${i}`} className="wild-group">
                <h3>{groupName(g)}</h3>
                <ul className="party" aria-label={groupName(g)}>
                  {g.mons.map((m) => row(rowKey(here, g, m.species), m, `${m.chance} %`))}
                </ul>
              </section>
            ))}
          </>
        )}
      </div>
    </>
  );
}
