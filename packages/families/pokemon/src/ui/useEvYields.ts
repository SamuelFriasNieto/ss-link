import { useSyncExternalStore } from 'react';

/** Dónde se recuerda si se enseñan los puntos de esfuerzo que dan los rivales y los salvajes. */
export const EV_YIELDS_STORAGE_KEY = 'sslink.evYields';

/** Una sola elección para toda la ventana: la comparten el panel del rival y el de salvajes. De fábrica, sí. */
const store = (() => {
  let current: boolean | null = null;
  const listeners = new Set<() => void>();
  const load = (): boolean => {
    try {
      return localStorage.getItem(EV_YIELDS_STORAGE_KEY) !== 'false';
    } catch {
      return true;
    }
  };
  return {
    get: (): boolean => (current ??= load()),
    set(on: boolean) {
      current = on;
      try {
        localStorage.setItem(EV_YIELDS_STORAGE_KEY, String(on));
      } catch {
        // Sin almacenamiento, la elección dura hasta cerrar la ventana.
      }
      listeners.forEach((l) => l());
    },
    subscribe(l: () => void) {
      listeners.add(l);
      return () => void listeners.delete(l);
    },
    reset: () => void (current = null),
  };
})();

/** Si se enseñan los puntos de esfuerzo que da cada rival o salvaje al derrotarlo, y cómo cambiarlo. */
export function useEvYields(): [boolean, (on: boolean) => void] {
  return [useSyncExternalStore(store.subscribe, store.get), store.set];
}

/** Olvida la elección recordada en el módulo: para los tests. */
export const resetEvYieldsForTests = (): void => store.reset();
