// A quién sigues (ADR 0048): lo eligen los botones del panel y lo usa lo que se dibuja encima del juego, que van en sitios
// distintos de la ventana. Dura lo que la sesión: no se guarda.
import { useSyncExternalStore } from 'react';

let ids: readonly string[] = [];
const listeners = new Set<() => void>();
const set = (next: readonly string[]) => {
  ids = next;
  listeners.forEach((l) => l());
};

/** Los ids de los amigos seguidos, en el orden en que se siguieron: ese orden da su color. */
export const followed = (): readonly string[] => ids;

export function toggleFollow(id: string): void {
  set(ids.includes(id) ? ids.filter((i) => i !== id) : [...ids, id]);
}

/** Deja de seguir a quien ya no está en la sala. */
export function keepOnly(present: ReadonlySet<string>): void {
  if (ids.some((id) => !present.has(id))) set(ids.filter((id) => present.has(id)));
}

/** Para los tests. */
export const resetFollowed = (): void => set([]);

export function useFollowed(): readonly string[] {
  return useSyncExternalStore(
    (l) => (listeners.add(l), () => listeners.delete(l)),
    followed,
  );
}
