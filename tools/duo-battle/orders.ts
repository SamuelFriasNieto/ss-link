// Lo que el coordinador de tools/duo-battle pide a cada juego.
import type { DuoSettings, DuoChallenge } from '@ss-link/family-pokemon';
import type { FriendPanelRequest } from '../../packages/features/friend-panel/src/messages';

/** De quién, tipo y datos en base64. */
export type WirePacket = [number, number, string];

export type Order =
  | { op: 'record'; offset?: number }
  | { op: 'status' | 'reserve' | 'info' | 'details' | 'leave' | 'left' }
  | { op: 'challenge'; exp?: boolean; wager: number; side: 0 | 1; double: boolean; team: import('@ss-link/family-pokemon').WirePokemon[] }
  /** `engine: false`: sin la app, como al abrir la partida. */
  | { op: 'run'; frames: number; keys?: string[]; touch?: [number, number]; packets?: WirePacket[]; engine?: boolean }
  | { op: 'expect'; partner: boolean; wild?: boolean }
  | { op: 'alone' | 'opponents' | 'gone' | 'available' | 'where' | 'tasks' | 'save' | 'code' }
  | { op: 'together'; settings?: DuoSettings; level?: number }
  /** Los ajustes de los combates que acaban a solas (#119). */
  | { op: 'solo'; settings: DuoSettings | null }
  | { op: 'join'; challenge: DuoChallenge }
  /** El compañero retenido ante el mismo miembro de la Liga (ADR 0057): `challenge` es el combate del que decide. */
  | { op: 'beside'; challenge: DuoChallenge }
  | { op: 'travel'; map: number; x: number; y: number; facing: number }
  | { op: 'unbeat' | 'beaten'; trainers: number[] }
  | { op: 'rename'; money: number }
  /** Deja a un Pokémon (al primero, si no se dice) con esa experiencia, con el nivel que le toque. */
  | { op: 'exp'; exp: number; slot?: number }
  /** Completa el equipo hasta seis con copias de los que hay. */
  | { op: 'fill' }
  /** Otros PID para todo el equipo de la partida (como `fill`, sin cambiar nada más). */
  | { op: 'repid' }
  /** Cambia un dato de un Pokémon (`MON_DATA_*`) con la función del juego. */
  | { op: 'set'; slot: number; what: number; value: number }
  /** Qué parte de la experiencia ganan los que no combaten (ADR 0044): se le pide al motor desde entonces, como la app. */
  | { op: 'cap'; level: number | null }
  | { op: 'share'; percent: number }
  /** Un estado de guardado, en memoria. */
  | { op: 'state'; load: boolean }
  | { op: 'learn'; instead: number | null }
  | { op: 'moves' }
  | { op: 'foes'; trainer: number; second?: number }
  /** Ensayos: cambia código del juego (`hex`: medias palabras) o lee memoria. */
  | { op: 'poke'; address: number; halves: number[] }
  | { op: 'peek'; address: number; length: number }
  /** Lo que lee ahora la capacidad `BATTLE` del motor (ADR 0024). */
  | { op: 'battle' }
  /** Los primeros `length` bytes del contexto del combate en marcha (`tools/battle --buscar`), o null sin combate. */
  | { op: 'context'; length: number }
  /** Lo que lee ahora la capacidad `PARTY`: el equipo que enseña «Tu equipo». */
  | { op: 'party' }
  | { op: 'block' | 'duo' }
  /** Dónde aparece un PID en la memoria (para ver si un Pokémon ha llegado a una caja). */
  | { op: 'pid'; pid: number }
  | { op: 'shot' | 'sav'; file: string }
  /** Con la app de verdad: abrirla y entrar en la sala, salir, pulsar algo, y qué enseña. */
  | { op: 'app'; url: string; name: string; onMap?: boolean }
  /** Nuestros personajes (los amigos y sus Pokémon, del 232 al 245) en el mapa en marcha, o null sin mapa. */
  | { op: 'friends' }
  /** La partida que ve `STORY` (o por qué no se ve) y una huella de lo que hay guardado en el cartucho. */
  | { op: 'story' | 'saved' }
  | { op: 'enter'; code: string }
  | { op: 'click'; request: FriendPanelRequest }
  | { op: 'exit' | 'panel' };

export type Answer = { id: number; result: unknown } | { id: number; error: string };
