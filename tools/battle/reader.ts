// El juego de `tools/battle` donde el motor aún no ofrece los combates en pareja, como Platino: solo lee. En vez de llevar
// al jugador con funciones del juego (`tools/duo-battle/player.ts`), abre una copia de la partida que continúa delante
// del entrenador (`arriveAt`). La partida que se le pasa no cambia.
import { coreFile, JOYPAD, LibretroEmulator } from '@ss-link/adapter-libretro-desktop';
import { identifyRom, isUnavailable, MEMORY, PortRegistry, startSession, type VideoFrame, romBytes } from '@ss-link/core';
import { BATTLE, PARTY } from '@ss-link/family-pokemon';
import { ndsSystem } from '@ss-link/system-nds';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { testing } from '../engines';
import { runFrames } from '../frames';
import { plugins as appPlugins } from '../../apps/desktop/src/plugins';
import { png } from '../headless/png';
import type { Point } from '../duo-battle/remote';

type Arrival = Parameters<ReturnType<typeof testing<'arriveAt'>>['arriveAt']>[2];
/** Lo que se le puede pedir: lo mismo que al jugador de `tools/duo-battle`, solo lo que lee. */
type Question = { op: 'battle' | 'party' | 'where' } | { op: 'shot'; file: string };

/** Sin leer el mapa, se da por acabado el combate cuando lleva tantas lecturas seguidas sin verse: en marcha se pierden pocas. */
const OVER = 20;

export class Reader {
  readonly challenge = null;
  private missed = 0;

  private constructor(
    readonly label: string,
    private readonly emu: LibretroEmulator,
    private readonly read: (what: 'battle' | 'party') => unknown,
    private readonly image: () => VideoFrame | null,
  ) {}

  static async open(romPath: string, savPath: string, to: Arrival): Promise<Reader> {
    const rom = new Uint8Array(readFileSync(romPath));
    const plugins = { ...appPlugins, features: [] };
    const id = await identifyRom(romBytes(rom), romPath, plugins);
    if (!id?.match) throw new Error('Ningún motor reconoce la ROM');
    const { arriveAt, dataForMatch } = testing(id.match, 'arriveAt', 'dataForMatch');
    const work = mkdtempSync(join(tmpdir(), 'sslink-battle-'));
    process.on('exit', () => rmSync(work, { recursive: true, force: true }));
    const emu = new LibretroEmulator(resolve(__dirname, '..', '..', 'cores', coreFile('nds')), { system: work, save: work }, ndsSystem.memoryMap);
    let image: VideoFrame | null = null;
    emu.onVideo((f) => (image = { ...f, rgba: f.rgba.slice() }));
    emu.load(rom, romPath);
    emu.writeSaveRam(arriveAt(new Uint8Array(readFileSync(savPath)), dataForMatch(id.match), to));
    const ports = new PortRegistry();
    ports.set(MEMORY, emu);
    const { capabilities } = startSession(id, plugins, ports).ctx;
    const read = (what: 'battle' | 'party') => {
      const found = what === 'battle' ? capabilities.get(BATTLE) : capabilities.get(PARTY);
      return isUnavailable(found) ? found : found.read();
    };
    return new Reader(id.match.label, emu, read, () => image);
  }

  async run(frames: number, keys: string[] = [], touch?: Point): Promise<void> {
    const buttons = keys.reduce((m, k) => m | (1 << JOYPAD[k as keyof typeof JOYPAD]), 0);
    const pointer = touch
      ? { x: Math.round((touch[0] / 256) * 0xfffe - 0x7fff), y: Math.round(((touch[1] + 192) / 384) * 0xfffe - 0x7fff), pressed: true }
      : { x: 0, y: 0, pressed: false };
    this.emu.setInput({ buttons, pointer });
    runFrames(this.emu, frames);
  }

  async boot(): Promise<void> {
    await this.run(600);
    for (const [key, after] of [
      ['START', 180],
      ['A', 180],
      ['A', 180],
      ['A', 300],
      ['A', 400],
      ['B', 60],
    ] as const) {
      await this.run(6, [key]);
      await this.run(after);
    }
  }

  async ask<T = unknown>(order: Question): Promise<T> {
    if (order.op === 'shot') {
      const image = this.image();
      if (image) png(order.file, image);
      return null as T;
    }
    if (order.op === 'where') return (this.missed >= OVER || null) as T;
    // Una orden que cambie el juego no tiene respuesta aquí: mejor un error que una lectura que no es.
    if (order.op !== 'battle' && order.op !== 'party') throw new Error(`Aquí solo se lee: ${(order as { op: string }).op}`);
    const out = this.read(order.op);
    if (order.op === 'battle') this.missed = isUnavailable(out as object) ? this.missed + 1 : 0;
    return out as T;
  }
}
