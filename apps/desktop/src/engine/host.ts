// Anfitrión del motor: corre en el utilityProcess (ADR 0005). Identifica la ROM, arranca la sesión de
// plugins, mueve el emulador al ritmo del juego, guarda la partida y habla con la ventana por mensajes.
import {
  EMULATOR,
  identifyRom,
  isUnavailable,
  MEMORY,
  NETWORK,
  peerHello,
  PortRegistry,
  ROM,
  SAVE_CHECK,
  STATE_LOCK,
  SAVE_REPAIR,
  STORAGE,
  startSession,
  UI_BRIDGE,
  WIDE_VIEW,
  type Disposable,
  type Emulator,
  type Memory,
  type Plugins,
  type RomFile,
  type SaveRepair,
  type Session,
  type SoundPacing,
  type Storage,
  type SystemPlugin,
  type WideView,
  type InputState,
  type Locale,
} from '@ss-link/core';
import { DUO_BATTLE } from '@ss-link/family-pokemon';
import { createNetworkProxy } from '@ss-link/adapter-network-websocket';
import { createUiBridge } from '@ss-link/adapter-ui-bridge-electron';
import type { Problem } from '../failure';
import { FrameMailbox } from './frame-mailbox';
import { SoundSpeed } from './sound-speed';
import { SpeedGovernor } from './speed-governor';
import { DAY_TIMES, SPEEDS, STATE_SLOTS, WIDE_RATIOS, type FromEngine, type SaveBinding, type ToEngine } from './protocol';
import { texts, type Texts } from '../texts';
import { importBackupKey, rawSave, sameSize } from './save-file';
import { packState, unpackState } from './state-file';

/** Fotogramas que se recuperan de una vez, a 1×, si el bucle se retrasa. */
const MAX_CATCH_UP = 3;
/** Retraso que se recupera, entre varias tandas. Lo que pase de aquí se pierde: el juego no corre de más para alcanzarlo. */
const MAX_BACKLOG_MS = 100;
/** Lo que puede durar una tanda de fotogramas: después hay que atender los mensajes y enseñar la imagen. */
const MAX_BATCH_MS = 25;
/** Sin refrescos de la ventana durante este tiempo (está oculta, o atascada), el ritmo lo lleva el bucle de repuesto. */
const REFRESH_GONE_MS = 50;
/** Si a un refresco le toca casi un número entero de fotogramas, se redondea: si no, de vez en cuando uno haría de más o de menos. */
const ALMOST_WHOLE = 0.01;
/** Entre dos refrescos no pasa más que esto: una hora más lejana no tiene sentido, y se cuenta con el reloj del motor. */
const REFRESH_MAX_GAP_MS = 5000;
/** Imágenes que la ventana puede tener sin confirmar: las dos que guarda en espera (`FrameQueue`) y una de camino. */
const MAX_UNCONFIRMED = 3;
/** Con el bucle de repuesto no hay refrescos que marquen cuándo mandar una imagen: unas 60 por segundo como mucho. */
const MIN_FRAME_GAP_MS = 13;
/**
 * Entre dos imágenes, como poco, este tiempo de pantalla. A 170 Hz va una cada dos refrescos: más no se aprecian, y cada
 * una cuesta como una cuarta parte de un fotograma (ADR 0027).
 */
const MIN_IMAGE_GAP_MS = 8;
const SAVE_EVERY_MS = 5000;
const REPORT_SPEED_EVERY_MS = 1000;
/** Cada cuánto se mira si el juego llega a la velocidad. */
const MEASURE_EVERY_MS = 500;
const ACK_TIMEOUT_MS = 1000;

export interface EngineHostDeps {
  emulator: Emulator & Memory;
  storage: Storage;
  plugins: Plugins;
  /** Antes de volver copia lo que lleva el mensaje, salvo lo que se le transfiera. */
  post: (m: FromEngine, transfer?: Transferable[]) => void;
  /** Una partida de esta ROM que el emulador dejó en otro sitio, o null. Solo se pide si no hay `.sav`, y antes de cargarla. */
  misplacedSave?: (romPath: string) => Uint8Array | null;
  /** Los bytes de la ROM, para cambiarlos antes de cargarla. Solo se piden si la consola lo necesita (ADR 0072). */
  readRom: (path: string) => Promise<Uint8Array>;
  /** La ROM a trozos: para identificarla (ADR 0072) y para los plugins (puerto `ROM`, ADR 0035). */
  romFile: (path: string) => RomFile;
  /** El idioma de los avisos y motivos de los plugins (ADR 0075). */
  locale: Locale;
  now?: () => number;
  /** Arranca el bucle llamando a `tick` a menudo, y enseguida si responde que aún le queda trabajo; devuelve cómo pararlo. */
  schedule?: (tick: () => boolean) => () => void;
  /** El núcleo del emulador y su versión: se apunta en cada estado de guardado, para diagnosticar. */
  coreVersion?: string;
  /** La resolución pedida y la que hay, con el juego ya cargado (ADR 0070). Null si con esta consola no se puede subir. */
  resolution?: () => { wanted: number; shown: number } | null;
  /** Lo que lee el motor, para manejar el juego en las pruebas (`drive`). Sin esto, como en la versión publicada, esa orden no hace nada. */
  probe?: (session: Session) => unknown;
  /** Algo va mal en este juego sin que haya un error: para las estadísticas (ADR 0079). */
  problem?: (problem: Problem, details?: Record<string, string>) => void;
}

