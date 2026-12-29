// El texto instantáneo (ADR 0068): recuerda si está puesto y se lo pide al motor en cada fotograma. Cómo se cambia el
// juego lo decide el motor.
import { type FeaturePlugin, isUnavailable, STORAGE, UI_BRIDGE } from '@ss-link/core';
import { INSTANT_TEXT } from '@ss-link/family-pokemon';
import type { InstantTextMsg, InstantTextRequest } from '../messages';
import { texts } from '../texts';

export const INSTANT_TEXT_ID = 'instant-text';
/** Es del jugador, no de la partida: vale para todas. */
export const INSTANT_TEXT_KEY = 'settings/instant-text.json';

/** Lo que no se entiende es apagado. */
function parseSaved(bytes: Uint8Array | null): boolean {
  try {
    return bytes !== null && (JSON.parse(new TextDecoder().decode(bytes)) as { on?: unknown } | null)?.on === true;
  } catch {
    return false;
  }
}

export const instantTextLogic: FeaturePlugin = {
  kind: 'feature',
  id: INSTANT_TEXT_ID,
  name: 'Texto instantáneo',
  requires: [], // sin INSTANT_TEXT manda el motivo en vez de desactivarse
  requiresPorts: [UI_BRIDGE],
  activate(ctx) {
    const ui = ctx.ports.get(UI_BRIDGE)!.channel<InstantTextMsg | InstantTextRequest>(INSTANT_TEXT_ID);
    const storage = ctx.ports.get(STORAGE);
    const engine = ctx.capabilities.get(INSTANT_TEXT);
    /** Null hasta que se elige, o se lee lo guardado. */
    let on: boolean | null = null;
    let reason = isUnavailable(engine) ? texts[ctx.locale].unsupported : null;
    const post = () => ui.post({ on: on ?? false, reason });

    // Ajustes solo existe mientras está abierta: lo elegido lo guarda quien lo usa.
    storage?.get(INSTANT_TEXT_KEY).then(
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
          storage?.put(INSTANT_TEXT_KEY, new TextEncoder().encode(JSON.stringify({ on }))).catch(() => {}); // vale para esta vez
        } else if (m.t !== 'get') return;
        post();
      }),
      ctx.events.on('frame', () => {
        if (isUnavailable(engine)) return;
        const can = engine.apply(on ?? false);
        const now = can === true ? null : can.reason;
        if (now === reason) return;
        reason = now;
        post();
      }),
    ];
    return { dispose: () => subs.forEach((s) => s.dispose()) };
  },
};
