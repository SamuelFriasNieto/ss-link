import type { Locale } from '@ss-link/core';
import { useEffect, useId, useRef, useState } from 'react';
import type { PartyMon } from '../mon';
import { speciesTypes } from '../types';
import { hidesLearnset, type MonField } from '../mon-fields';
import { speciesName } from '../species';
import { lookOf } from '../sprites';
import { texts } from '../texts';
import type { WirePartyMon } from '../wire';
import { MonSprite, type SpriteChannel, useSprites } from './MonSprite';
import { type MonCard, MonSummary } from './MonSummary';
import type { LearnsetChannel } from './MoveList';
import { PinnedCard } from './PinnedCard';
import { TypeTags } from './TypeTag';
import { useGameNames } from './useGameNames';
import { usePin } from './usePin';

/** Dónde estaba el ratón la última vez que se movió. Se mira siempre: una lista puede aparecer cuando ya está quieto. */
let mouse: { x: number; y: number } | null = null;
if (typeof window !== 'undefined') window.addEventListener('mousemove', (e) => (mouse = { x: e.clientX, y: e.clientY }), true);

/** Lo que dibuja su tarjeta, o null: no la tienen los huevos ni lo que llega sin detalle (una versión anterior de la app). */
function cardOf(mon: PartyMon | WirePartyMon): MonCard | null {
  if (mon.egg) return null;
  if ('stats' in mon) return mon;
  return mon.details ? { generation: mon.generation, species: mon.species, item: mon.item, ...mon.details } : null;
}

/**
 * La barra de PS. Los colores salen de sus límites, como en el juego: verde con más de la mitad, amarilla con más de un
 * quinto, roja con el resto. Un valor justo en el límite cuenta como los de arriba: por eso el +1.
 */
export function Hp({ locale, hp, maxHp }: { locale: Locale; hp: number; maxHp: number }) {
  const text = texts[locale].hpBar(hp, maxHp);
  return (
    <meter className="hp" aria-label={text} min={0} max={maxHp} low={Math.floor(maxHp / 5) + 1} high={Math.floor(maxHp / 2) + 1} optimum={maxHp} value={hp} />
  );
}

/**
 * Un equipo, el propio o el de un amigo: una fila por Pokémon con su sprite (que pide por el canal de la funcionalidad,
 * ADR 0035), su mote, su nivel, sus tipos, sus PS y el objeto que lleva. `hidden` quita datos de todas las filas y de la tarjeta
 * (sin ella, todo se ve; la celda de un dato oculto queda vacía para que la rejilla no se descoloque), `active` marca
 * los huecos que están en el campo y `unseen` pinta los que aún no se han desvelado con «?» en vez del icono y «???»
 * como nombre, sin nivel, tipos, objeto, PS, `title` ni tarjeta. Al pasar el ratón por uno (o llegar con el teclado) sale su tarjeta.
 * Ratón y foco guardan su hueco por separado, para que uno no cierre la tarjeta del otro, y el foco que pasa a la
 * tarjeta no la cierra. Con `learnsets`, un clic (o Intro) la deja fija, con lo que aprende por nivel
 * (ADR 0066), hasta que se cierra (`usePin`); no, si `hidden` oculta el nivel o los movimientos, que la lista revelaría.
 * Todo el texto va como texto: los motes nunca se interpretan como HTML.
 */
