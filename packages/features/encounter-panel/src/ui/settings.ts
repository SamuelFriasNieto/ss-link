// Qué se ve del rival, por tipo de combate. Es del panel, no de la app: lo guarda la ventana en su propia clave, y lo
// comparten el panel y su parte de Ajustes → Partida (que solo está montada mientras se ve). Se guarda lo oculto, no lo
// visible (ver `MON_FIELDS`): un dato que se añada más adelante sale visible sin tocar lo guardado.
import { type MonField, parseHiddenFields } from '@ss-link/family-pokemon';
import { useSyncExternalStore } from 'react';

export const ENCOUNTER_STORAGE_KEY = 'sslink.encounter';

export interface EncounterSettings {
  /** Contra salvajes. Sin `show`, el panel no enseña nada en ese combate. */
  wild: { show: boolean; hidden: MonField[] };
  /** Contra entrenadores; `hideUnseen` pinta como «?» los que aún no han salido al campo. */
  trainer: { show: boolean; hidden: MonField[]; hideUnseen: boolean };
}

/** De fábrica: los salvajes con todo, como antes; los entrenadores no se ven, y si se activan, sin desvelar a nadie. */
export const DEFAULT_SETTINGS: EncounterSettings = {
  wild: { show: true, hidden: [] },
  trainer: { show: false, hidden: [], hideUnseen: true },
};

const record = (v: unknown): Record<string, unknown> => (typeof v === 'object' && v !== null ? (v as Record<string, unknown>) : {});
const bool = (v: unknown, fallback: boolean) => (typeof v === 'boolean' ? v : fallback);

/** Lo guardado, dato a dato: lo que no cuadra vuelve al de fábrica. */
export function parseEncounterSettings(v: unknown): EncounterSettings {
  const wild = record(record(v).wild);
  const trainer = record(record(v).trainer);
  const d = DEFAULT_SETTINGS;
  return {
    wild: { show: bool(wild.show, d.wild.show), hidden: parseHiddenFields(wild.hidden) ?? d.wild.hidden },
    trainer: {
      show: bool(trainer.show, d.trainer.show),
      hidden: parseHiddenFields(trainer.hidden) ?? d.trainer.hidden,
      hideUnseen: bool(trainer.hideUnseen, d.trainer.hideUnseen),
    },
  };
}

const store = (() => {
  let current: EncounterSettings | null = null;
  const listeners = new Set<() => void>();
  const load = (): EncounterSettings => {
    try {
      const raw = localStorage.getItem(ENCOUNTER_STORAGE_KEY);
      return parseEncounterSettings(raw === null ? null : JSON.parse(raw));
    } catch {
      return DEFAULT_SETTINGS;
    }
  };
  return {
    get: (): EncounterSettings => (current ??= load()),
    set(next: EncounterSettings) {
      current = next;
      try {
        localStorage.setItem(ENCOUNTER_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Sin almacenamiento, la elección dura hasta cerrar la ventana.
      }
      listeners.forEach((l) => l());
    },
    subscribe(l: () => void) {
      listeners.add(l);
      return () => void listeners.delete(l);
    },
    reset() {
      current = null;
    },
  };
})();

/** Los ajustes y cómo cambiarlos, los mismos para todos los que los usan en la ventana. */
export function useEncounterSettings(): [EncounterSettings, (next: EncounterSettings) => void] {
  return [useSyncExternalStore(store.subscribe, store.get), store.set];
}

/** Para los tests: olvida lo leído, para volver a leer lo guardado. */
export const resetEncounterSettingsForTests = () => store.reset();
