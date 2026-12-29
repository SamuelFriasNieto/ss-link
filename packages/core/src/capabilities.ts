import { type Disposable, type Key, type Unavailable, isUnavailable, unavailable } from './keys';
import type { Locale } from './locale';
import { texts } from './texts';

export type CapabilitySource = 'engine' | 'family';

/**
 * Registro de capacidades (ADR 0009): los motores y, como respaldo, las familias las ofrecen; las
 * funcionalidades las piden. Si hay varias, gana la del motor. Un plugin puede ofrecer un
 * `Unavailable` para explicar por qué una capacidad no está.
 */
export class CapabilityRegistry {
  private readonly providers = new Map<string, Partial<Record<CapabilitySource, unknown>>>();

  /** `locale`: el idioma del motivo cuando nadie ofrece una capacidad (ADR 0075). */
  constructor(private readonly locale: Locale = 'es') {}

  provide<T>(key: Key<T>, impl: T | Unavailable, source: CapabilitySource): Disposable {
    const entry = this.providers.get(key.id) ?? {};
    entry[source] = impl;
    this.providers.set(key.id, entry);
    return {
      dispose: () => {
        if (this.providers.get(key.id)?.[source] === impl) delete entry[source];
      },
    };
  }

  /**
   * Gana la primera implementación disponible (motor, luego familia). Un `Unavailable` del motor no
   * tapa la implementación genérica de la familia; si ninguna está disponible, gana el motivo más
   * específico (el del motor).
   */
  get<T>(key: Key<T>): T | Unavailable {
    const entry = this.providers.get(key.id) ?? {};
    const candidates = [entry.engine, entry.family].filter((c) => c !== undefined) as (T | Unavailable)[];
    return candidates.find((c) => !isUnavailable(c)) ?? candidates[0] ?? unavailable(texts[this.locale].noPlugin);
  }
}
