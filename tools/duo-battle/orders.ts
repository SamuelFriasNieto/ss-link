// Lo que el coordinador de tools/duo-battle pide a cada juego.
import type { DuoChallenge } from '@ss-link/family-pokemon';

/** De quién, tipo y datos en base64. */
export type WirePacket = [number, number, string];

export type Order =
  /** `engine: false`: sin la app, como al abrir la partida. */
  | { op: 'run'; frames: number; keys?: string[]; touch?: [number, number]; packets?: WirePacket[]; engine?: boolean }
  | { op: 'expect'; partner: boolean }
  | { op: 'alone' | 'together' | 'gone' | 'available' | 'where' | 'tasks' | 'save' | 'code' }
  | { op: 'join'; challenge: DuoChallenge }
  | { op: 'travel'; map: number; x: number; y: number; facing: number }
  | { op: 'unbeat' | 'beaten'; trainers: number[] }
  | { op: 'rename'; money: number }
  /** Deja al primer Pokémon con esa experiencia, con el nivel que le toque. */
  | { op: 'exp'; exp: number }
  | { op: 'learn'; instead: number | null }
  | { op: 'moves' }
  | { op: 'foes'; trainer: number }
  | { op: 'shot' | 'sav'; file: string };

export type Answer = { id: number; result: unknown } | { id: number; error: string };
