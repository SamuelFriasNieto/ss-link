// Lo que el coordinador de tools/duo-battle pide a cada juego.
import type { DuoSettings, DuoChallenge } from '@ss-link/family-pokemon';
import type { FriendPanelRequest } from '../../packages/features/friend-panel/src/messages';

/** De quién, tipo y datos en base64. */
export type WirePacket = [number, number, string];

import type { TestOrder } from '../engines';

export type Order =
  | TestOrder
  | { op: 'status' | 'reserve' | 'leave' | 'left' }
  | { op: 'challenge'; exp?: boolean; wager: number; side: 0 | 1; double: boolean; team: import('@ss-link/family-pokemon').WirePokemon[] }
  /** `engine: false`: sin la app, como al abrir la partida. */
  | { op: 'run'; frames: number; keys?: string[]; touch?: [number, number]; packets?: WirePacket[]; engine?: boolean }
  | { op: 'expect'; partner: boolean; wild?: boolean }
  /** Como `foes`, en cuanto el próximo combate espere: por la sala puede empezar antes de que dé tiempo a pedirlo. */
  | { op: 'next-foes'; trainer: number; second?: number }
  | { op: 'alone' | 'gone' | 'available' }
  | { op: 'together'; settings?: DuoSettings; level?: number }
  /** Los ajustes de los combates que acaban a solas (#119). */
  | { op: 'solo'; settings: DuoSettings | null }
  | { op: 'join'; challenge: DuoChallenge }
  /** El compañero retenido ante el mismo miembro de la Liga (ADR 0057): `challenge` es el combate del que decide. */
  | { op: 'beside'; challenge: DuoChallenge }
  /** Qué parte de la experiencia ganan los que no combaten (ADR 0044): se le pide al motor desde entonces, como la app. */
  | { op: 'cap'; level: number | null }
  | { op: 'share'; percent: number }
  /** Guarda la partida con el menú del juego. False si no se ha escrito nada. */
  | { op: 'save-game' }
  /** Un estado de guardado, en memoria. Con `file`, al guardarlo también queda en ese archivo. */
  | { op: 'state'; load: boolean; file?: string }
  | { op: 'learn'; instead: number | null }
  | { op: 'moves' }
  /** Lo que lee ahora la capacidad `BATTLE` del motor (ADR 0024). */
  | { op: 'battle' }
  /** Lo que lee ahora la capacidad `PARTY`: el equipo que enseña «Tu equipo». */
  | { op: 'party' }
  | { op: 'shot' | 'sav'; file: string }
  /** Con la app de verdad: abrirla y entrar en la sala, salir, pulsar algo, y qué enseña. */
  | { op: 'app'; url: string; name: string; onMap?: boolean }
  /** La partida que ve `STORY` (o por qué no se ve) y una huella de lo que hay guardado en el cartucho. */
  | { op: 'story' | 'saved' }
  | { op: 'enter'; code: string }
  | { op: 'click'; request: FriendPanelRequest }
  | { op: 'exit' | 'panel' };

export type Answer = { id: number; result: unknown } | { id: number; error: string; skipped?: boolean };
