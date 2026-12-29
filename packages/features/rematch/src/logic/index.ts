// La revancha (ADR 0071): recuerda si está puesta, se la pide al motor en cada fotograma y lleva la pregunta a la ventana y
// la respuesta al motor. Cómo se hace esperar al entrenador lo decide el motor.
import { type FeaturePlugin, isUnavailable, STORAGE, UI_BRIDGE } from '@ss-link/core';
import { REMATCH, type RematchAsk } from '@ss-link/family-pokemon';
import type { RematchMsg, RematchRequest } from '../messages';
import { texts } from '../texts';

export const REMATCH_ID = 'rematch';
/** Es del jugador, no de la partida: vale para todas. */
export const REMATCH_KEY = 'settings/rematch.json';

/** Lo que no se entiende es apagado. */
function parseSaved(bytes: Uint8Array | null): boolean {
  try {
    return bytes !== null && (JSON.parse(new TextDecoder().decode(bytes)) as { on?: unknown } | null)?.on === true;
  } catch {
    return false;
  }
}

export const rematchLogic: FeaturePlugin = {
  kind: 'feature',
  id: REMATCH_ID,
  name: 'Revancha',
  requires: [], // sin REMATCH manda el motivo en vez de desactivarse
  requiresPorts: [UI_BRIDGE],
  activate(ctx) {
    const ui = ctx.ports.get(UI_BRIDGE)!.channel<RematchMsg | RematchRequest>(REMATCH_ID);
    const storage = ctx.ports.get(STORAGE);
    const engine = ctx.capabilities.get(REMATCH);
    /** Null hasta que se elige, o se lee lo guardado. */
    let on: boolean | null = null;
    let reason = isUnavailable(engine) ? texts[ctx.locale].unsupported : null;
    let ask: RematchAsk | null = null;
    const post = () => ui.post({ on: on ?? false, reason, ask });

    storage?.get(REMATCH_KEY).then(
      (bytes) => {
        if (on !== null) return; // ya se ha elegido
        on = parseSaved(bytes);
        post();
      },
      () => {},
    );

    const subs = [
      ui.on((m: unknown) => {
        if (typeof m !== 'object' || m === null || !('t' in m)) return;
        if (m.t === 'set') {
          if (!('on' in m) || typeof m.on !== 'boolean') return;
          on = m.on;
          storage?.put(REMATCH_KEY, new TextEncoder().encode(JSON.stringify({ on }))).catch(() => {}); // vale para esta vez
        } else if (m.t === 'answer') {
          if (!ask || isUnavailable(engine) || !('yes' in m) || typeof m.yes !== 'boolean') return;
          engine.answer(m.yes);
          ask = null;
        } else if (m.t !== 'get') return;
        post();
      }),
      ctx.events.on('frame', () => {
        if (isUnavailable(engine)) return;
        const now = engine.update(on ?? false);
        const [why, who] = isUnavailable(now) ? [now.reason, null] : [null, now];
        if (why === reason && who?.trainer === ask?.trainer && who?.leader === ask?.leader) return;
        reason = why;
        ask = who;
        post();
      }),
    ];
    return { dispose: () => subs.forEach((s) => s.dispose()) };
  },
};
