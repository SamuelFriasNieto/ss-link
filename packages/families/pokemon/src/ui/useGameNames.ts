import type { Disposable, Locale } from '@ss-link/core';
import { useEffect, useMemo, useRef, useSyncExternalStore } from 'react';
import { type GameNames, gameNames, type NamesMsg, type NamesRequest } from '../names';

/** El canal de una funcionalidad, visto por quien solo pide los nombres del juego por él. */
export interface NamesChannel {
  post(m: NamesRequest): void;
  on(cb: (m: unknown) => void): Disposable;
}

type Lists = Partial<Omit<NamesMsg, 't'>>;
const KEYS = ['moves', 'abilities', 'items'] as const;

const isList = (x: unknown): x is readonly string[] => Array.isArray(x) && x.every((s) => typeof s === 'string');

/** Un `NamesMsg` (no su propia petición: trae alguna lista). Si alguna lista no es un array de strings ni null, o la generación no se conoce, se ignora entero. */
function parse(m: unknown): Lists | null {
  if (typeof m !== 'object' || m === null) return null;
  const o = m as Record<string, unknown>;
  if (o.t !== 'names' || !KEYS.some((k) => k in o)) return null;
  if (KEYS.some((k) => k in o && o[k] !== null && !isList(o[k]))) return null;
  if (o.generation !== undefined && o.generation !== 3 && o.generation !== 4 && o.generation !== 5 && o.generation !== 6) return null;
  return {
    generation: o.generation,
    moves: (o.moves as string[] | null) ?? null,
    abilities: (o.abilities as string[] | null) ?? null,
    items: (o.items as string[] | null) ?? null,
  };
}

const sameList = (a: readonly string[] | null | undefined, b: readonly string[] | null | undefined) =>
  (a ?? null) === (b ?? null) || (!!a && !!b && a.length === b.length && a.every((s, i) => s === b[i]));

/**
 * Los nombres salen de la ROM local y son los mismos en todos los canales de la ventana: un almacén para todos los
 * `useGameNames` (como `chartStore` en `PartyList`), con la última respuesta válida. Así una lista que se vuelve a
 * montar, o un canal que cambia de identidad en cada pintado, no pide ni parpadea.
 */
const store = (() => {
  let current: Lists = {};
  /** Hay una petición en curso (de algún hook): hasta que llegue una respuesta válida, nadie más la hace. */
  let pending: object | null = null;
  const listeners = new Set<() => void>();
  return {
    get: () => current,
    subscribe(l: () => void) {
      listeners.add(l);
      return () => void listeners.delete(l);
    },
    /** Una respuesta, pedida o no: si es distinta de la guardada, la sustituye. */
    accept(next: Lists) {
      pending = null;
      if (current.generation === next.generation && KEYS.every((k) => sameList(current[k], next[k]))) return;
      current = next;
      listeners.forEach((l) => l());
    },
    /** Un resguardo si le toca pedir a quien llama, null si no. */
    claim: () => (pending ? null : (pending = {})),
    /** Quien pidió se va sin respuesta: la petición no la contestará nadie, que la haga otro. Solo si sigue siendo la suya. */
    release(token: object) {
      if (pending === token) pending = null;
    },
    reset() {
      current = {};
      pending = null;
      listeners.forEach((l) => l());
    },
  };
})();

/** Solo para los tests: vacía lo guardado, para que no se contaminen entre sí. */
export const resetGameNamesForTests = store.reset;

/**
 * Los nombres de movimientos, habilidades y objetos tal como los escribe la ROM de quien los ve (ADR 0042). Los pide al
 * montarse (nunca porque cambie la identidad del canal, y no si otro ya los ha pedido); escucha en el canal que tenga.
 * Hasta que llegan (o si no se pueden leer) salen los de la app en ese idioma. Acepta una respuesta que llegue sin haberla pedido.
 */
export function useGameNames(channel: NamesChannel, locale: Locale): GameNames {
  const rom = useSyncExternalStore(store.subscribe, store.get);
  const latest = useRef(channel);
  latest.current = channel;
  useEffect(() => {
    const sub = channel.on((m) => {
      const lists = parse(m);
      if (lists) store.accept(lists);
    });
    return () => sub.dispose();
  }, [channel]);
  useEffect(() => {
    const token = store.claim();
    if (!token) return;
    latest.current.post({ t: 'names' });
    return () => store.release(token);
  }, []);
  return useMemo(() => gameNames(rom, locale), [rom, locale]);
}
