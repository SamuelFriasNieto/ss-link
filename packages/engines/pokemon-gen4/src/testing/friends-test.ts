// Lo que `tools/overworld` necesita de cada motor para probar los amigos en el mapa (ADR 0028). La herramienta no sabe nada
// más del juego: otro motor da lo mismo con lo suyo.
import type { Emulator, EngineMatch, Memory } from '@ss-link/core';
import type { Role, Tile } from './data';
import { mapChecks, mapProgram, travel } from './map';
import { testData } from './programs';

export interface FriendsTest {
  program: string;
  /** ¿Te sigue un Pokémon en este juego? */
  follows: boolean;
  /** Los dibujos de la protagonista. */
  girl: { foot: number; surf: number };
  outside: Role<Tile>;
  /** Mirando hacia arriba, alguien o algo que contesta. */
  dialogue: Role<Tile>;
  /** Las pulsaciones que llevan del arranque al mapa, si no valen las de siempre. */
  toTheMap?: unknown;
  /** Dónde se toca «Guardar» en la pantalla de abajo; `menu`: hay que abrir antes el menú con X. Sin ello, es una opción del menú. */
  saveTouch?: { x: number; y: number; menu?: boolean };
  /** Los amigos siguen en el mapa mientras se guarda: el juego sabe dejarlos fuera de la partida. */
  staysWhileSaving: boolean;
  travel(emu: Emulator & Memory, to: Tile): void;
  checks(emu: Memory): Pick<ReturnType<typeof mapChecks>, 'inTheGame' | 'lookInstalled' | 'mons' | 'ours' | 'saveOnTalk' | 'talkingTo'>;
}

export function friendsTest(match: EngineMatch): FriendsTest {
  const [program, { dialogue, outside, program: name, saveTouch }] = [mapProgram(match), testData(match)];
  return {
    program: name,
    follows: program.followMon !== undefined,
    girl: { foot: 97, surf: 179 },
    outside,
    dialogue,
    ...(saveTouch ? { saveTouch } : {}),
    staysWhileSaving: false,
    travel: (emu, to) => travel(emu, program, to),
    checks: mapChecks,
  };
}
