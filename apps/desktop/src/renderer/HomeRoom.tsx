// La sala desde la portada: los botones de arriba, que abren la tarjeta de la sala debajo. Esta sigue siendo la de la columna.
import { useEffect, useRef } from 'react';
import { useRoom, type RoomView } from './Room';

/** Para qué se ha abierto: crear una sala o entrar con un código. Dentro de la sala da igual. */
export type RoomForm = 'create' | 'join';

export function HomeRoom({ room, open, onOpen }: { room: RoomView; open: RoomForm | null; onOpen(form: RoomForm | null): void }) {
  const { state, peers } = useRoom(room);
  const box = useRef<HTMLDivElement>(null);
  const change = useRef(onOpen);
  change.current = onOpen;
  useEffect(() => {
    if (!open) return;
    const outside = (e: Event) => {
      const at = e.target as Element;
      if (!box.current?.contains(at) && !at.closest?.('#side')) change.current(null);
    };
    const escape = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      box.current?.querySelector<HTMLElement>('[aria-expanded=true]')?.focus();
      change.current(null);
    };
    document.addEventListener('pointerdown', outside);
    window.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', outside);
      window.removeEventListener('keydown', escape);
    };
  }, [open]);
  const button = (form: RoomForm, label: string, expanded = open === form) => (
    <button type="button" aria-expanded={expanded} aria-controls="side" onClick={() => onOpen(expanded ? null : form)}>
      {label}
    </button>
  );
  const outside = state.s === 'out' || state.s === 'refused';
  return (
    <div className="home-room" ref={box}>
      {outside ? (
        <>
          {button('create', 'Crear sala')}
          {button('join', 'Tengo un código')}
        </>
      ) : (
        button('create', state.s === 'in' && peers.length ? `En la sala con ${peers.length === 1 ? peers[0].name : `${peers.length} amigos`}` : `Sala ${state.code}`, open !== null)
      )}
    </div>
  );
}
