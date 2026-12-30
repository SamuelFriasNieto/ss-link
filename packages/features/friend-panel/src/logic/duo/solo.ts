// Los ajustes propios de los combates a solas (ADR 0047): dificultad e igualación cuando no hay pareja. Se guardan por
// partida, como la pareja, en `solo/<historia>-<ID>-<nombre en hex>.json`, y se validan al leerlos. Por la sala no viajan.
import type { Storage } from '@ss-link/core';
import type { DuoSettings, StoryRun } from '@ss-link/family-pokemon';
import { runFile } from './duo';
import { parseSettings } from './wire';

/** De fábrica, el juego tal cual: no se retiene ningún combate. */
const AS_IN_GAME: DuoSettings = { difficulty: 'Normal', bosses: null, trainers: null };

function parse(bytes: Uint8Array | null): DuoSettings | null {
  if (!bytes) return null;
  try {
    return parseSettings(JSON.parse(new TextDecoder().decode(bytes)));
  } catch {
    return null;
  }
}

export class Solo {
  /** De qué partida son `current`; '' sin partida. */
  private of = '';
  /** null sin partida o mientras se leen. */
  private current: DuoSettings | null = null;
  private run: StoryRun | null = null;
  private readonly listeners = new Set<() => void>();

  /** Sin almacenamiento, duran lo que la sesión. */
  constructor(private readonly storage: Storage | null) {}

  onChange(cb: () => void): { dispose(): void } {
    this.listeners.add(cb);
    return { dispose: () => this.listeners.delete(cb) };
  }

  /** Los de la partida cargada, o null si no hay (otro juego, la pantalla de título) o aún se están leyendo. */
  get settings(): DuoSettings | null {
    return this.current;
  }

  /** Al cambiar de partida, se leen los suyos. */
  follow(run: StoryRun | null): void {
    const key = run ? runFile('solo', run) : '';
    if (key === this.of) return;
    this.of = key;
    this.run = run;
    this.current = run && !this.storage ? { ...AS_IN_GAME } : null;
    this.changed();
    if (!run || !this.storage) return;
    const done = (settings: DuoSettings | null) => {
      if (this.of !== key) return; // ya es otra partida
      this.current = settings ?? { ...AS_IN_GAME };
      this.changed();
    };
    this.storage.get(key).then(
      (bytes) => done(parse(bytes)),
      () => done(null),
    );
  }

  /** Lo que pide la ventana: si no cuadra, o no hay partida, se ignora. */
  configure(value: unknown): void {
    const settings = parseSettings(value);
    if (!settings || !this.current || !this.run) return;
    this.current = settings;
    this.storage?.put(runFile('solo', this.run), new TextEncoder().encode(JSON.stringify(settings))).catch(() => {
      // Sin poder guardarlos, duran lo que la sesión.
    });
    this.changed();
  }

  private changed(): void {
    for (const cb of this.listeners) cb();
  }
}
