import type { Disposable } from './keys';

type Handler<T> = (payload: T) => void;

/** Bus de eventos tipado. Un suscriptor que falla no impide que lleguen los demás. */
export class EventBus<E extends Record<string, unknown>> {
  private readonly handlers = new Map<keyof E, Set<Handler<never>>>();

  on<K extends keyof E>(name: K, handler: Handler<E[K]>): Disposable {
    const set = this.handlers.get(name) ?? new Set();
    set.add(handler as Handler<never>);
    this.handlers.set(name, set);
    return { dispose: () => set.delete(handler as Handler<never>) };
  }

  emit<K extends keyof E>(name: K, payload: E[K]): void {
    for (const h of this.handlers.get(name) ?? []) {
      try {
        (h as Handler<E[K]>)(payload);
      } catch (err) {
        console.error(`Error en un suscriptor de "${String(name)}":`, err);
      }
    }
  }
}