/**
 * El bucle de repuesto del motor: pide turno cada 4 ms, o en cuanto se pueda si aún queda trabajo. Windows lo da cuando
 * quiere (14 ms de mediana, a veces 30), así que con la ventana a la vista el ritmo lo marca la pantalla.
 */
export const everyTick = (tick: () => boolean) => {
  let again: NodeJS.Immediate | null = null;
  const run = () => {
    if (again) clearImmediate(again);
    again = tick() ? setImmediate(run) : null;
  };
  const id = setInterval(run, 4);
  return () => {
    clearInterval(id);
    if (again) clearImmediate(again);
  };
};

const romName = (romPath: string) =>
  romPath
    .split(/[\\/]/)
    .pop()!
    .replace(/\.[^.]+$/, '');
type SaveFileOrder = Extract<ToEngine, { t: 'save-file' }>;
type StateOrder = Extract<ToEngine, { t: 'state' }>;

/** La orden tal como la entiende el motor, o null si no es válida. */
function validStateOrder(m: StateOrder): { action: 'save' | 'load'; slot: number } | { action: 'undo' } | null {
  if (m.action === 'undo') return { action: 'undo' };
  if (m.action !== 'save' && m.action !== 'load') return null;
  return Number.isInteger(m.slot) && m.slot >= 1 && m.slot <= STATE_SLOTS ? { action: m.action, slot: m.slot } : null;
}

export class EngineHost {
  private readonly mailbox = new FrameMailbox();
  private readonly pluginListeners = new Set<(m: unknown) => void>();
  private session: Session | null = null;
  private cancelLoop: () => void = () => {};
  private fps = 60;
  private last = 0;
  /** Fotogramas que toca emular, con su fracción. */
  private owed = 0;
  /** El último refresco de la ventana: su hora en el reloj de ella, y cuándo llegó. */
  private refreshAt = NaN;
  private refreshSeenAt = -Infinity;
  /** Cuánto lleva esperando en la cola el refresco que se atiende: crece si el motor no da abasto. */
  private lateMs = 0;
  /** Lo que ha avanzado el bucle de repuesto desde el último refresco: el siguiente no lo vuelve a contar. */
  private fallbackMs = 0;
  private chosen = 1;
  private readonly governor = new SpeedGovernor();
  private busyFrames = 0;
  private busyMs = 0;
  private busySince = 0;
  /** Lo que cuesta emular un fotograma, más o menos: para saber cuándo una tanda se va a quedar sin tiempo. */
  private frameMs = 0;
  private sound: SoundSpeed | null = null;
  /**
   * Cómo frenar el sonido cambiando este juego, si se sabe; si el jugador lo quiere; y si el último fotograma ha salido así:
   * frenado en el juego (`slowed`) o por el emulador (`ownPace`), que ya lo da a su ritmo.
   */
  private pacing: SoundPacing | null = null;
  private wantsNormalSound = true;
  private slowed = false;
  private ownPace = false;
  /** Avisos de fotograma a los plugins: van a ritmo normal aunque el juego vaya acelerado. */
  private ticks = 0;
  private tickAcc = 0;
  private savedAt = 0;
  /** Desde cuándo se mide la velocidad real y cuántos fotogramas van. */
  private measuredAt = 0;
  private measuredFrames = 0;
  /** Clave de guardado. Solo se fija cuando la partida se ha restaurado bien: hasta entonces no se guarda nada. */
  private key = '';
  private lastSaved: Uint8Array | null = null;
  /** La partida tal como estaba al cargar: se copia en `.sav.bak` antes de la primera escritura de la sesión. */
  private pendingBackup: Uint8Array | null = null;
  /** La partida que hay en el disco: la que se leyó al cargar o la última que se escribió. */
  private onDisk: Uint8Array | null = null;
  /** Tras cargar un estado, el `.sav` del disco se copia en `.sav.estado.bak` antes de la primera escritura (ADR 0025). */
  private beforeStateBackup: Uint8Array | null = null;
  /** Huella de la ROM, la de antes de preparar el sonido: va en cada estado y se comprueba al cargarlo. */
  private romSha1 = '';
  private statesDir = '';
  /** Cuándo se guardó el estado de cada hueco (null: vacío). */
  private slots: (number | null)[] = new Array<number | null>(STATE_SLOTS).fill(null);
  /** El juego justo antes de la última carga, para «Deshacer carga». Solo en memoria: se pierde al cerrar. */
  private undo: Uint8Array | null = null;
  /** Las órdenes de estados van de una en una. */
  private stateOrders: Promise<void> = Promise.resolve();
  /** Una carga espera a que se escriba la partida guardada: mientras, el juego no avanza (no puede volver a guardar). */
  private settling = false;
  /** Cola de guardados: nunca se solapan dos escrituras de la partida. */
  private saving: Promise<void> = Promise.resolve();
  /** La panorámica (ADR 0064): quien sabe hacerla en este juego, la elegida, la de ahora y la de la última imagen dibujada. */
  private wideView: WideView | null = null;
  private wide: number | null = null;
  private wideNow: number | null = null;
  private drawnWide: number | null = null;
  /** Quien sabe reparar la partida si el juego se atasca al cargarla (ADR 0077), y si lo está. */
  private saveRepair: SaveRepair | null = null;
  private stuck = false;
  /** El archivo que se ha dado por bueno y espera a que el jugador confirme (ADR 0081). */
  private toImport: Uint8Array | null = null;
  private stopped = false;
  /** Lo último que ha pulsado la ventana, y la orden `drive` en marcha: mientras dura, manda ella. */
  private input: InputState = { buttons: 0, pointer: { x: 0, y: 0, pressed: false } };
  private driving: { id: number; left: number } | null = null;
  private emulated = 0;
  private lastReal: number | null = null;
  /** Un proceso, una ROM (ADR 0005): una segunda carga podría guardar la partida en el archivo de la primera. */
  private loadRequested = false;
  /** Imágenes enviadas que la ventana aún no ha confirmado, y cuándo se envió la última. */
  private unconfirmed = 0;
  private sentAt = -Infinity;
  /** La hora del refresco en el que se mandó la última, en el reloj de la ventana. */
  private imageAt = -Infinity;
  private readonly now: () => number;

