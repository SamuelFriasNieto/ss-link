import { type KeyboardEvent, type MouseEvent, type ReactNode, useEffect, useRef } from 'react';

/**
 * Un diálogo encima de la app, como la ventana Controles. Mientras está abierto, las teclas que se pulsan son suyas y no
 * llegan al juego; soltarlas sí, para que no se quede ninguna pegada. Esc es la respuesta de `onEscape`. Un clic en sus
 * botones funciona como siempre: el fondo solo evita perder el foco. Con el mando lo maneja la app (`data-pad`): A pulsa el
 * botón que tenga el foco, o el principal (`.primary`), y B es Esc.
 */
export function Dialog({ title, children, onEscape }: { title: string; children: ReactNode; onEscape: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    box.current?.focus();
    return () => {
      if (document.activeElement === document.body) before?.focus?.(); // al juego, casi siempre: si no, las teclas no harían nada
    };
  }, []);
  const keyDown = (e: KeyboardEvent) => {
    e.stopPropagation();
    if (e.key === 'Escape') onEscape();
  };
  // Un clic en el fondo no se lleva el foco: si no, las teclas volverían al juego con el diálogo abierto.
  const keepFocus = (e: MouseEvent) => {
    if (e.target !== e.currentTarget) return;
    e.preventDefault();
    box.current?.focus();
  };
  return (
    <div className="modal-backdrop" onMouseDown={keepFocus}>
      <div className="modal" role="dialog" aria-modal="true" data-pad aria-label={title} tabIndex={-1} ref={box} onKeyDown={keyDown}>
        <h2>{title}</h2>
        {children}
      </div>
    </div>
  );
}
