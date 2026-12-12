import { useEffect, useId, useState, useSyncExternalStore } from 'react';
import { type ChartKind, type MonCard, MonSummary } from './MonSummary';

/** Un Pokémon de la lista: su texto y su tarjeta, si la tiene (no la tienen los huevos ni lo que llega sin detalle). */
export interface PartyListItem {
  key: string;
  label: string;
  card: MonCard | null;
}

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

/**
 * Un equipo como lista. Al pasar el ratón por un Pokémon (o llegar con el teclado) sale su tarjeta. Ratón y foco
 * guardan su hueco por separado, para que uno no cierre la tarjeta del otro, y el foco que pasa a la tarjeta (al
 * interruptor) no la cierra. Todo el texto va como texto: los motes nunca se interpretan como HTML.
 */
export function PartyList({ items }: { items: PartyListItem[] }) {
  const [chart, setChart] = useChartKind();
  const [hovered, setHovered] = useState<number | null>(null);
  const [focused, setFocused] = useState<number | null>(null);
  const baseId = useId();

  // Un hueco que desaparece con el ratón encima no avisa con `mouseleave`: si el equipo vuelve a crecer, no debe
  // reaparecer su tarjeta abierta.
  useEffect(() => {
    if (hovered !== null && hovered >= items.length) setHovered(null);
    if (focused !== null && focused >= items.length) setFocused(null);
  }, [items.length, hovered, focused]);

  const open = hovered ?? focused;
  return (
    <ul className="party">
      {items.map((item, i) => {
        const shown = open === i && item.card !== null;
        const cardId = `${baseId}-mon-${i}`;
        return (
          <li
            key={item.key}
            className="party-mon"
            tabIndex={0}
            aria-describedby={shown ? cardId : undefined}
            onMouseEnter={() => setHovered(i)}
            onMouseLeave={() => setHovered(null)}
            onFocus={() => setFocused(i)}
            onBlur={(e) => {
              // El foco que pasa a la tarjeta (al interruptor) sigue dentro: cerrarla lo perdería.
              if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setFocused(null);
            }}
          >
            <span>{item.label}</span>
            {shown && item.card && <MonSummary mon={item.card} id={cardId} chart={chart} onChart={setChart} />}
          </li>
        );
      })}
    </ul>
  );
}
