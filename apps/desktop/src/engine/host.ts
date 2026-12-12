// Anfitrión del motor: corre en el utilityProcess (ADR 0005). Identifica la ROM, arranca la sesión de
// plugins, mueve el emulador al ritmo del juego, guarda la partida y habla con la ventana por mensajes.
import {
  EMULATOR,
  identifyRom,
  MEMORY,
  NETWORK,
  peerHello,
  PortRegistry,
  STORAGE,
  startSession,
  UI_BRIDGE,
  type Disposable,
  type Emulator,
  type Memory,
  type Plugins,
  type Session,
  type Storage,
} from '@ss-link/core';
import { createNetworkProxy } from '@ss-link/adapter-network-websocket';
import { createUiBridge } from '@ss-link/adapter-ui-bridge-electron';
import { FrameMailbox } from './frame-mailbox';
import type { FromEngine, ToEngine } from './protocol';

const MAX_CATCH_UP = 3;
const SAVE_EVERY_FRAMES = 300;
const ACK_TIMEOUT_MS = 1000;

export interface EngineHostDeps {
  emulator: Emulator & Memory;
  storage: Storage;
  plugins: Plugins;
  post: (m: FromEngine, transfer?: Transferable[]) => void;
  readRom: (path: string) => Promise<Uint8Array>;
  now?: () => number;
  /** Arranca el bucle llamando a `tick` a menudo; devuelve cómo pararlo. */
  schedule?: (tick: () => void) => () => void;
}

const defaultSchedule = (tick: () => void) => {
  const id = setInterval(tick, 4);
  return () => clearInterval(id);
};

const saveKey = (romPath: string) => `saves/${romPath.split(/[\\/]/).pop()!.replace(/\.[^.]+$/, '')}.sav`;
const message = (err: unknown) => (err instanceof Error ? err.message : String(err)) || 'error sin mensaje';

export class EngineHost {
  private readonly mailbox = new FrameMailbox();
  private readonly pluginListeners = new Set<(m: unknown) => void>();
  private session: Session | null = null;
  private cancelLoop: () => void = () => {};
  private fps = 60;
  private last = 0;
  private acc = 0;
  private frames = 0;
  /** Clave de guardado. Solo se fija cuando la partida se ha restaurado bien: hasta entonces no se guarda nada. */
  private key = '';
  private lastSaved: Uint8Array | null = null;
  /** La partida tal como estaba al cargar: se copia en `.sav.bak` antes de la primera escritura de la sesión. */
  private pendingBackup: Uint8Array | null = null;
  /** Cola de guardados: nunca se solapan dos escrituras de la partida. */
  private saving: Promise<void> = Promise.resolve();
  private stopped = false;
  /** Un proceso, una ROM (ADR 0005): una segunda carga podría guardar la partida en el archivo de la primera. */
  private loadRequested = false;
  /** La ventana aún no ha confirmado el último fotograma enviado (y cuándo se envió). */
  private awaitingAck = false;
  private sentAt = 0;
  private readonly now: () => number;

  constructor(private readonly deps: EngineHostDeps) {
    this.now = deps.now ?? (() => performance.now());
    deps.emulator.onVideo((f) => this.mailbox.put(f));
    deps.emulator.onAudio((s) => {
      const copy = s.slice();
      deps.post({ t: 'audio', samples: copy.buffer }, [copy.buffer]);
    });
  }

  async handle(m: ToEngine): Promise<void> {
    if (m.t === 'load') return this.load(m.romPath);
    if (m.t === 'input') return this.deps.emulator.setInput(m.state);
    if (m.t === 'frame-ack') {
      this.awaitingAck = false;
      return;
    }
    if (m.t === 'plugin' || m.t === 'room' || m.t === 'net') {
      for (const cb of this.pluginListeners) cb(m); // cada adaptador se queda con los suyos
      return;
    }
    if (m.t === 'stop') return this.stop();
  }

  private async load(romPath: string): Promise<void> {
    const { emulator, storage, plugins, post } = this.deps;
    if (this.loadRequested) {
      return post({ t: 'error', message: 'Este proceso ya cargó una ROM: cada ROM necesita un proceso del motor nuevo' });
    }
    this.loadRequested = true;
    try {
      const rom = await this.deps.readRom(romPath);
      const id = await identifyRom(rom, romPath, plugins);
      if (!id) return post({ t: 'error', message: 'Ningún sistema reconoce esta ROM' });

      if (this.stopped) return;
      const av = emulator.load(rom, romPath);
      this.fps = av.fps;
      const key = saveKey(romPath);
      const saved = await storage.get(key);
      if (this.stopped) return; // llegó stop mientras se leía: no arrancar ni guardar nada
      if (saved && !emulator.writeSaveRam(saved)) {
        return post({ t: 'error', message: 'El núcleo no aceptó la partida guardada; no se carga para no sobrescribirla' });
      }
      this.lastSaved = emulator.saveRam();
      this.pendingBackup = saved;
      this.key = key; // a partir de aquí ya se puede guardar

      const ports = new PortRegistry();
      ports.set(EMULATOR, emulator);
      ports.set(MEMORY, emulator);
      ports.set(STORAGE, storage);
      const toWindow = { postMessage: (msg: unknown) => post(msg as FromEngine), on: (cb: (m: unknown) => void) => this.listen(cb) };
      ports.set(UI_BRIDGE, createUiBridge(toWindow));
      ports.set(NETWORK, createNetworkProxy(toWindow)); // la sala la lleva la ventana (ADR 0013)
      this.session = startSession(id, plugins, ports);

      post({ t: 'av', av });
      post({
        t: 'session',
        label: id.match?.label ?? id.rom.header.title,
        level: id.match?.level ?? null,
        gameCode: id.rom.header.gameCode,
        features: this.session.features,
        hello: peerHello(id, plugins, this.session.features),
      });
      this.last = this.now();
      this.acc = 0;
      this.cancelLoop = (this.deps.schedule ?? defaultSchedule)(() => this.step());
    } catch (err) {
      post({ t: 'error', message: `No se pudo cargar la ROM: ${message(err)}` });
    }
  }