  private readonly t: Texts['engine'];

  constructor(private readonly deps: EngineHostDeps) {
    this.t = texts[deps.locale].engine;
    this.now = deps.now ?? (() => performance.now());
    deps.emulator.onVideo((f) => {
      this.mailbox.put(f);
      this.drawnWide = this.wideNow;
    });
    deps.emulator.onAudio((s) => {
      const out = this.sound?.process(s, this.ownPace ? 1 : this.governor.target, this.slowed);
      if (!out?.length) return;
      const copy = out === s ? s.slice() : out; // el núcleo reutiliza su búfer
      deps.post({ t: 'audio', samples: copy.buffer as ArrayBuffer }, [copy.buffer as ArrayBuffer]);
    });
  }

  async handle(m: ToEngine): Promise<void> {
    if (m.t === 'load') return this.load(m.romPath, m.binding);
    if (m.t === 'input') {
      this.input = m.state;
      if (!this.driving) this.deps.emulator.setInput(m.state);
      return;
    }
    if (m.t === 'drive') return this.drive(m);
    if (m.t === 'frame-ack') {
      this.unconfirmed = Math.max(0, this.unconfirmed - 1);
      return;
    }
    if (m.t === 'refresh') return this.refresh(m.at);
    if (m.t === 'playback') {
      if (SPEEDS.includes(m.speed) && m.speed !== this.chosen) {
        this.chosen = m.speed;
        this.lastReal = null;
        this.governor.choose(m.speed);
        // La velocidad real se mide desde aquí: mezclada con la de antes, no diría nada.
        this.measuredAt = this.now();
        this.measuredFrames = 0;
        this.restartWork(this.measuredAt);
      }
      this.wantsNormalSound = m.normalSound !== false;
      return;
    }
    if (m.t === 'clock') {
      if (m.time === null) this.deps.emulator.setClockHour(null);
      else if (Object.hasOwn(DAY_TIMES, m.time)) this.deps.emulator.setClockHour(DAY_TIMES[m.time]);
      return;
    }
    if (m.t === 'wide') {
      if (m.ratio === null) this.wide = null;
      else if (Object.hasOwn(WIDE_RATIOS, m.ratio)) this.wide = WIDE_RATIOS[m.ratio];
      return;
    }
    if (m.t === 'state') return this.stateOrder(m);
    if (m.t === 'repair') return this.repairOrder();
    if (m.t === 'save-file') return this.saveFileOrder(m);
    if (m.t === 'plugin' || m.t === 'room' || m.t === 'net') {
      for (const cb of this.pluginListeners) cb(m); // cada adaptador se queda con los suyos
      return;
    }
    if (m.t === 'stop') return this.stop();
  }

  private readonly why = (err: unknown): string => (err instanceof Error ? err.message : String(err)) || this.t.noMessage;

  private async load(romPath: string, binding?: SaveBinding): Promise<void> {
    const { emulator, storage, plugins, post } = this.deps;
    if (this.loadRequested) {
      return post({ t: 'error', message: this.t.alreadyLoaded });
    }
    this.loadRequested = true;
    try {
      const file = this.deps.romFile(romPath);
      const id = await identifyRom(file, romPath, plugins, this.deps.locale);
      if (!id) return post({ t: 'error', message: this.t.unknownRom });

      if (this.stopped) return;
      if (binding && binding.sha1 !== id.rom.sha1) return post({ t: 'error', message: this.t.romChanged });
      const save = binding?.save ?? romName(romPath);
      const key = `saves/${save}.sav`;
      await this.recoverSave(key, romPath);
      if (this.stopped) return;
      const system = plugins.systems.find((s) => s.id === id.rom.systemId);
      // Solo se lee entera para cambiarla (ADR 0072): `readFile` no admite 2 GB. Si no, el emulador abre el archivo por su cuenta.
      const rom = system?.soundPacing ? await this.deps.readRom(romPath) : null;
      if (this.stopped) return;
      this.pacing = rom && system ? this.prepareSound(rom, system) : null; // ya identificada: estos cambios no cuentan en su huella
      const av = emulator.load(rom, romPath);
      this.fps = av.fps;
      this.sound = new SoundSpeed(av.sampleRate);
      const saved = await storage.get(key);
      const savedAt = await this.lastSave(key);
      if (this.stopped) return; // llegó stop mientras se leía: no arrancar ni guardar nada
      this.statesDir = `states/${save}`;
      this.slots = await this.stateTimes();
      if (this.stopped) return;
      if (saved && !emulator.writeSaveRam(saved)) {
        this.deps.problem?.('save_rejected');
        return post({ t: 'error', message: this.t.saveRejected });
      }
      this.lastSaved = emulator.saveRam();
      this.pendingBackup = this.onDisk = saved;
      this.romSha1 = id.rom.sha1;
      this.key = key; // a partir de aquí ya se puede guardar

      const ports = new PortRegistry();
      ports.set(EMULATOR, emulator);
      ports.set(MEMORY, emulator);
      ports.set(STORAGE, storage);
      ports.set(ROM, file);
      const toWindow = { postMessage: (msg: unknown) => post(msg as FromEngine), on: (cb: (m: unknown) => void) => this.listen(cb) };
      ports.set(UI_BRIDGE, createUiBridge(toWindow));
      ports.set(NETWORK, createNetworkProxy(toWindow)); // la sala la lleva la ventana (ADR 0013)
      this.session = startSession(id, plugins, ports, this.deps.locale);
      for (const f of this.session.features) if (!f.available) this.deps.problem?.('feature_unavailable', { feature: f.id });
      const wideView = this.session.ctx.capabilities.get(WIDE_VIEW);
      this.wideView = isUnavailable(wideView) ? null : wideView;
      const saveRepair = this.session.ctx.capabilities.get(SAVE_REPAIR);
      this.saveRepair = isUnavailable(saveRepair) ? null : saveRepair;

      post({ t: 'av', av });
      post({
        t: 'session',
        label: id.match?.label ?? id.rom.header.title,
        gameId: id.match?.gameId ?? null,
        locale: this.deps.locale,
        level: id.match?.level ?? null,
        gameCode: id.rom.header.gameCode,
        features: this.session.features,
        hello: peerHello(id, plugins, this.session.features),
        keepsSound: this.pacing !== null || !!emulator.setSoundSlowdown,
        screens: system?.screens ?? [],
        stick: system?.stick ?? false,
        withoutXY: system?.withoutXY ?? false,
        clockSetInGame: system?.clockSetInGame ?? false,
        canWiden: this.wideView !== null,
        resolution: this.deps.resolution ? this.deps.resolution() : { wanted: 1, shown: 1 },
        savedAt,
        states: this.states(),
      });
      this.last = this.savedAt = this.measuredAt = this.now();
      this.restartWork(this.last);
      this.owed = 0;
      this.cancelLoop = (this.deps.schedule ?? everyTick)(() => this.step());
    } catch (err) {
      console.error('No se pudo cargar el juego:', err);
      post({ t: 'error', message: this.t.loadFailed(this.why(err)) });
    }
  }

