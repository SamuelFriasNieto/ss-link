import { useEffect, useId, useState, useSyncExternalStore } from 'react';
import type { PartyMon } from '../gen4/pk4';
import { itemName } from '../item';
import { speciesName } from '../species';
import { lookOf } from '../sprites';
import type { WirePartyMon } from '../wire';
import { MonSprite, type SpriteChannel, useSprites } from './MonSprite';
import { type ChartKind, type MonCard, MonSummary } from './MonSummary';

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
 * ADR 0035), su mote, su nivel, el objeto que lleva y sus PS. Al pasar el ratón por uno (o llegar con el teclado) sale su tarjeta. Ratón y
 * foco guardan su hueco por separado, para que uno no cierre la tarjeta del otro, y el foco que pasa a la tarjeta (al
 * interruptor) no la cierra. Todo el texto va como texto: los motes nunca se interpretan como HTML.
 */
export function PartyList({ mons, channel }: { mons: readonly (PartyMon | WirePartyMon)[]; channel: SpriteChannel }) {
  const [chart, setChart] = useChartKind();
  const [hovered, setHovered] = useState<number | null>(null);
  const [focused, setFocused] = useState<number | null>(null);
  const baseId = useId();
  const spriteOf = useSprites(channel, mons.map(lookOf));

  // Un hueco que desaparece con el ratón encima no avisa con `mouseleave`: si el equipo vuelve a crecer, no debe
  // reaparecer su tarjeta abierta.
  useEffect(() => {
    if (hovered !== null && hovered >= mons.length) setHovered(null);
    if (focused !== null && focused >= mons.length) setFocused(null);
  }, [mons.length, hovered, focused]);

  const open = hovered ?? focused;
  return (
    <ul className="party">
      {mons.map((mon, i) => {
        const card = cardOf(mon);
        const item = itemName(mon.item ?? 0);
        const shown = open === i && card !== null;
        const cardId = `${baseId}-mon-${i}`;
        const title = `${mon.nickname} (${speciesName(mon.species)}) · Nv. ${mon.level} · PS ${mon.hp}/${mon.maxHp}`;
        return (
          <li
            key={`${mon.pid}-${i}`}
            className="party-mon"
            tabIndex={0}
            title={card || mon.egg ? undefined : title}
            aria-describedby={shown ? cardId : undefined}
            onMouseEnter={() => setHovered(i)}
            onMouseLeave={() => setHovered(null)}
            onFocus={() => setFocused(i)}
            onBlur={(e) => {
              // El foco que pasa a la tarjeta (al interruptor) sigue dentro: cerrarla lo perdería.
              if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setFocused(null);
            }}
          >
            <MonSprite sprite={spriteOf(lookOf(mon))} />
            <span className="mon-name">{mon.egg ? 'Huevo' : mon.nickname}</span>
            {!mon.egg && (
              <>
                <span className="mon-level">{`Nv. ${mon.level}`}</span>
                <span className="mon-item" title={item ?? undefined}>
                  {item}
                </span>
                <Hp hp={mon.hp} maxHp={mon.maxHp} />
                <span className="mon-hp">{`${mon.hp}/${mon.maxHp}`}</span>
              </>
            )}
            {shown && <MonSummary mon={card} title={title} id={cardId} chart={chart} onChart={setChart} />}
          </li>
        );
      })}
    </ul>
  );
}
