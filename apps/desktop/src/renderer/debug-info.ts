// Lo que enseña Ajustes → Diagnóstico, para contar un fallo. Se copia y se manda a otros: aquí no van la ruta de la ROM
// (lleva el nombre de usuario de Windows), ni el código de la sala, ni el nombre de nadie.
import type { FromEngine } from '../engine/protocol';
import { times } from './Toolbar';

type Session = Extract<FromEngine, { t: 'session' }>;

/** La pone build.mjs en la app de desarrollo; en la publicada es null, y vale la que dice Electron. */
declare const __DEV_VERSION__: string | null | undefined;
export const DEV_VERSION = typeof __DEV_VERSION__ === 'undefined' ? null : __DEV_VERSION__;

export interface DebugSources {
  /** Null: aún no se sabe. */
  version: string | null;
  session: Pick<Session, 'label' | 'gameCode' | 'level' | 'features' | 'hello' | 'resolution'> | null;
  /** La velocidad elegida, y a cuánto va de verdad si se sabe. */
  speed: number;
  realSpeed: number | null;
  padName: string | null;
}

export type DebugLine = [name: string, value: string];

const LEVEL = {
  exact: 'Sí, versión comprobada',
  code: 'Por su código: versión sin comprobar',
  prefix: 'Por el principio de su código: versión sin comprobar',
} as const;

export function debugInfo({ version, session, speed, realSpeed, padName }: DebugSources): DebugLine[] {
  const game: DebugLine[] = session
    ? [
        ['Juego', `${session.label} (${session.gameCode})`],
        ['Reconocido', session.level ? LEVEL[session.level] : 'No'],
        ['Motor', [session.hello.engineId, session.hello.versionId].filter(Boolean).join(' · ') || 'Ninguno'],
        ['Velocidad', realSpeed === null ? times(speed) : `${times(speed)} (va a ${times(realSpeed)})`],
        ['Resolución', session.resolution.shown === session.resolution.wanted ? `${session.resolution.shown}×` : `${session.resolution.shown}× (este equipo no puede con ${session.resolution.wanted}×)`],
        ...session.features.map((f): DebugLine => [f.name, f.available ? 'Funciona' : `No disponible${f.reason ? `: ${f.reason}` : ''}`]),
      ]
    : [['Juego', 'Ninguno']];
  return [['Versión de la app', version ?? 'Desconocida'], ...game, ['Mando', padName ?? 'Ninguno']];
}
