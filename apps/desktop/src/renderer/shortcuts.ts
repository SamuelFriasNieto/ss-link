// Atajos de la app: no son botones de la consola (esos están en input.ts).
import type { Disposable } from '@ss-link/core';
import { isTyping } from './input';

export type Shortcut = 'slower' | 'faster' | 'swap';

/** KeyboardEvent.code → atajo. Documentados en el README. */
const KEYS: Record<string, Shortcut> = { Comma: 'slower', Period: 'faster', KeyE: 'swap' };

export function listenShortcuts(target: EventTarget, run: (s: Shortcut) => void): Disposable {
  const onKey = (event: Event) => {
    const e = event as KeyboardEvent;
    const shortcut = KEYS[e.code];
    if (!shortcut || e.repeat || e.ctrlKey || e.altKey || e.metaKey || isTyping(e)) return;
    e.preventDefault();
    run(shortcut);
  };
  target.addEventListener('keydown', onKey);
  return { dispose: () => target.removeEventListener('keydown', onKey) };
}
