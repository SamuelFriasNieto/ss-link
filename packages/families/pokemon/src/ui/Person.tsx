import type { Locale } from '@ss-link/core';
import { type ReactNode, useEffect, useRef } from 'react';
import type { PartyMon } from '../mon';
import { lookOf } from '../sprites';
import { texts } from '../texts';
import type { WirePartyMon } from '../wire';
import { MonSprite, type SpriteChannel, useSprites } from './MonSprite';
import { Hp } from './PartyList';

const SILENT: SpriteChannel = { post() {}, on: () => ({ dispose() {} }) };

export interface PersonProps {
  locale: Locale;
  name: string;
  /** Junto al nombre: qué es para ti («tu pareja»). */
  tag?: string;
  /** Dónde está o, si no se sabe, a qué juega. */
  where?: string;
  /** Un aviso que no puede faltar, debajo. */
  note?: string;
  mons?: readonly (PartyMon | WirePartyMon)[];
  /** Los huecos de su equipo que están ahora en el campo. */
  active?: readonly number[];
  /** Por dónde pedir los dibujos de `mons`. */
  channel?: SpriteChannel;
  /** En una línea y sin las miniaturas: cuando hay mucha gente. */
  compact?: boolean;
  /** Un botón a la vista, bajo el nombre. */
  action?: ReactNode;
  /** Lo que se ve debajo sin abrirla: lo que está esperando una respuesta. */
  below?: ReactNode;
  open?: boolean;
  /** Sin esto, no hay nada que abrir, ni flecha que lo diga. */
  onToggle?(): void;
  /** Lo que sale debajo al abrirla. */
  children?: ReactNode;
}

/**
 * Una persona de la sala (ADR 0022), tú o un amigo: la cara (su primer Pokémon), el nombre, el sitio y el equipo en
 * miniatura con sus PS. Al pulsarla se abre debajo lo demás, y las miniaturas se van: el equipo no sale dos veces.
 */
export function Person({
  locale,
  name,
  tag,
  where,
  note,
  mons = [],
  active,
  channel = SILENT,
  compact = false,
  action,
  below,
  open = false,
  onToggle,
  children,
}: PersonProps) {
  const t = texts[locale];
  const spriteOf = useSprites(channel, mons.map(lookOf));
  const row = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (open) row.current?.scrollIntoView?.({ block: 'nearest' });
  }, [open]);
  return (
    <div ref={row} className={`person${compact ? ' compact' : ''}${open ? ' open' : ''}`}>
      <div className="person-head">
        <span className="person-face" aria-hidden="true">
          {mons.length ? <MonSprite sprite={spriteOf(lookOf(mons[0]))} centered /> : (Array.from(name)[0] ?? '').toUpperCase()}
        </span>
        <div className="person-who">
          <span>
            {onToggle ? (
              <button type="button" className="person-name" aria-expanded={open} onClick={onToggle}>
                {name}
              </button>
            ) : (
              <span className="person-name">{name}</span>
            )}
            {tag && <small className="person-tag">{tag}</small>}
          </span>
          {where && <small className="person-where">{where}</small>}
          {action}
        </div>
        {!compact && !open && mons.length > 0 && (
          // Van encima del botón, para decir quién es cada uno al pasar el ratón: pulsarlas es pulsar a la persona.
          <span className="minis" onClick={onToggle}>
            {mons.map((mon, i) => (
              <span
                key={`${mon.pid}-${i}`}
                className={`mini-mon${!mon.egg && mon.hp === 0 ? ' fainted' : ''}${active?.includes(i) ? ' active' : ''}`}
                title={mon.egg ? t.egg : `${mon.nickname}, ${t.level(mon.level)}`}
              >
                <MonSprite sprite={spriteOf(lookOf(mon))} />
                {!mon.egg && <Hp locale={locale} hp={mon.hp} maxHp={mon.maxHp} />}
              </span>
            ))}
          </span>
        )}
        {onToggle && <span className="person-arrow" aria-hidden="true" onClick={onToggle} />}
      </div>
      {note && <p className="person-note">{note}</p>}
      {below}
      {open && <div className="person-more">{children}</div>}
    </div>
  );
}
