import { useEffect, useId, useRef, useState, useSyncExternalStore } from 'react';
import type { PartyMon } from '../gen4/pk4';
import type { MonField } from '../mon-fields';
import { speciesName } from '../species';
import { lookOf } from '../sprites';
import type { WirePartyMon } from '../wire';
import { MonSprite, type SpriteChannel, useSprites } from './MonSprite';
import { type ChartKind, type MonCard, MonSummary } from './MonSummary';
import type { LearnsetChannel } from './MoveList';
import { PinnedCard } from './PinnedCard';
import { useGameNames } from './useGameNames';

/** Dónde se recuerda si los IVs y EVs se ven como estrellas o como barras: la clave que ya usaba la versión publicada. */
export const CHART_STORAGE_KEY = 'status-panel.chart';

/** La elección de estrella o barras, una para todas las listas (la tuya y las de tus amigos). */
const chartStore = (() => {
  let current: ChartKind | null = null;
  const listeners = new Set<() => void>();
  const load = (): ChartKind => {
    try {
      return localStorage.getItem(CHART_STORAGE_KEY) === 'bars' ? 'bars' : 'star';
    } catch {
      return 'star';
    }
  };
  return {
    get: (): ChartKind => (current ??= load()),
    set(kind: ChartKind) {
      current = kind;
      try {
        localStorage.setItem(CHART_STORAGE_KEY, kind);
      } catch {
        // Sin almacenamiento, la elección dura hasta cerrar la ventana.
      }
      listeners.forEach((l) => l());
    },
    subscribe(l: () => void) {
      listeners.add(l);
      return () => void listeners.delete(l);
    },
  };
})();

/** La elección de estrella o barras, compartida por todas las tarjetas de la app (listas y paneles). */
export function useChartKind(): [ChartKind, (kind: ChartKind) => void] {
  return [useSyncExternalStore(chartStore.subscribe, chartStore.get), chartStore.set];
}

/** Lo que dibuja su tarjeta, o null: no la tienen los huevos ni lo que llega sin detalle (una versión anterior de la app). */
function cardOf(mon: PartyMon | WirePartyMon): MonCard | null {
  if (mon.egg) return null;
  if ('stats' in mon) return mon;
  return mon.details ? { species: mon.species, ...mon.details } : null;
}

/**
 * La barra de PS. Los colores salen de sus límites, como en el juego: verde con más de la mitad, amarilla con más de un
 * quinto, roja con el resto. Un valor justo en el límite cuenta como los de arriba: por eso el +1.
 */
function Hp({ hp, maxHp }: { hp: number; maxHp: number }) {
  const text = `PS ${hp} de ${maxHp}`;
  return <meter className="hp" aria-label={text} min={0} max={maxHp} low={Math.floor(maxHp / 5) + 1} high={Math.floor(maxHp / 2) + 1} optimum={maxHp} value={hp} />;
}

/**
 * Un equipo, el propio o el de un amigo: una fila por Pokémon con su sprite (que pide por el canal de la funcionalidad,
 * ADR 0035), su mote, su nivel, el objeto que lleva y sus PS. `hidden` quita datos de todas las filas y de la tarjeta
 * (sin ella, todo se ve; la celda de un dato oculto queda vacía para que la rejilla no se descoloque), `active` marca
 * los huecos que están en el campo y `unseen` pinta los que aún no se han desvelado con «?» en vez del icono y «???»
 * como nombre, sin nivel, objeto, PS, `title` ni tarjeta. Al pasar el ratón por uno (o llegar con el teclado) sale su tarjeta.
 * Ratón y foco guardan su hueco por separado, para que uno no cierre la tarjeta del otro, y el foco que pasa a la
 * tarjeta (al interruptor) no la cierra. Con `learnsets`, un clic (o Intro) la deja fija, con lo que aprende por nivel
 * (ADR 0066), hasta que se cierra: la ✕, Escape, otro clic en el mismo o uno fuera de la lista. Todo el texto va como texto: los motes nunca se interpretan como HTML.
 */
