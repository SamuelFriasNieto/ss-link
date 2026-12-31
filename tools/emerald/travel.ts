// Una partida de Pokémon Esmeralda abierta para comprobar algo en cualquier mapa: se guarda diciendo que se continúe en otro
// sitio, como hace el juego en algunas escenas, y se reinicia.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { emeraldPlay, emeraldWild as AT } from '../engines';
import { check, openGame } from './game';
import { Player, type Tile } from './player';

/** Números de 16 bits, como los guarda el juego. */
export const half = (...values: number[]) => new Uint8Array(Uint16Array.from(values).buffer);

/** `save`: el nombre de una de las partidas de `cli.ts`, en `outDir`. `onFrame`: tras cada fotograma. */
export async function openSave(romPath: string, outDir: string, save: string, onFrame?: () => void) {
  const game = await openGame(romPath, outDir);
  const { emu } = game;
  emu.writeSaveRam(new Uint8Array(readFileSync(join(outDir, save))));
  const player = new Player(emu, onFrame);
  const view = (address: number, length: number) => {
    const raw = emu.read('main', { address, length })!.raw;
    return new DataView(raw.buffer, raw.byteOffset, length);
  };
  const u32 = (address: number) => view(address, 4).getUint32(0, true);
  const write = (address: number, bytes: Uint8Array) => check(`escribir en 0x${address.toString(16)}`, emu.write('main', address, bytes));
  const inSave = (at: number, bytes: Uint8Array) => write(u32(emeraldPlay.block) + at, bytes);
  /** Desde el título, a la partida. */
  const arrive = (to: number) => {
    player.until(`el mapa ${to}`, () => player.place.map === to && u32(emeraldPlay.header) !== 0, ['A', 'START'], 8_000);
    player.run(200);
  };
  /** Guarda y reinicia, con los cuatro botones del propio juego. */
  const restart = (to: number) => {
    player.save();
    player.run(10, 'A', 'B', 'START', 'SELECT');
    player.until('el reinicio', () => u32(emeraldPlay.header) === 0, [], 600);
    arrive(to);
    player.until('el mapa libre', () => player.onField, ['B'], 2_000);
  };
  /** A otro mapa: a esa casilla o, sin ella, a su primera puerta. */
  const go = (to: number, at?: Tile) => {
    const flags = u32(AT.block2) + AT.elsewhere.at;
    write(flags, Uint8Array.of(view(flags, 1).getUint8(0) | AT.elsewhere.bit));
    inSave(AT.destination, new Uint8Array([to >> 8, to & 0xff, at ? 0xff : 0, 0, ...half(at?.x ?? 0, at?.y ?? 0)]));
    restart(to);
  };
  return { game, player, view, u32, write, inSave, arrive, restart, go };
}
