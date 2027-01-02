// Un juego de 3DS en marcha con una partida, sin ventana, para las herramientas que lo prueban.
import { openEmulator } from '@ss-link/adapter-libretro-desktop';
import { EMULATOR, identifyRom, isUnavailable, MEMORY, PortRegistry, ROM, startSession, type VideoFrame } from '@ss-link/core';
import { PARTY, POSITION } from '@ss-link/family-pokemon';
import { n3dsSystem } from '@ss-link/system-3ds';
import { mkdtempSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { plugins } from '../../apps/desktop/src/plugins';
import { romFile } from '../../apps/desktop/src/engine/rom-file';
import { inputState } from '../headless/input';
import { png } from '../headless/png';

/** Fotogramas hasta el título, y los que se dan para llegar de él al mapa. */
const TO_TITLE = 300;
const TO_MAP = 1500;

/** Lo que hay que cerrar para que el proceso acabe: con un juego abierto, el núcleo no lo deja. */
let close = () => {};
export const closeGame = () => close();
const plain = { ...plugins, features: [] };

/** El juego en marcha con esa partida, ya en el mapa. */
export async function play(romPath: string, saved: Uint8Array, outDir: string) {
  const rom = romFile(romPath);
  // Sin la huella, que obliga a leer la ROM entera: la versión se conoce igual por su código.
  const id = await identifyRom(rom, romPath, plain);
  if (!id?.match) throw new Error('Ningún motor reconoce la ROM');
  const work = mkdtempSync(join(outDir, 'core-'));
  close = () => rmSync(work, { recursive: true, force: true, maxRetries: 5 });
  const emu = openEmulator(n3dsSystem, resolve(__dirname, '..', '..', 'cores'), { system: work, save: work });
  let frame: VideoFrame | null = null;
  emu.onVideo((f) => (frame = { ...f, rgba: f.rgba.slice() }));
  emu.load(null, romPath);
  const cleanup = close;
  close = () => {
    close = () => {};
    try {
      emu.unload();
    } finally {
      cleanup();
    }
  };
  if (!emu.writeSaveRam(saved)) throw new Error('El emulador no aceptó la partida');
  const ports = new PortRegistry();
  ports.set(MEMORY, emu);
  ports.set(EMULATOR, emu);
  ports.set(ROM, rom);
  const session = startSession(id, plain, ports);
  const unload = close;
  close = () => {
    try {
      session.dispose();
    } finally {
      unload();
    }
  };
  const cap = session.ctx.capabilities;
  let frames = 0;
  const listeners = new Set<() => void>();
  const onFrame = (listener: () => void) => (listeners.add(listener), () => void listeners.delete(listener));
  const run = async (n: number) => {
    for (let i = 0; i < n; i++) {
      emu.runFrame(i === n - 1);
      session.ctx.events.emit('frame', ++frames);
      for (const listener of listeners) listener();
    }
    await new Promise((r) => setImmediate(r));
  };
  const press = async (button: string, after: number, held = 6) => {
    emu.setInput(inputState([button]));
    await run(held);
    emu.setInput(inputState([]));
    await run(after);
  };
  const touch = async (point: readonly [number, number], after: number) => {
    emu.setInput(inputState([], point, n3dsSystem.screens));
    await run(6);
    emu.setInput(inputState([]));
    await run(after);
  };
  const position = () => {
    const reader = cap.get(POSITION);
    const now = isUnavailable(reader) ? reader : reader.read();
    return isUnavailable(now) ? null : now;
  };
  const party = () => {
    const reader = cap.get(PARTY);
    const now = isUnavailable(reader) ? reader : reader.read();
    return isUnavailable(now) ? [] : now.mons;
  };
  const shot = (name: string) => void (frame && png(join(outDir, `${name}.png`), frame));
  await run(TO_TITLE);
  while (!position() && frames < TO_TITLE + TO_MAP) await press('A', 30);
  if (!position()) {
    shot('parado');
    throw new Error('No ha llegado al mapa: mira parado.png');
  }
  // Avisa de que la partida viene de otra consola, y hasta que se cierra el aviso el menú no se abre.
  await run(200);
  for (let i = 0; i < 4; i++) await press('A', 60);
  return { cap, ctx: session.ctx, emu, gameId: id.match.gameId, onFrame, party, position, press, rom, run, shot, touch, image: () => frame };
}

export type Game3ds = Awaited<ReturnType<typeof play>>;