  /** Se escribe antes de arrancar: después, el emulador ya no la daría por perdida, y un corte la dejaría donde estaba. */
  private async recoverSave(key: string, romPath: string): Promise<void> {
    const { storage, misplacedSave } = this.deps;
    if (!misplacedSave || (await storage.get(key))) return;
    const found = misplacedSave(romPath);
    if (found) await storage.put(key, found);
  }

  /** Solo informa al jugador: si no se puede saber, no pasa nada. */
  private async lastSave(key: string): Promise<number | null> {
    try {
      return await this.deps.storage.savedAt(key);
    } catch (err) {
      console.error('No se pudo saber cuándo se guardó la partida:', err);
      return null;
    }
  }

  /** Cuándo se guardó cada hueco. Solo informa: si no se puede saber, el hueco sale vacío. */
  private stateTimes(): Promise<(number | null)[]> {
    const slots = Array.from({ length: STATE_SLOTS }, (_, i) => this.stateKey(i + 1));
    return Promise.all(
      slots.map((key) =>
        this.deps.storage.savedAt(key).catch((err) => {
          console.error(`No se pudo saber cuándo se guardó ${key}:`, err);
          return null;
        }),
      ),
    );
  }

  private stateKey(slot: number): string {
    return `${this.statesDir}/${slot}.state`;
  }

  private states() {
    return { slots: [...this.slots], canUndo: this.undo !== null };
  }

  /**
   * Una orden de estados. Van de una en una, y la siguiente sale aunque esta falle. Lo que llega de la ventana se vuelve
   * a validar: una acción desconocida o un hueco fuera de 1–4 se ignoran (deshacer, sobre todo, no tiene vuelta atrás).
   */
  private stateOrder(m: StateOrder): Promise<void> {
    const order = validStateOrder(m);
    if (!order) return Promise.resolve();
    const run = this.stateOrders.then(() => {
      if (!this.session || this.stopped || !this.key) return; // sin clave, la partida ya está reparada y este juego se cierra
      switch (order.action) {
        case 'save':
          return this.saveState(order.slot);
        case 'load':
          return this.loadState(order.slot);
        case 'undo':
          return this.undoLoad();
      }
    });
    this.stateOrders = run.catch((err) => console.error('Error en una orden de estados:', err));
    return run;
  }

  /** Reparar la partida. Va en la cola de los estados: cargar uno a la vez dejaría en el disco la partida equivocada. */
  private repairOrder(): Promise<void> {
    const run = this.stateOrders.then(() => this.repairSave());
    this.stateOrders = run.catch((err) => console.error('Error al reparar la partida:', err));
    return run;
  }

  /**
   * Cambia el `.sav` del disco por el reparado, con el original copiado antes en `.sav.reparada.bak`. Va aparte para no
   * pisar `.sav.bak`, que es de una sesión anterior. El juego en marcha tiene la de antes: si sale bien, ya no avanza ni guarda.
   */
  private async repairSave(): Promise<void> {
    if (!this.session || this.stopped || !this.key) return;
    const failed = (text: string) => this.deps.post({ t: 'repaired', ok: false, text });
    if (!this.saveRepair?.stuck()) return failed(this.t.repair.notStuck);
    this.settling = true;
    try {
      await this.saving; // detrás de las escrituras que ya estén en cola
      const original = await this.deps.storage.get(this.key);
      const fixed = original && this.saveRepair.repair(original);
      if (!fixed) {
        this.settling = false;
        this.deps.problem?.('save_not_repaired');
        return failed(this.t.repair.unknown);
      }
      await this.deps.storage.put(`${this.key}.reparada.bak`, original);
      await this.deps.storage.put(this.key, fixed);
    } catch (err) {
      this.settling = false;
      console.error('No se pudo escribir la partida reparada:', err);
      return failed(this.t.repair.failed(this.why(err)));
    }
    this.key = ''; // sin clave no se guarda nada
    this.deps.post({ t: 'repaired', ok: true });
  }

