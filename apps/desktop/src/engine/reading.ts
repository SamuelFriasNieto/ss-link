// Lo que lee el motor del juego en marcha, para las pruebas sin manos: `tools/headless`, sin ventana, y `tools/app`, con ella.
import { isUnavailable, type Session, type Unavailable } from '@ss-link/core';
import { BATTLE, PARTY, PARTY_CARE, POSITION, type BattleReader, type PartyReader, type PositionReader } from '@ss-link/family-pokemon';

export interface Place {
  mapId: number;
  x: number;
  y: number;
}
/** Lo que no se puede saber en este juego, con su motivo. */
type Unknown = { reason: string };

export interface Reading {
  /** El personaje está en el mapa y responde: ni combate, ni diálogo, ni menú, ni puerta. */
  free: boolean | Unknown;
  battle: boolean | Unknown;
  place: Place | null;
}

/** Con el detalle, para enseñarlo. Son datos sin funciones: puede ir de un proceso a otro. */
export interface GameReading {
  now: Reading;
  position: ReturnType<PositionReader['read']>;
  party: ReturnType<PartyReader['read']>;
  battle: ReturnType<BattleReader['read']>;
}

const unknown = (u: Unavailable): Unknown => ({ reason: u.reason });

export function readGame({ ctx }: Pick<Session, 'ctx'>): GameReading {
  const read = <T>(cap: { read(): T } | Unavailable): T | Unavailable => (isUnavailable(cap) ? cap : cap.read());
  const [care, fights] = [ctx.capabilities.get(PARTY_CARE), ctx.capabilities.get(BATTLE)];
  const [position, party, battle] = [read(ctx.capabilities.get(POSITION)), read(ctx.capabilities.get(PARTY)), read(fights)];
  // El motor ya sabe si el personaje responde: solo entonces deja curar el equipo (ADR 0063).
  const blocked = isUnavailable(care) ? null : care.blocked();
  return {
    now: {
      free: isUnavailable(care) ? unknown(care) : blocked !== 'battle' && blocked !== 'not-on-field',
      battle: isUnavailable(fights) ? unknown(fights) : !isUnavailable(battle),
      place: isUnavailable(position) ? null : { mapId: position.mapId, x: position.x, y: position.y },
    },
    position,
    party,
    battle,
  };
}
