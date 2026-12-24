// Las notificaciones: lo que se dice un momento sobre el juego, arriba a la derecha de su hueco. Las mandan la propia app y
// las funcionalidades: estas, con un `notice` (y `failed` si algo ha ido mal) en cualquier mensaje de su canal, y la app
// escucha a todas. Es para lo que acaba de pasar: lo que sigue siendo cierto, o lleva botones, va en su panel.
import { useCallback, useEffect, useRef, useState } from 'react';

export interface Notice {
  id: number;
  text: string;
  /** Algo ha ido mal: otro color y más rato. */
  failed: boolean;
  /** Cuánto dura, en ms. */
  ms: number;
  /** La nueva quita a la anterior de la misma clase, en vez de apilarse (la velocidad, los estados). */
  kind?: string;
}

/** Las que se ven a la vez: con otra, se va la más antigua. */
const MAX = 4;

/** Lo que se tarda en leer un texto: de 3 a 12 s, y con un fallo 3 más. */
const readingMs = (text: string, failed: boolean) => Math.min(12_000, Math.max(3000, 1500 + text.length * 60)) + (failed ? 3000 : 0);

/** La notificación que trae un mensaje de una funcionalidad, si trae alguna. */
export function noticeIn(msg: unknown): { text: string; failed: boolean } | null {
  if (typeof msg !== 'object' || msg === null || !('notice' in msg)) return null;
  if (typeof msg.notice !== 'string' || msg.notice === '') return null;
  return { text: msg.notice, failed: 'failed' in msg && msg.failed === true };
}

export type Notify = (text: string, options?: { failed?: boolean; ms?: number; kind?: string }) => void;

export function useNotices(): { notices: Notice[]; notify: Notify; clear: () => void } {
  const [notices, setNotices] = useState<Notice[]>([]);
  const last = useRef(0);
  const timers = useRef(new Set<ReturnType<typeof setTimeout>>());
  useEffect(() => {
    const running = timers.current;
    return () => running.forEach(clearTimeout);
  }, []);
  const notify = useCallback<Notify>((text, { failed = false, ms = readingMs(text, failed), kind } = {}) => {
    const id = ++last.current;
    setNotices((now) => [...now.filter((n) => kind === undefined || n.kind !== kind), { id, text, failed, ms, kind }].slice(-MAX));
    const timer = setTimeout(() => {
      timers.current.delete(timer);
      setNotices((now) => now.filter((n) => n.id !== id));
    }, ms);
    timers.current.add(timer);
  }, []);
  const clear = useCallback(() => setNotices([]), []);
  return { notices, notify, clear };
}
