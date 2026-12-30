import { type KeyboardEvent, type MouseEvent, type RefObject, useEffect, useRef, useState } from 'react';

/**
 * Qué Pokémon de una lista tiene la tarjeta fija (ADR 0066). Un clic en su fila, o Intro, la fija, y la cierran la ✕
 * (`close`), Escape, otro clic en la misma o uno fuera de `box`. `rowOf` dice en qué fila está ahora lo fijado, o null si
 * ya no está o no se puede enseñar: entonces se cierra. Fijada con el ratón, las teclas siguen siendo del juego (Intro
 * suele ser Start); con el teclado, Intro y Espacio son de la tarjeta. Con `stay`, lo abierto va en su sitio, debajo de la
 * fila, y no tapa nada: pulsar fuera no lo cierra.
 */
export function usePin<K>(
  box: RefObject<HTMLElement | null>,
  rowOf: (key: K) => number | string | null,
  { onClose, stay = false }: { onClose?: () => void; stay?: boolean } = {},
) {
  const [pinned, setPinned] = useState<{ key: K } | null>(null);
  const byKeyboard = useRef(false);
  const at = pinned && rowOf(pinned.key);
  const isPinned = at !== null;
  const lost = pinned !== null && !isPinned;
  useEffect(() => {
    if (lost) setPinned(null);
  }, [lost]);

  /** Con el teclado, el foco vuelve a su fila; si no, queda libre para el juego. */
  const close = () => {
    const active = document.activeElement;
    if (byKeyboard.current) box.current?.querySelector<HTMLElement>('[data-pinned]')?.focus();
    else if (active instanceof HTMLElement && box.current?.contains(active)) active.blur();
    setPinned(null);
    onClose?.();
  };
  const latestClose = useRef(close);
  latestClose.current = close;
  useEffect(() => {
    if (!isPinned) return;
    const outside = (e: PointerEvent) => {
      if (!stay && !box.current?.contains(e.target as Node)) latestClose.current();
    };
    const escape = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') latestClose.current();
    };
    document.addEventListener('pointerdown', outside);
    window.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', outside);
      window.removeEventListener('keydown', escape);
    };
  }, [isPinned, box, stay]);

  /** Lo que lleva la fila `row`. `key`, lo que se fija al pulsarla; null si no tiene tarjeta que fijar. */
  const rowProps = (row: number | string, key: K | null) => {
    const mine = row === at;
    const toggle = (keyboard: boolean) => {
      if (mine) return close();
      if (key === null) return;
      byKeyboard.current = keyboard;
      setPinned({ key });
    };
    return {
      'data-pinned': mine || undefined,
      onClick: (e: MouseEvent) => {
        if (key !== null && !(e.target as Element).closest('.mon-card, .mon-more')) toggle(false);
      },
      onKeyDown: (e: KeyboardEvent) => {
        const enter = e.key === 'Enter' && e.target === e.currentTarget && key !== null && (stay || !isPinned || byKeyboard.current);
        if (enter) {
          e.preventDefault();
          if (!e.repeat) toggle(true);
        }
        // En la app, las teclas que nadie para son botones de la consola.
        if (enter || (mine && byKeyboard.current && (e.key === 'Enter' || e.key === ' '))) e.stopPropagation();
      },
      onKeyUp: (e: KeyboardEvent) => {
        if (mine && byKeyboard.current && e.key === ' ') e.stopPropagation();
      },
    };
  };
  return { at, close, rowProps };
}
