// Llevar al jugador a otro mapa en las pruebas, con el evento con el que lo hace un guion del juego.
import type { Emulator, EngineMatch, Memory } from '@ss-link/core';
import { CodeFinder, fingerprint, GameCaller } from '@ss-link/system-nds';
import { program } from '../game';
import { type Field, readField, TILE } from '../overworld/field';
import { CODE_PART } from '../overworld/game-code';
import { loadVersions } from '../versions';

export interface Place {
  map: number;
  x: number;
  y: number;
  /** La altura, en casillas. */
  height?: number;
  /** 0 arriba, 1 abajo, 2 izquierda, 3 derecha. */
  facing?: number;
}

/** `(juego, mapa en marcha, zona, sitio, dirección)`: crea el evento que funde a negro y lleva a ese sitio (`event_mapchange.c`). Igual en `IRAS` y en `IRBS`. */
const WARP = fingerprint(
  'b5f0 b083 1c17 1c1d 4a11 1c06 2100 239c .... .... 9002 .... .... 1c31 1c04 .... .... ae08 8830 .... .... 8030 6868 2200 9000 68a8 682b 9001 1c20 5eb2 3010 1c39 .... .... 2000 62e0 9802',
);

export const versionOf = (match: EngineMatch) => {
  const version = loadVersions().find((v) => v.id === match.versionId);
  if (!version) throw new Error('No hay datos de ' + match.label);
  return version;
};

export function fieldOf(emu: Memory, gamePointer: number): Field | null {
  const field = readField(emu, 'main', gamePointer);
  return typeof field === 'string' ? null : field;
}

/** Pide el viaje y espera a que el jugador pueda moverse allí, o a que salte una escena. False si no llega. */
export function travelTo(emu: Emulator & Memory, gamePointer: number, to: Place): boolean {
  const run = (frames: number) => {
    for (let i = 0; i < frames; i++) emu.runFrame(false);
  };
  const field = fieldOf(emu, gamePointer);
  if (!field || field.busy) throw new Error('El jugador no está libre en el mapa');
  const warp = new CodeFinder(emu.read('main', CODE_PART)!).only(WARP);
  if (warp === null) throw new Error('No encuentro la función que lleva a otro mapa');
  // El sitio, donde empieza la memoria que nadie usa: lo del motor está al final.
  const spot = emu.read('main')!.u32(program.map.freeFrom)! + 0x100;
  const words = (...values: number[]) => new Uint8Array(Int32Array.from(values).buffer);
  emu.write('main', spot, words((to.x + 0.5) * TILE, (to.height ?? 0) * TILE, (to.y + 0.5) * TILE));
  const caller = new GameCaller(emu, 'main', program.map);
  if (!caller.start(field.playerTask, { func: warp, args: [field.game, field.at, to.map, spot, to.facing ?? 0] }))
    throw new Error('El juego no admite ahora una llamada');
  for (let i = 0; i < 30 && caller.running(); i++) run(1);
  const event = caller.result();
  if (!event) throw new Error('El juego no ha creado el viaje');
  // Mientras tanto ha podido empezar otro: pisarlo lo dejaría sin liberar, y a los pocos viajes el juego se queda sin memoria.
  if (emu.read('main')!.u32(field.eventAt)) throw new Error('Ha empezado una escena a la vez que el viaje');
  emu.write('main', field.eventAt, words(event));
  run(60);
  for (let i = 0; i < 900; i++) {
    const now = fieldOf(emu, gamePointer);
    if (now?.map === to.map && now.event !== event) return true;
    run(1);
  }
  return false;
}
