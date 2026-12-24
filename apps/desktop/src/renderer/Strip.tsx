// La tira bajo el juego y su tarjeta (ADR 0022): lo de donde estás o el rival en combate, y los detalles, flotando sobre el
// hueco del juego. La app decide qué se ve junto; cada funcionalidad pinta lo suyo en los dos sitios (`StripSlot`).
import type { PlacedScreen } from '@ss-link/core';
import type { StripShows, StripSlot } from '@ss-link/family-pokemon/ui';
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { placeCard } from './card-place';
import { useFocusBack } from './focus-back';

export interface StripOptions {
  /** Las que tiene este juego, en su orden. */
  ids: readonly string[];
  /** Las quitadas en Ajustes → Disposición: siguen montadas, para no perderse lo que llegue. */
  hidden: readonly string[];
  /** Con un diálogo de la app abierto, Escape es suyo. */
  suspended: boolean;
  focusGame(): void;
}

export function useStrip({ ids, hidden, suspended, focusGame }: StripOptions) {
  const [shows, setShows] = useState<Readonly<Record<string, StripShows>>>({});
  const [open, setOpen] = useState(false);
  /** El hueco de cada una en la tarjeta, mientras está abierta. */
  const [places, setPlaces] = useState<Readonly<Record<string, HTMLElement | null>>>({});
  const card = useRef<HTMLDivElement>(null);
  const toGame = useFocusBack<HTMLDivElement>(focusGame, card);

  const visible = ids.filter((id) => !hidden.includes(id));
  const active = visible.filter((id) => (shows[id] ?? 'nothing') !== 'nothing');
  /** La que se queda con todo: el rival en combate. */
  const alone = active.find((id) => shows[id] === 'all') ?? null;
  const cardAlone = alone ?? active.find((id) => shows[id] === 'card') ?? null;

  // La tarjeta abierta era de otra cosa: al empezar o acabar un combate se cierra, y sin nada que enseñar, también.
  const empty = active.length === 0;
  useLayoutEffect(() => setOpen(false), [alone, empty]);

  const latest = useRef({ suspended, focusGame });
  latest.current = { suspended, focusGame };
  useEffect(() => {
    if (!open) return;
    const outside = (e: PointerEvent) => {
      const target = e.target as Element;
      // Jugar con la táctil no la cierra: por eso no la tapa.
      if (!card.current?.contains(target) && !toGame.ref.current?.contains(target) && !target.closest?.('[data-touch]')) setOpen(false);
    };
    const escape = (e: KeyboardEvent) => {
      // Primero se cierra lo fijado dentro (usePin).
      if (e.key !== 'Escape' || latest.current.suspended || card.current?.querySelector('[data-pinned]')) return;
      setOpen(false);
      latest.current.focusGame();
    };
    document.addEventListener('pointerdown', outside);
    window.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', outside);
      window.removeEventListener('keydown', escape);
    };
  }, [open, toGame.ref]);

  const key = ids.join();
  /** Lo que no cambia de cada una: si cambiara en cada pintada, React quitaría y pondría su hueco sin parar. */
  const own = useMemo(
    () =>
      Object.fromEntries(
        key.split(',').map((id) => [
          id,
          {
            place: (el: HTMLElement | null) => setPlaces((p) => ({ ...p, [id]: el })),
            shows: (what: StripShows) => setShows((s) => (s[id] === what ? s : { ...s, [id]: what })),
          },
        ]),
      ),
    [key],
  );
  const slotOf = (id: string): StripSlot => {
    const place = open && visible.includes(id) ? places[id] : null;
    return { card: place ? (content) => createPortal(content, place) : null, open: setOpen, shows: own[id].shows };
  };
  return { ids, visible, alone, cardAlone, empty, open, setOpen, card, own, slotOf, toGame, focusGame };
}
type StripState = ReturnType<typeof useStrip>;

/** `render` pinta la interfaz de cada funcionalidad con su sitio. */
export function Strip({ strip: s, render }: { strip: StripState; render(id: string, slot: StripSlot): ReactNode }) {
  return (
    // Lo que se elige en la tarjeta también pasa por aquí: para React, cuelga de la tira.
    <div id="strip" ref={s.toGame.ref} hidden={s.visible.length === 0} onChange={s.toGame.after(() => {})}>
      {s.ids.map((id) => (
        <div key={id} className="strip-part" data-feature={id} hidden={!s.visible.includes(id) || (s.alone !== null && s.alone !== id)}>
          {render(id, s.slotOf(id))}
        </div>
      ))}
      {!s.empty && (
        <button type="button" className="strip-more" aria-expanded={s.open} aria-controls="strip-card" onClick={() => s.setOpen(!s.open)}>
          {s.alone ? 'Ficha' : 'Detalles'}
        </button>
      )}
    </div>
  );
}

/** La tarjeta, sobre el hueco del juego. */
export function StripCard({ strip: s, screens, size }: { strip: StripState; screens: PlacedScreen[]; size: { width: number; height: number } }) {
  const { band, left, top, width, height } = placeCard(size, screens);
  // Pegada a la tira, o arriba del todo; mide lo que lleve dentro, hasta donde llega su sitio.
  const place = band ? { left, width, bottom: size.height - top - height, maxHeight: height } : { left, top, width, maxHeight: height };
  return (
    <div id="strip-card" ref={s.card} className={band ? 'band' : undefined} role="region" aria-label={s.alone ? 'Ficha' : 'Detalles'} style={place}>
      <button
        type="button"
        className="strip-close"
        aria-label="Cerrar"
        title="Cerrar"
        onClick={() => {
          s.setOpen(false);
          s.focusGame();
        }}
      >
        ✕
      </button>
      <div className="strip-card-scroll">
        {s.ids.map((id) => (
          <div key={id} ref={s.own[id].place} data-feature={id} hidden={!s.visible.includes(id) || (s.cardAlone !== null && s.cardAlone !== id)} />
        ))}
      </div>
    </div>
  );
}