  private listen(cb: (m: unknown) => void): Disposable {
    this.pluginListeners.add(cb);
    return { dispose: () => this.pluginListeners.delete(cb) };
  }

  /** Ejecuta los fotogramas que tocan desde la última vez y envía el último a la ventana. */
  step(): void {
    if (!this.session) return;
    const t = this.now();
    this.acc += t - this.last;
    this.last = t;
    const frameMs = 1000 / this.fps;
    let n = 0;
    while (this.acc >= frameMs && n < MAX_CATCH_UP) {
      this.deps.emulator.runFrame();
      this.acc -= frameMs;
      n++;
      this.frames++;
      this.session.ctx.events.emit('frame', this.frames);
      if (this.frames % SAVE_EVERY_FRAMES === 0) {
        this.flushSave().catch((err) => this.deps.post({ t: 'error', message: `No se pudo guardar la partida: ${message(err)}` }));
      }
    }
    if (n === MAX_CATCH_UP) this.acc = 0; // la máquina va lenta: no acumular retraso
    // La ventana va lenta: el buzón conserva solo el último. Si tarda más de 1 s, se da por perdido y se reenvía.
    if (this.awaitingAck && t - this.sentAt < ACK_TIMEOUT_MS) return;
    const f = this.mailbox.take();
    if (f) {
      this.awaitingAck = true;
      this.sentAt = t;
      const copy = f.rgba.slice(); // el núcleo reutiliza su búfer: se envía una copia
      this.deps.post({ t: 'frame', rgba: copy.buffer, width: f.width, height: f.height }, [copy.buffer]);
    }
  }

  /** Encola un guardado; las escrituras van de una en una y en orden. */
  private flushSave(): Promise<void> {
    const run = this.saving.then(() => this.writeSave());
    this.saving = run.catch(() => {}); // un fallo no bloquea los guardados siguientes
    return run;
  }

  /** Escribe la partida si ha cambiado desde el último guardado. */
  private async writeSave(): Promise<void> {
    const data = this.deps.emulator.saveRam();
    if (!data || !this.key) return;
    const same = this.lastSaved && this.lastSaved.length === data.length && this.lastSaved.every((b, i) => b === data[i]);
    if (same) return;
    await this.backupOnce();
    // Se apunta antes de esperar: así dos guardados seguidos no escriben lo mismo dos veces.
    const previous = this.lastSaved;
    this.lastSaved = data;
    try {
      await this.deps.storage.put(this.key, data);
    } catch (err) {
      this.lastSaved = previous; // no se guardó: el próximo intento debe volver a escribir
      throw err;
    }
  }

  /** Antes de la primera escritura de la sesión, copia en `.sav.bak` la partida que había al cargar. Si falla, no se toca el `.sav`. */
  private async backupOnce(): Promise<void> {
    if (!this.pendingBackup) return;
    try {
      await this.deps.storage.put(`${this.key}.bak`, this.pendingBackup);
    } catch (err) {
      throw new Error(
        `no se pudo hacer la copia de seguridad (${message(err)}); la partida guardada no se ha tocado. ` +
          'Libera espacio o cierra el programa que tenga abierto el .sav.bak; se reintenta en unos segundos',
        { cause: err },
      );
    }
    this.pendingBackup = null;
  }

  /** Para el bucle, escribe la partida si ha cambiado y descarga todo. Siempre termina avisando con `stopped`. */
  async stop(): Promise<void> {
    this.stopped = true;
    this.cancelLoop();
    try {
      await this.flushSave();
    } catch (err) {
      this.deps.post({ t: 'error', message: `No se pudo guardar la partida: ${message(err)}` });
    }
    try {
      this.session?.dispose();
    } catch (err) {
      console.error('Error al cerrar la sesión:', err);
    }
    this.session = null;
    try {
      this.deps.emulator.unload();
    } catch (err) {
      console.error('Error al descargar el emulador:', err);
    }
    this.deps.post({ t: 'stopped' });
  }
}