  /** Exportar o importar la partida. También en la cola de los estados: nada la cambia mientras tanto. */
  private saveFileOrder(m: SaveFileOrder): Promise<void> {
    const run = this.stateOrders.then(async () => {
      if (!this.session || this.stopped || !this.key) return;
      if (m.action === 'export') await this.exportSave();
      else if (m.action === 'check' && m.data instanceof Uint8Array) this.checkSave(m.data);
      else if (m.action === 'import') await this.importSave();
    });
    this.stateOrders = run.catch((err) => console.error('Error en una orden de la partida guardada:', err));
    return run;
  }

  private saveFileFailed(text: string): void {
    this.deps.post({ t: 'save-failed', text });
  }

  private async exportSave(): Promise<void> {
    if (this.locked()) return this.saveFileFailed(this.t.locked);
    try {
      await this.flushSave();
      const data = await this.deps.storage.get(this.key);
      if (!data) return this.saveFileFailed(this.t.saveFile.nothing);
      this.deps.post({ t: 'save-exported', data });
    } catch (err) {
      console.error('No se pudo leer la partida para exportarla:', err);
      this.saveFileFailed(this.t.saveFile.notExported(this.why(err)));
    }
  }

  /**
   * ¿Sirve este archivo para el juego cargado? Hay que mirarlo antes: el emulador acepta cualquier tamaño, y escribe un
   * trozo o deja fuera lo que sobre. En la 3DS no hay tamaño que comparar hasta que se guarda: entonces decide el motor.
   */
  private checkSave(file: Uint8Array): void {
    this.toImport = null;
    if (this.locked()) return this.saveFileFailed(this.t.locked);
    if (this.inDuoBattle()) return this.saveFileFailed(this.t.saveFile.inDuo);
    const data = rawSave(file);
    const current = this.deps.emulator.saveRam();
    const check = this.session!.ctx.capabilities.get(SAVE_CHECK);
    const known = !isUnavailable(check);
    if (!current && !known) return this.saveFileFailed(this.t.saveFile.saveFirst);
    if ((current && !sameSize(data, current)) || (known && !check.accepts(data))) return this.saveFileFailed(this.t.saveFile.notThisGame);
    this.toImport = data;
    this.deps.post({ t: 'save-checked', known });
  }

  /** Cambia el `.sav` del disco por el archivo aceptado, con el de antes en su propia copia. Como al reparar, el juego se queda parado. */
  private async importSave(): Promise<void> {
    if (this.locked()) return this.saveFileFailed(this.t.locked);
    if (this.inDuoBattle()) return this.saveFileFailed(this.t.saveFile.inDuo);
    const data = this.toImport;
    if (!data) return this.saveFileFailed(this.t.saveFile.chooseAgain);
    this.settling = true;
    try {
      await this.flushSave(); // lo último que haya guardado el juego también va en la copia
      const before = await this.deps.storage.get(this.key);
      if (before) await this.deps.storage.put(importBackupKey(this.key, new Date()), before);
      await this.deps.storage.put(this.key, data);
    } catch (err) {
      this.settling = false;
      console.error('No se pudo importar la partida:', err);
      return this.saveFileFailed(this.t.saveFile.notImported(this.why(err)));
    }
    this.key = ''; // sin clave no se guarda nada
    this.toImport = null;
    this.deps.post({ t: 'save-imported' });
  }

  private stateDone(ok: boolean, text: string): void {
    this.deps.post({ t: 'state-done', ok, text });
  }

  /** En un combate en pareja, desde que espera a la pareja hasta que acaba (ADR 0038). */
  private inDuoBattle(): boolean {
    const duel = this.session?.ctx.capabilities.get(DUO_BATTLE);
    return !!duel && !isUnavailable(duel) && ['challenged', 'joining', 'fighting'].includes(duel.phase());
  }

  /** El juego está haciendo algo a la vez que el de otro jugador (ADR 0082): volver atrás desharía solo este lado. */
  private locked(): boolean {
    const lock = this.session?.ctx.capabilities.get(STATE_LOCK);
    return !!lock && !isUnavailable(lock) && lock.locked;
  }

  private async saveState(slot: number): Promise<void> {
    if (this.locked()) return this.stateDone(false, this.t.locked);
    // Un estado así no se podría cargar: el otro juego del combate no estaría (ADR 0038).
    if (this.inDuoBattle()) return this.stateDone(false, this.t.states.saveInDuo);
    const data = this.deps.emulator.saveState(); // entre dos tandas de fotogramas: nunca a mitad de una
    if (!data) return this.stateDone(false, this.t.states.cannotSave);
    try {
      await this.deps.storage.put(this.stateKey(slot), packState({ rom: this.romSha1, core: this.deps.coreVersion ?? '' }, data));
    } catch (err) {
      console.error('No se pudo guardar un estado:', err);
      return this.stateDone(false, this.t.states.saveFailed(slot, this.why(err)));
    }
    this.slots[slot - 1] = Date.now();
    this.deps.post({ t: 'states', ...this.states() });
    this.stateDone(true, this.t.states.saved(slot));
  }

