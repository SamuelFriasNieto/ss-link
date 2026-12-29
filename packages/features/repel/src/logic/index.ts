// El repelente constante (ADR 0065): lo elegido se le pide al motor en cada fotograma; cómo se hace lo decide él. No se
// recuerda: cada sesión empieza apagada, para que nadie crea que el juego se ha roto porque no sale nada.
import { type FeaturePlugin, isUnavailable, UI_BRIDGE } from '@ss-link/core';
import { REPEL, type RepelMode } from '@ss-link/family-pokemon';
import type { RepelMsg, RepelRequest } from '../messages';
import { texts } from '../texts';

export const REPEL_ID = 'repel';
const MODES: readonly unknown[] = ['off', 'weak', 'all'] satisfies RepelMode[];
const isMode = (x: unknown): x is RepelMode => MODES.includes(x);

export const repelLogic: FeaturePlugin = {
  kind: 'feature',
  id: REPEL_ID,
  name: 'Repelente constante',
  requires: [], // sin REPEL manda el motivo en vez de desactivarse
  requiresPorts: [UI_BRIDGE],
  activate(ctx) {
    const ui = ctx.ports.get(UI_BRIDGE)!.channel<RepelMsg | RepelRequest>(REPEL_ID);
    const engine = ctx.capabilities.get(REPEL);
    let mode: RepelMode = 'off';
    let reason = isUnavailable(engine) ? texts[ctx.locale].unsupported : null;
    /** La barra puede venir de otra partida: el primer fotograma dice cómo empieza esta. */
    let told = false;
    const post = () => {
      told = true;
      ui.post({ mode, reason });
    };
    const subs = [
      ui.on((m: unknown) => {
        if (typeof m !== 'object' || m === null || !('t' in m)) return;
        if (m.t === 'set') {
          if (!('mode' in m) || !isMode(m.mode)) return;
          mode = m.mode;
        } else if (m.t !== 'get') return;
        post();
      }),
      ctx.events.on('frame', () => {
        const before = reason;
        if (!isUnavailable(engine)) {
          const can = engine.apply(mode);
          reason = can === true ? null : can.reason;
        }
        if (!told || reason !== before) post();
      }),
    ];
    return { dispose: () => subs.forEach((s) => s.dispose()) };
  },
};
