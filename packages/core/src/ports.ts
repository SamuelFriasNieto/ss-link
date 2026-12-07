// Puertos del núcleo (ADR 0001): interfaces que implementan los adaptadores. Cambiar algo aquí necesita ADR.
import { defineKey, type Disposable, type Key } from './keys';
import type { MemoryRegion, MemoryView } from './memory';

/** Registro de puertos. Un puerto puede no existir en una plataforma (ADR 0007). */
export class PortRegistry {
  private readonly ports = new Map<string, unknown>();

  set<T>(key: Key<T>, impl: T): void {
    this.ports.set(key.id, impl);
  }

  get<T>(key: Key<T>): T | undefined {
    return this.ports.get(key.id) as T | undefined;
  }
}

export interface AvInfo {
  fps: number;
  sampleRate: number;
  width: number;
  height: number;
}

export interface VideoFrame {
  rgba: Uint8ClampedArray;
  width: number;
  height: number;
}

/** Estado de los mandos: `buttons` es una máscara de bits (bit = id del botón libretro). */
export interface InputState {
  buttons: number;
  pointer: { x: number; y: number; pressed: boolean };
}

export interface Emulator {
  load(rom: Uint8Array, path: string): AvInfo;
  runFrame(): void;
  setInput(state: InputState): void;
  onVideo(cb: (frame: VideoFrame) => void): void;
  onAudio(cb: (samples: Int16Array) => void): void;
  saveRam(): Uint8Array | null;
  writeSaveRam(data: Uint8Array): boolean;
  unload(): void;
}

export interface Memory {
  regions(): MemoryRegion[];
  /** Copia actual de una región, o null si no existe o no hay juego cargado. */
  read(region: string): MemoryView | null;
}

export interface Storage {
  get(key: string): Promise<Uint8Array | null>;
  put(key: string, data: Uint8Array): Promise<void>;
}

export interface UiChannel<M> {
  post(msg: M): void;
  on(cb: (msg: M) => void): Disposable;
}

/** Canal tipado entre la lógica de un plugin (motor) y su interfaz (ventana). */
export interface UiBridge {
  channel<M>(pluginId: string): UiChannel<M>;
}

/** Lo que anuncia cada jugador al entrar en una sala (ADR 0006). */
export interface PeerHello {
  protocol: number;
  systemId: string;
  familyId: string | null;
  engineId: string | null;
  versionId: string | null;
  capabilities: string[];
}

/** Salas y mensajes entre jugadores. Solo el contrato: el transporte se decide en su propio ADR. */
export interface Network {
  join(room: string, hello: PeerHello): Promise<void>;
  leave(): void;
  send(to: string | '*', msg: unknown): void;
  on(cb: (from: string, msg: unknown) => void): Disposable;
}

export const EMULATOR = defineKey<Emulator>('core.emulator');
export const MEMORY = defineKey<Memory>('core.memory');
export const STORAGE = defineKey<Storage>('core.storage');
export const UI_BRIDGE = defineKey<UiBridge>('core.ui-bridge');
export const NETWORK = defineKey<Network>('core.network');