  private async loadState(slot: number): Promise<void> {
    let file: Uint8Array | null;
    try {
      file = await this.deps.storage.get(this.stateKey(slot));
    } catch (err) {
      console.error('No se pudo leer un estado:', err);
      return this.stateDone(false, this.t.states.readFailed(slot, this.why(err)));
    }
    if (!file) return this.stateDone(false, this.t.states.empty(slot));
    const state = unpackState(file);
    if (!state) return this.stateDone(false, this.t.states.damaged(slot));
    if (state.meta.rom !== this.romSha1) return this.stateDone(false, this.t.states.otherRom(slot));
    await this.withSaveWritten(
      (why) => this.t.states.notLoaded(slot, why),
      () => {
        if (this.locked()) return this.stateDone(false, this.t.locked);
        const before = this.deps.emulator.saveState();
        if (!before) return this.stateDone(false, this.t.states.cannotLoad);
        // Cargar en mitad de un combate en pareja es irse de él, y no se puede volver: el otro ya no estaría.
        const leaving = this.inDuoBattle();
        if (!this.restore(state.data)) {
          this.deps.emulator.loadState(before); // por si el emulador se quedó a medias
          this.deps.problem?.('state_rejected');
          return this.stateDone(false, this.t.states.loadRejected(slot));
        }
        this.undo = leaving ? null : before;
        this.deps.post({ t: 'states', ...this.states() });
        this.stateDone(true, leaving ? this.t.states.loadedLeavingDuo(slot) : this.t.states.loaded(slot));
      },
    );
  }

  private async undoLoad(): Promise<void> {
    const before = this.undo;
    if (!before) return this.stateDone(false, this.t.states.nothingToUndo);
    await this.withSaveWritten(
      (why) => this.t.states.notUndone(why),
      () => {
        if (this.locked()) return this.stateDone(false, this.t.locked);
        if (!this.restore(before)) return this.stateDone(false, this.t.states.undoRejected);
        this.undo = null;
        this.deps.post({ t: 'states', ...this.states() });
        this.stateDone(true, this.t.states.undone);
      },
    );
  }

  /**
   * Carga (`load`) con la partida ya escrita: antes lleva al disco lo que el juego haya guardado y aún no se haya
   * escrito (el guardado periódico tarda hasta 5 s), porque después de cargar ya no se escribiría. Mientras, el juego no
   * avanza, así que no puede volver a guardar a medias. Si esa escritura falla, no carga y lo avisa con `failed`; si
   * entretanto se ha parado el motor, tampoco carga.
   */
  private async withSaveWritten(failed: (why: string) => string, load: () => void): Promise<void> {
    this.settling = true;
    try {
      // Va detrás de las escrituras que ya estén en cola, y con el juego parado no se añade ninguna.
      const failure = await this.flushSave().then(() => null, this.why);
      if (failure !== null) return this.stateDone(false, failed(failure));
      if (this.session && !this.stopped) load();
    } finally {
      this.settling = false;
    }
  }

  /**
   * Carga un estado sin escribir el `.sav` (ADR 0025): la memoria de guardado que trae cuenta como ya escrita, así que
   * el `.sav` solo cambia cuando el juego guarde de verdad. Antes de esa escritura se copiará el que hay en el disco.
   */
  private restore(data: Uint8Array): boolean {
    if (!this.deps.emulator.loadState(data)) return false;
    this.lastSaved = this.deps.emulator.saveRam();
    this.beforeStateBackup = this.onDisk;
    this.last = this.now(); // el juego sigue desde aquí: lo que tardó la carga no se recupera
    this.owed = 0;
    this.restartWork(this.last);
    return true;
  }

  /** Prepara la copia de la ROM para poder llevar el sonido a su ritmo. Si algo falla, el juego va como siempre. */
  private prepareSound(rom: Uint8Array, system: SystemPlugin): SoundPacing | null {
    try {
      const pacing = system.soundPacing?.(rom) ?? null;
      const patches = pacing?.patches ?? [];
      const outside = patches.find((p) => p.offset < 0 || p.offset + p.bytes.length > rom.length);
      if (outside) throw new Error(`cambio fuera de la ROM, en ${outside.offset}`); // todos o ninguno: nunca a medias
      for (const p of patches) rom.set(p.bytes, p.offset);
      return pacing;
    } catch (err) {
      console.error('No se pudo preparar el sonido:', err);
      return null;
    }
  }

  /** Dice a la consola, o al emulador si sabe hacerlo él, a qué ritmo va el sonido en el fotograma siguiente; a 1× si no hay que frenarlo. */
  private paceSound(speed: number): void {
    const slow = this.wantsNormalSound ? speed : 1;
    if (!this.pacing) {
      this.ownPace = !!this.deps.emulator.setSoundSlowdown?.(slow) && this.wantsNormalSound;
      return;
    }
    const { region, address, bytes } = this.pacing.pace(slow);
    this.slowed = this.deps.emulator.write(region, address, bytes) && this.wantsNormalSound;
  }

  private listen(cb: (m: unknown) => void): Disposable {
    this.pluginListeners.add(cb);
    return { dispose: () => this.pluginListeners.delete(cb) };
  }

  /**
   * Turno del bucle de repuesto. Solo hace algo si la ventana no marca el ritmo. Devuelve true si quedan fotogramas por
   * hacer: hay que volver enseguida.
   */
  step(): boolean {
    const t = this.now();
    if (t - this.refreshSeenAt < REFRESH_GONE_MS) return false;
    this.fallbackMs += t - this.last;
    return this.advance((t - this.last) * this.framesPerMs(), t, null);
  }

