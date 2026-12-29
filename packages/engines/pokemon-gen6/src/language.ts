// El idioma de la partida: la ROM trae todos, y el juego usa el que se eligió al empezarla. No se sabe hasta que la carga.
import type { CoreEvents, EventBus } from '@ss-link/core';

export interface Language {
  /** El de ahora, por su número, o null si aún no se sabe. */
  now(): number | null;
  /** En cuanto se sepa. Si la sesión acaba antes, no contesta. */
  known(): Promise<number>;
  dispose(): void;
}

/** Se mira una vez de cada 30 fotogramas, y solo si alguien espera: en uno en el que no lee ningún panel (`apps/desktop/CLAUDE.md`). */
const EVERY = 30;
const TURN = 27;

export function gameLanguage(read: () => number | null, events: EventBus<CoreEvents>): Language {
  let waiting: ((language: number) => void)[] = [];
  const watch = events.on('frame', (n) => {
    if (!waiting.length || n % EVERY !== TURN) return;
    const language = read();
    if (language === null) return;
    const answered = waiting;
    waiting = [];
    answered.forEach((answer) => answer(language));
  });
  return {
    now: read,
    known: () => {
      const language = read();
      return language === null ? new Promise((answer) => waiting.push(answer)) : Promise.resolve(language);
    },
    dispose() {
      waiting = [];
      watch.dispose();
    },
  };
}