export function PartyList({
  locale,
  mons,
  channel,
  hidden,
  active,
  unseen,
  evYield,
  learnsets,
  learnsetNote,
}: {
  locale: Locale;
  mons: readonly (PartyMon | WirePartyMon)[];
  channel: SpriteChannel;
  /** Lo que no se enseña de ninguno (ver `MON_FIELDS`). Sin ella, todo. */
  hidden?: readonly MonField[];
  /** Los huecos que están ahora en el campo. */
  active?: readonly number[];
  /** Los huecos que aún no se han desvelado: se pintan como «?», sin tarjeta. */
  unseen?: readonly number[];
  /** Si las tarjetas llevan los puntos de esfuerzo que da cada uno al derrotarlo (los rivales). */
  evYield?: boolean;
  /** Por dónde pedir lo que aprende cada uno. Sin él, las tarjetas no se pueden fijar. */
  learnsets?: LearnsetChannel;
  /** Un aviso encima de lo que aprende cada uno: que la lista sale de otro juego. */
  learnsetNote?: string;
}) {
  const t = texts[locale];
  const [hovered, setHovered] = useState<number | null>(null);
  /** La fila que se ha puesto bajo el ratón quieto: su tarjeta sale cuando se mueva. */
  const waiting = useRef<number | null>(null);
  const [focused, setFocused] = useState<number | null>(null);
  const list = useRef<HTMLUListElement>(null);
  const baseId = useId();
  const names = useGameNames(channel, locale);
  const spriteOf = useSprites(channel, mons.filter((_, i) => !unseen?.includes(i)).map(lookOf));

  // Un hueco que desaparece con el ratón encima no avisa con `mouseleave`: si el equipo vuelve a crecer, no debe
  // reaparecer su tarjeta abierta.
  useEffect(() => {
    if (hovered !== null && hovered >= mons.length) setHovered(null);
    if (focused !== null && focused >= mons.length) setFocused(null);
  }, [mons.length, hovered, focused]);

  const canPin = (i: number) => learnsets !== undefined && !hidesLearnset(hidden) && !unseen?.includes(i) && cardOf(mons[i]) !== null;
  // Lo fijado es su hueco y su PID, para seguirlo si cambia de sitio. Al cerrarla no queda en su lugar la del ratón.
  const {
    at: pinnedAt,
    close,
    rowProps,
  } = usePin<{ index: number; pid: number }>(
    list,
    ({ index, pid }) => {
      const at = mons[index]?.pid === pid ? index : mons.findIndex((m) => m.pid === pid);
      return at >= 0 && canPin(at) ? at : null;
    },
    {
      onClose: () => {
        setHovered(null);
        setFocused(null);
      },
    },
  );

  const shows = (f: MonField) => !hidden?.includes(f);
  const open = pinnedAt !== null ? null : (hovered ?? focused);
  return (
    <ul className="party" ref={list}>
      {mons.map((mon, i) => {
        const masked = unseen?.includes(i) ?? false;
        const card = masked ? null : cardOf(mon);
        const { generation } = mon;
        const item = names.item(mon.item ?? 0, generation ?? 4);
        const shown = open === i && card !== null;
        const cardId = `${baseId}-mon-${i}`;
        const facts = [shows('level') && t.level(mon.level), shows('hp') && t.hp(mon.hp, mon.maxHp)].filter(Boolean);
        const look = lookOf(mon);
        const fainted = !masked && !mon.egg && shows('hp') && mon.hp === 0;
        const title = [`${mon.nickname} (${speciesName(mon.species, locale)})`, ...facts].join(' · ');
        return (
          <li
            key={`${mon.pid}-${i}`}
            className={`party-mon${active?.includes(i) ? ' active' : ''}${fainted ? ' fainted' : ''}`}
            aria-current={active?.includes(i) ? 'true' : undefined}
            tabIndex={0}
            title={masked || card || mon.egg ? undefined : title}
            aria-describedby={shown ? cardId : undefined}
            {...rowProps(i, canPin(i) ? { index: i, pid: mon.pid } : null)}
            onMouseEnter={(e) => {
              // Si no se ha movido, es la fila la que se ha puesto debajo (al abrir a alguien): la tarjeta taparía lo abierto.
              if (e.clientX === mouse?.x && e.clientY === mouse.y) waiting.current = i;
              else setHovered(i);
            }}
            onMouseMove={() => {
              if (waiting.current === i) setHovered(i);
              waiting.current = null;
            }}
            onMouseLeave={() => {
              waiting.current = null;
              setHovered(null);
            }}
            onFocus={() => setFocused(i)}
            onBlur={(e) => {
              // El foco que pasa a la tarjeta sigue dentro: cerrarla lo perdería.
              if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setFocused(null);
            }}
          >
            {masked ? (
              <span className="mon-unknown" aria-hidden="true">
                ?
              </span>
            ) : (
              <MonSprite sprite={spriteOf(look)} />
            )}
            {/* Lo que se oculte deja su celda vacía: si no, la rejilla correría el resto. */}
            <span className="mon-who">
              <span className="mon-name">{masked ? '???' : mon.egg ? t.egg : mon.nickname}</span>
              {!mon.egg && <span className="mon-level">{!masked && shows('level') ? t.level(mon.level) : null}</span>}
            </span>
            {!mon.egg && (
              <>
                <TypeTags locale={locale} types={masked || !shows('types') ? [] : speciesTypes(look.species, look.form, generation)} />
                <span className="mon-life">
                  {!masked && shows('hp') && (
                    <>
                      <Hp locale={locale} hp={mon.hp} maxHp={mon.maxHp} />
                      <span className="mon-hp">{`${mon.hp}/${mon.maxHp}`}</span>
                    </>
                  )}
                </span>
                <span className="mon-item" title={masked || !shows('item') ? undefined : (item ?? undefined)}>
                  {masked || !shows('item') ? null : item}
                </span>
              </>
            )}
            {shown && (
              <MonSummary
                locale={locale}
                mon={card}
                name={mon.nickname}
                level={mon.level}
                sprite={spriteOf(look)}
                id={cardId}
                hidden={hidden}
                names={names}
                evYield={evYield}
                hint={canPin(i) ? t.card.pinHint : undefined}
              />
            )}
            {i === pinnedAt && card && learnsets && (
              <PinnedCard
                locale={locale}
                mon={card}
                name={mon.nickname}
                sprite={spriteOf(look)}
                title={title}
                level={mon.level}
                learnsets={learnsets}
                note={learnsetNote}
                onClose={close}
                hidden={hidden}
                names={names}
                evYield={evYield}
              />
            )}
          </li>
        );
      })}
    </ul>
  );
}