  /**
   * La pantalla se refresca: el juego avanza lo que ha pasado desde el refresco anterior, contado con la hora de la
   * pantalla. Así cada imagen avanza lo mismo aunque el aviso llegue unos milisegundos antes o después, y si el motor
   * se atasca y le llegan varios juntos, cada uno trae solo su parte.
   */
  private refresh(at: number): void {
    const t = this.now();
    const since = at - this.refreshAt;
    const sensible = since >= 0 && since < REFRESH_MAX_GAP_MS;
    // Lo que avanzó el bucle de repuesto mientras no había refrescos ya está contado.
    let ms = sensible ? Math.max(0, since - this.fallbackMs) : t - this.last;
    // Ha pasado más tiempo aquí que en la pantalla: los refrescos se están acumulando. Con demasiados, este tiempo se
    // pierde. Si no, el juego iría siempre por detrás, y los controles con él.
    this.lateMs = sensible ? Math.max(0, this.lateMs + (t - this.refreshSeenAt) - since) : 0;
    if (this.lateMs > MAX_BACKLOG_MS) ms = 0;
    const regular = sensible && this.fallbackMs === 0 && since < REFRESH_GONE_MS;
    this.refreshAt = at;
    this.refreshSeenAt = t;
    // Lo que el bucle de repuesto avanzó de más que este refresco se descuenta de los siguientes que estaban esperando.
    this.fallbackMs = sensible ? Math.max(0, this.fallbackMs - since) : 0;
    const due = ms * this.framesPerMs();
    const whole = Math.round(due);
    this.advance(regular && Math.abs(due - whole) < whole * ALMOST_WHOLE ? whole : due, t, at);
  }

  /** Las pruebas juegan contando fotogramas del juego: con el reloj, si el PC va lento, cada tecla caería en otro sitio. */
  private drive({ id, frames, state }: Extract<ToEngine, { t: 'drive' }>): void {
    if (!this.deps.probe) return;
    const fail = (error: string) => this.deps.post({ t: 'driven', id, error });
    if (!this.session) return fail('No hay ningún juego en marcha');
    if (!Number.isInteger(frames) || frames < 0) return fail(`No son fotogramas: ${frames}`);
    if (this.driving) return fail('Hay otra orden en marcha');
    if (frames === 0) return this.driven(this.session, id);
    this.driving = { id, left: frames };
    this.deps.emulator.setInput(state);
  }

  private driven(session: Session, id: number): void {
    if (this.driving) this.deps.emulator.setInput(this.input);
    this.driving = null;
    this.deps.post({ t: 'driven', id, frame: this.emulated, speed: { real: this.lastReal, chosen: this.chosen }, game: this.deps.probe?.(session) });
  }

  private framesPerMs(): number {
    return (this.fps / 1000) * this.governor.target;
  }

  /**
   * Emula `due` fotogramas más los que quedaran pendientes y manda el último a la ventana. Devuelve si aún quedan.
   * `refreshAt`: la hora del refresco que lo pide; null si es el bucle de repuesto.
   */
  private advance(due: number, t: number, refreshAt: number | null): boolean {
    if (!this.session || this.stopped) return false; // al parar, el juego se queda como se va a guardar
    if (this.settling) {
      this.last = t; // una carga espera a que se escriba la partida: este tiempo no se recupera
      this.restartWork(t);
      return false;
    }
    const speed = this.governor.target;
    this.owed += due;
    this.last = t;
    const limit = Math.ceil(MAX_CATCH_UP * Math.max(1, speed));
    const imageDue = this.imageDue(t, refreshAt);
    let n = 0;
    // El margen es por el redondeo: tres veces 1/3 no llega a 1.
    for (let last = false; !last && this.owed >= 1 - 1e-6;) {
      const started = this.now();
      // Solo se ve el último de la tanda, así que hay que saber cuál es antes de emularlo.
      last = this.owed < 2 - 1e-6 || n + 1 >= limit || started - t + 2 * this.frameMs >= MAX_BATCH_MS;
      this.paceSound(speed);
      // Si no toca ni un fotograma por refresco, el siguiente puede no traer ninguno: este se guarda dibujado para él.
      const draw = last && (imageDue || due < 1);
      this.wideNow = this.wideView?.apply(this.wide) ?? null;
      if (draw) this.mailbox.repeat(); // si el emulador trae una nueva, ocupa su sitio
      this.deps.emulator.runFrame(draw);
      this.owed -= 1;
      n++;
      this.emulated++;
      if (this.driving && --this.driving.left === 0) this.driven(this.session, this.driving.id);
      this.tick(this.session, speed);
      const cost = this.now() - started;
      this.frameMs = this.frameMs === 0 ? cost : this.frameMs + (cost - this.frameMs) * 0.2;
    }
    this.measuredFrames += n;
    const behind = this.owed >= 1;
    this.owed = Math.min(this.owed, Math.max(1, MAX_BACKLOG_MS * this.framesPerMs()));
    this.reportSpeed(t);
    if (t - this.savedAt >= SAVE_EVERY_MS) {
      this.savedAt = t;
      this.flushSave().catch((err) => {
        console.error('No se pudo guardar la partida:', err);
        this.deps.post({ t: 'error', message: this.t.saveFailed(this.why(err)), saving: true });
      });
    }
    if (imageDue && this.sendFrame(t) && refreshAt !== null) this.imageAt = refreshAt;
    if (n > 0) this.measure(n, t);
    return behind;
  }

