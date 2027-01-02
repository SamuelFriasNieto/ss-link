// Pokémon Esmeralda abierto sin ventana, con el motor de la app leyéndolo. Cada proceso solo puede abrirlo una vez (ADR 0005).
import { openEmulator } from '@ss-link/adapter-libretro-desktop';
import { EMULATOR, identifyRom, isUnavailable, type Key, MEMORY, PortRegistry, ROM, startSession, type Unavailable, type VideoFrame } from '@ss-link/core';
import { gbaSystem } from '@ss-link/system-gba';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { romFile } from '../../apps/desktop/src/engine/rom-file';
import { png } from '../headless/png';
import { plugins } from '../../apps/desktop/src/plugins';

export function check(what: string, ok: boolean): void {
  if (!ok) throw new Error(`Mal: ${what}`);
}

/** Lo que da el motor, o un error con su motivo. */
export function ready<T>(value: T | Unavailable): T {
  if (isUnavailable(value)) throw new Error(`El motor no lo lee: ${value.reason}`);
  return value;
}

export async function openGame(romPath: string, outDir: string) {
  const work = mkdtempSync(join(tmpdir(), 'ss-esmeralda-'));
  process.on('exit', () => {
    try {
      rmSync(work, { recursive: true, force: true });
    } catch {
      // El núcleo puede tener aún algo abierto.
    }
  });
  const rom = romFile(romPath);
  const id = await identifyRom(rom, romPath, plugins);
  if (!id?.match) throw new Error('No es una versión conocida de Pokémon Esmeralda');
  const emu = openEmulator(gbaSystem, resolve(__dirname, '..', '..', 'cores'), { system: work, save: work });
  let frame: VideoFrame | null = null;
  emu.onVideo((f) => (frame = { ...f, rgba: f.rgba.slice() }));
  emu.load(null, romPath);
  const ports = new PortRegistry();
  ports.set(MEMORY, emu);
  ports.set(EMULATOR, emu);
  ports.set(ROM, rom);
  const { ctx } = startSession(id, plugins, ports);
  return {
    emu,
    ctx,
    rom,
    match: id.match,
    capability: <T>(key: Key<T>) => ready(ctx.capabilities.get(key)),
    image: () => frame,
    shot: (name: string) => frame && png(join(outDir, `${name}.png`), frame),
  };
}

/**
 * Espera a lo que el motor lee de la ROM: aquí el juego avanza sin soltar el hilo, y con el PC cargado tarda más de lo normal.
 * Si no llega, sigue, y lo dice la comprobación que viene detrás.
 */
export async function fromRom(arrived: () => boolean): Promise<void> {
  const end = Date.now() + 10_000;
  while (!arrived() && Date.now() < end) await new Promise((done) => setTimeout(done, 20));
}
