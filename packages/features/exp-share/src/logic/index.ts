// La experiencia para los Pokémon que no combaten (ADR 0044): recuerda la parte elegida y se la pide al motor en cada
// fotograma. Cómo se cambia el juego lo decide el motor.
import { type FeaturePlugin, isUnavailable, STORAGE, UI_BRIDGE } from '@ss-link/core';
import { EXP_SHARE, LEVEL_CAP, PARTY } from '@ss-link/family-pokemon';
import { type ExpShareMsg, type ExpShareRequest, PERCENTS } from '../messages';
import { texts } from '../texts';

export const EXP_SHARE_ID = 'exp-share';
/** Es del jugador, no de la partida: vale para todas. */
export const EXP_SHARE_KEY = 'settings/exp-share.json';

const OFF = 0;
const validOffset = (x: unknown): x is number | null => x === null || (typeof x === 'number' && Number.isInteger(x) && Math.abs(x) <= 50);
const isPercent = (x: unknown): x is number => PERCENTS.includes(x as number);

function parseSaved(bytes: Uint8Array | null): number {
  try {
    const saved = bytes && (JSON.parse(new TextDecoder().decode(bytes)) as { percent?: unknown } | null);
    return isPercent(saved?.percent) ? saved.percent : OFF;
  } catch {
    return OFF;
  }
}

export const expShareLogic: FeaturePlugin = {
  kind: 'feature',
  id: EXP_SHARE_ID,
  name: 'Experiencia para el resto del equipo',
  requires: [], // sin EXP_SHARE manda el motivo en vez de desactivarse
  requiresPorts: [UI_BRIDGE],
  activate(ctx) {
    const t = texts[ctx.locale];
    const ui = ctx.ports.get(UI_BRIDGE)!.channel<ExpShareMsg | ExpShareRequest>(EXP_SHARE_ID);
    const storage = ctx.ports.get(STORAGE);
    const engine = ctx.capabilities.get(EXP_SHARE);
    /** Null hasta que se elige, o se lee lo guardado. */
    let percent: number | null = null;
    let reason = isUnavailable(engine) ? t.unsupported : null;

    const rule = ctx.capabilities.get(LEVEL_CAP);
    const party = ctx.capabilities.get(PARTY);
    const key = `settings/level-cap-${ctx.rom.sha1}.json`;
    let offset: number | null | undefined;
    let cap: ExpShareMsg['cap'];
    const post = (notice?: { notice: string; failed?: true }) => ui.post({ percent: percent ?? OFF, reason, ...(cap && { cap }), ...notice });
    if (!isUnavailable(rule)) {
      storage
        ?.get(key)
        .then((bytes) => {
          if (offset !== undefined || !bytes) return;
          const saved: unknown = JSON.parse(new TextDecoder().decode(bytes));
          if (validOffset(saved)) offset = saved;
        })
        .catch(() => {});
    }

    // Al abrir la partida o bajar el tope no hay subida. Comparamos el mismo Pokémon.
    const previous = new Map<number, number>();
    let announced = false;
    let failure: string | null = null;
    let frames = 0;
    const updateCap = () => {
      if (isUnavailable(rule)) return;
      const info = rule.apply(offset ?? null);
      if (isUnavailable(info)) {
        // Durante el arranque todavía no sabemos si el juego admite la opción.
        if (cap && (failure !== info.reason || cap.offset !== (offset ?? null))) {
          const notify = failure !== info.reason;
          failure = info.reason;
          cap = { ...cap, offset: offset ?? null, limit: null };
          previous.clear();
          post(notify ? { notice: t.capFailed(failure), failed: true } : undefined);
        }
        return;
      }
      failure = null;
      const next = { ...info, offset: offset ?? null };
      if (next.leader !== cap?.leader || next.level !== cap.level || next.limit !== cap.limit || next.offset !== cap.offset) {
        previous.clear();
        cap = next;
        post();
      }
      const limit = cap?.limit;
      if (!limit || announced || isUnavailable(party) || frames++ % 15) return;
      const team = party.read();
      if (isUnavailable(team)) return;
      for (const { pid, nickname, level, egg } of team.mons) {
        if (egg) continue;
        if (level === limit && (previous.get(pid) ?? limit) < limit) {
          announced = true;
          post({ notice: t.capReached(nickname, limit) });
          break;
        }
        previous.set(pid, level);
      }
    };
    // Ajustes solo existe mientras está abierta: lo elegido lo guarda quien lo usa.
    storage?.get(EXP_SHARE_KEY).then(
      (bytes) => {
        if (percent !== null) return; // ya se ha elegido otra
        percent = parseSaved(bytes);
        post();
      },
      () => {},
    );

    const subs = [
      ui.on((m) => {
        if (typeof m !== 'object' || m === null || !('t' in m)) return;
        if (m.t === 'cap') {
          if (isUnavailable(rule) || !validOffset(m.offset)) return;
          offset = m.offset;
          storage?.put(key, new TextEncoder().encode(JSON.stringify(offset))).catch(() => {});
          updateCap();
          return;
        }
        if (m.t === 'set') {
          if (!isPercent(m.percent)) return;
          percent = m.percent;
          storage?.put(EXP_SHARE_KEY, new TextEncoder().encode(JSON.stringify({ percent }))).catch(() => {}); // vale para esta vez
        }
        post();
      }),
      ctx.events.on('frame', () => {
        updateCap();
        if (isUnavailable(engine)) return;
        const can = engine.share(percent ?? OFF);
        const now = can === true ? null : can.reason;
        if (now === reason) return;
        reason = now;
        post();
      }),
    ];
    return { dispose: () => subs.forEach((s) => s.dispose()) };
  },
};