  /** ¿Puede recibir ahora la ventana una imagen nueva? Si no, no hace falta ni dibujarla. */
  private imageDue(t: number, refreshAt: number | null): boolean {
    // La ventana va lenta. Si tarda más de 1 s, las que no ha confirmado se dan por perdidas y se sigue enviando.
    if (t - this.sentAt >= ACK_TIMEOUT_MS) this.unconfirmed = 0;
    if (this.unconfirmed >= MAX_UNCONFIRMED) return false;
    if (refreshAt === null) return t - this.sentAt >= MIN_FRAME_GAP_MS;
    return !(Math.abs(refreshAt - this.imageAt) < MIN_IMAGE_GAP_MS); // así, con una hora sin sentido (NaN), sí
  }

  /** Avisa a los plugins de que el juego ha avanzado, sin pasar del ritmo normal: no tienen que saber de velocidades. */
  private tick(session: Session, speed: number): void {
    this.tickAcc += 1 / Math.max(1, speed);
    if (this.tickAcc < 1 - 1e-9) return; // 1/3 + 1/3 + 1/3 no llega a 1 por el redondeo
    this.tickAcc = Math.max(0, this.tickAcc - 1);
    session.ctx.events.emit('frame', ++this.ticks);
    const stuck = this.saveRepair?.stuck() ?? false;
    if (stuck === this.stuck) return;
    this.stuck = stuck;
    if (stuck) this.deps.problem?.('save_stuck');
    this.deps.post({ t: 'stuck', about: stuck ? this.saveRepair!.about : null });
  }

  /** Apunta la tanda que empezó en `t`. Cada medio segundo, el regulador mira si el juego está llegando a su velocidad. */
  private measure(frames: number, t: number): void {
    const now = this.now();
    this.busyFrames += frames;
    this.busyMs += now - t;
    if (now - this.busySince < MEASURE_EVERY_MS) return;
    const before = this.governor.target;
    this.governor.measure({ ms: now - this.busySince, frames: this.busyFrames, busyMs: this.busyMs }, this.fps);
    if (this.governor.target < before) this.owed = Math.min(this.owed, 1); // lo que no dio tiempo a hacer no se recupera
    this.restartWork(now);
  }

  /** Vuelve a medir desde `t`: lo de antes no dice si el PC llega (otra velocidad, o el juego estaba parado). */
  private restartWork(t: number): void {
    this.busyFrames = this.busyMs = 0;
    this.busySince = t;
  }

  private reportSpeed(t: number): void {
    const ms = t - this.measuredAt;
    if (ms < REPORT_SPEED_EVERY_MS) return;
    this.lastReal = (this.measuredFrames * 1000) / this.fps / ms;
    this.deps.post({ t: 'speed', real: this.lastReal });
    this.measuredAt = t;
    this.measuredFrames = 0;
  }

  /** Manda la última imagen dibujada, si hay. */
  private sendFrame(t: number): boolean {
    const f = this.mailbox.take();
    if (!f) return false;
    this.unconfirmed++;
    this.sentAt = t;
    if (f === 'repeated') {
      this.deps.post({ t: 'frame-repeated' });
      return true;
    }
    // `post` ya hace su copia: el búfer del núcleo, que lo reutiliza, se puede dar tal cual si solo lleva la imagen.
    const whole = f.rgba.byteLength === f.rgba.buffer.byteLength ? f.rgba : f.rgba.slice();
    this.deps.post({ t: 'frame', rgba: whole.buffer as ArrayBuffer, width: f.width, height: f.height, wide: this.drawnWide });
    return true;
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
    await this.backupBeforeState();
    // Se apunta antes de esperar: así dos guardados seguidos no escriben lo mismo dos veces.
    const previous = this.lastSaved;
    this.lastSaved = data;
    try {
      await this.deps.storage.put(this.key, data);
    } catch (err) {
      this.lastSaved = previous; // no se guardó: el próximo intento debe volver a escribir
      throw err;
    }
    this.onDisk = data;
    this.deps.post({ t: 'saved', at: Date.now() });
  }

  /** Antes de la primera escritura de la sesión, copia en `.sav.bak` la partida que había al cargar. Si falla, no se toca el `.sav`. */
  private async backupOnce(): Promise<void> {
    if (!this.pendingBackup) return;
    try {
      await this.deps.storage.put(`${this.key}.bak`, this.pendingBackup);
    } catch (err) {
      throw new Error(this.t.backupFailed(this.why(err)), { cause: err });
    }
    this.pendingBackup = null;
  }

  /** Tras cargar un estado, antes de la primera escritura copia el `.sav` del disco en `.sav.estado.bak`. Si falla, no se toca el `.sav`. */
  private async backupBeforeState(): Promise<void> {
    if (!this.beforeStateBackup) return;
    try {
      await this.deps.storage.put(`${this.key}.estado.bak`, this.beforeStateBackup);
    } catch (err) {
      throw new Error(this.t.stateBackupFailed(this.why(err)), { cause: err });
    }
    this.beforeStateBackup = null;
  }

  /** Al cambiar, congela los fotogramas pero conserva el bucle hasta confirmar la escritura. */
  async stop(changing = false): Promise<void> {
    const checkBattle = () => {
      if (changing && this.locked()) throw Error(this.t.locked);
      if (changing && this.inDuoBattle()) throw Error(this.t.duoBattle);
    };
    checkBattle();
    this.stopped = true;
    try {
      await this.stateOrders;
      try {
        await this.flushSave();
      } catch (err) {
        console.error('No se pudo guardar la partida al cerrar:', err);
        const reason = this.t.saveFailed(this.why(err));
        if (changing) throw Error(reason, { cause: err });
        this.deps.post({ t: 'error', message: reason });
      }
      checkBattle();
    } catch (err) {
      this.stopped = false;
      throw err;
    }
    this.cancelLoop();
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