export function PartyList({
  mons,
  channel,
  hidden,
  active,
  unseen,
  evYield,
  learnsets,
}: {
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
}) {
  const [chart, setChart] = useChartKind();
  const [hovered, setHovered] = useState<number | null>(null);
  const [focused, setFocused] = useState<number | null>(null);
  /** El de la tarjeta fija: su hueco y su PID, para seguirlo si cambia de sitio. */
  const [pinned, setPinned] = useState<{ index: number; pid: number } | null>(null);
  /** Si se fijó con el teclado: entonces Intro y Espacio son para la tarjeta; si no, siguen siendo del juego. */
  const byKeyboard = useRef(false);
  const list = useRef<HTMLUListElement>(null);
  const baseId = useId();
  const names = useGameNames(channel);
  const spriteOf = useSprites(channel, mons.filter((_, i) => !unseen?.includes(i)).map(lookOf));

  // Un hueco que desaparece con el ratón encima no avisa con `mouseleave`: si el equipo vuelve a crecer, no debe
  // reaparecer su tarjeta abierta.
  useEffect(() => {
    if (hovered !== null && hovered >= mons.length) setHovered(null);
    if (focused !== null && focused >= mons.length) setFocused(null);
  }, [mons.length, hovered, focused]);

  const pinnedAt = !pinned ? -1 : mons[pinned.index]?.pid === pinned.pid ? pinned.index : mons.findIndex((m) => m.pid === pinned.pid);
  const isPinned = pinnedAt >= 0;
  const lost = pinned !== null && !isPinned;
  useEffect(() => {
    if (lost) setPinned(null);
  }, [lost]);

  /** Quita la fija sin dejar en su lugar la del ratón. Con el teclado, el foco vuelve a su Pokémon; si no, queda libre para el juego. */
  const close = () => {
    const active = document.activeElement;
    if (byKeyboard.current) list.current?.querySelector<HTMLElement>(`:scope > li:nth-child(${pinnedAt + 1})`)?.focus();
    else if (active instanceof HTMLElement && list.current?.contains(active)) active.blur();
    setHovered(null);
    setFocused(null);
    setPinned(null);
  };
  const toggle = (i: number, keyboard: boolean) => {
    if (i === pinnedAt) return close();
    byKeyboard.current = keyboard;
    setPinned({ index: i, pid: mons[i].pid });
  };
  const latestClose = useRef(close);
  latestClose.current = close;
  useEffect(() => {
    if (!isPinned) return;
    const outside = (e: PointerEvent) => {
      if (!list.current?.contains(e.target as Node)) latestClose.current();
    };
    const escape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') latestClose.current();
    };
    document.addEventListener('pointerdown', outside);
    window.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', outside);
      window.removeEventListener('keydown', escape);
    };
  }, [isPinned]);

  const shows = (f: MonField) => !hidden?.includes(f);
  const open = isPinned ? null : (hovered ?? focused);
  return (
    <ul className="party" ref={list}>
      {mons.map((mon, i) => {
        const masked = unseen?.includes(i) ?? false;
        const card = masked ? null : cardOf(mon);
        const item = names.item(mon.item ?? 0);
        const shown = open === i && card !== null;
        const canPin = learnsets !== undefined && card !== null;
        const cardId = `${baseId}-mon-${i}`;
        const facts = [shows('level') && `Nv. ${mon.level}`, shows('hp') && `PS ${mon.hp}/${mon.maxHp}`].filter(Boolean);
        const title = [`${mon.nickname} (${speciesName(mon.species)})`, ...facts].join(' · ');
        return (
          <li
            key={`${mon.pid}-${i}`}
            className={active?.includes(i) ? 'party-mon active' : 'party-mon'}
            aria-current={active?.includes(i) ? 'true' : undefined}
            tabIndex={0}
            title={masked || card || mon.egg ? undefined : title}
            aria-describedby={shown ? cardId : undefined}
            onClick={(e) => {
              if (canPin && !(e.target as Element).closest('.mon-card')) toggle(i, false);
            }}
            onKeyDown={(e) => {
              const enter = e.key === 'Enter' && e.target === e.currentTarget && canPin && (!isPinned || byKeyboard.current);
              if (enter) {
                e.preventDefault();
                if (!e.repeat) toggle(i, true);
              }
              // En la app, las teclas que nadie para son botones de la consola.
              if (enter || (i === pinnedAt && byKeyboard.current && (e.key === 'Enter' || e.key === ' '))) e.stopPropagation();
            }}
            onKeyUp={(e) => {
              if (i === pinnedAt && byKeyboard.current && e.key === ' ') e.stopPropagation();
            }}
            onMouseEnter={() => setHovered(i)}
            onMouseLeave={() => setHovered(null)}
            onFocus={() => setFocused(i)}
            onBlur={(e) => {
              // El foco que pasa a la tarjeta (al interruptor) sigue dentro: cerrarla lo perdería.
              if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setFocused(null);
            }}
          >
            {masked ? (
              <span className="mon-unknown" aria-hidden="true">
                ?
              </span>
            ) : (
              <MonSprite sprite={spriteOf(lookOf(mon))} />
            )}
            <span className="mon-name">{masked ? '???' : mon.egg ? 'Huevo' : mon.nickname}</span>
            {!mon.egg && (
              <>
                {/* Nivel y objeto, aunque se oculten, dejan su celda vacía: si no, la rejilla correría el resto. */}
                <span className="mon-level">{!masked && shows('level') ? `Nv. ${mon.level}` : null}</span>
                <span className="mon-item" title={masked || !shows('item') ? undefined : (item ?? undefined)}>
                  {masked || !shows('item') ? null : item}
                </span>
                {!masked && shows('hp') && (
                  <>
                    <Hp hp={mon.hp} maxHp={mon.maxHp} />
                    <span className="mon-hp">{`${mon.hp}/${mon.maxHp}`}</span>
                  </>
                )}
              </>
            )}
            {shown && <MonSummary mon={card} title={title} id={cardId} chart={chart} onChart={setChart} hidden={hidden} names={names} evYield={evYield} hint={canPin ? 'Clic: ver movimientos' : undefined} />}
            {i === pinnedAt && card && learnsets && (
              <PinnedCard mon={card} title={title} level={mon.level} learnsets={learnsets} onClose={close} chart={chart} onChart={setChart} hidden={hidden} names={names} evYield={evYield} />
            )}
          </li>
        );
      })}
    </ul>
  );
}
