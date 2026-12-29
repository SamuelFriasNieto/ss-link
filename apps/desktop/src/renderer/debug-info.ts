// Lo que enseña Ajustes → Diagnóstico, para contar un fallo. Se copia y se manda a otros: aquí no van la ruta de la ROM
// (lleva el nombre de usuario de Windows), ni el código de la sala, ni el nombre de nadie.
import type { Locale } from '@ss-link/core';
import type { FromEngine } from '../engine/protocol';
import { featureName, sessionName, texts } from '../texts';
import { times } from './Toolbar';

type Session = Extract<FromEngine, { t: 'session' }>;

/** La pone build.mjs en la app de desarrollo; en la publicada es null, y vale la que dice Electron. */
declare const __DEV_VERSION__: string | null | undefined;
export const DEV_VERSION = typeof __DEV_VERSION__ === 'undefined' ? null : __DEV_VERSION__;

export interface DebugSources {
  /** Null: aún no se sabe. */
  version: string | null;
  session: Pick<Session, 'label' | 'gameId' | 'gameCode' | 'level' | 'features' | 'hello' | 'resolution'> | null;
  /** La velocidad elegida, y a cuánto va de verdad si se sabe. */
  speed: number;
  realSpeed: number | null;
  padName: string | null;
  locale: Locale;
}

export type DebugLine = [name: string, value: string];

export function debugInfo({ version, session, speed, realSpeed, padName, locale }: DebugSources): DebugLine[] {
  const t = texts[locale].debug;
  const chosen = times(speed, locale);
  const game: DebugLine[] = session
    ? [
        [t.game, `${sessionName(session, locale)} (${session.gameCode})`],
        [t.recognized, t.levels[session.level ?? 'no']],
        [t.engine, [session.hello.engineId, session.hello.versionId].filter(Boolean).join(' · ') || t.none],
        [t.speed, realSpeed === null ? chosen : t.realSpeed(chosen, times(realSpeed, locale))],
        [t.resolution, session.resolution.shown === session.resolution.wanted ? `${session.resolution.shown}×` : t.lowerResolution(session.resolution.shown, session.resolution.wanted)],
        ...session.features.map((f): DebugLine => [featureName(f, locale), f.available ? t.works : `${t.unavailable}${f.reason ? `: ${f.reason}` : ''}`]),
      ]
    : [[t.game, t.none]];
  return [[t.version, version ?? t.unknown], ...game, [t.pad, padName ?? t.none]];
}
