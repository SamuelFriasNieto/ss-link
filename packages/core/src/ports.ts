// Puertos del núcleo (ADR 0001): interfaces que implementan los adaptadores. Cambiar algo aquí necesita ADR.
import { defineKey, type Disposable, type Key } from './keys';
import type { MemoryPart, MemoryRegion, MemoryView } from './memory';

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

/** Una imagen con todas las pantallas. Mide lo que declara la consola (`SystemPlugin.screens`) o un múltiplo entero, el mismo a lo ancho y a lo alto (ADR 0070). */
export interface VideoFrame {
  rgba: Uint8ClampedArray;
  width: number;
  height: number;
}

/** Estado de los mandos: `buttons` es una máscara de bits (bit = id del botón libretro). */
export interface InputState {
  buttons: number;
  /** De -0x7fff a 0x7fff en cada eje, sobre la imagen entera; a la derecha y abajo, positivo. */
  pointer: { x: number; y: number; pressed: boolean };
  /** El joystick de la consola (`SystemPlugin.stick`), con el mismo rango y sentido que `pointer`. Sin él, está suelto (ADR 0076). */
  stick?: { x: number; y: number };
}

export interface Emulator {
  /**
   * Arranca el juego. `rom`: sus bytes, si hay que darle una copia con cambios (`RomPatch`). Con null, el emulador lee el
   * archivo de `path` por su cuenta: así la app no tiene que leer entera una ROM de 2 GB (ADR 0072).
   */
  load(rom: Uint8Array | null, path: string): AvInfo;
  /**
   * Avanza un fotograma. Con `draw` a false, su imagen no se va a ver (el juego va acelerado): el juego avanza exactamente
   * igual, y quien emula puede ahorrarse prepararla y no avisar a `onVideo`. Es una ayuda para ir más rápido, no una
   * obligación. Por defecto se dibuja (ADR 0027).
   */
  runFrame(draw?: boolean): void;
  setInput(state: InputState): void;
  onVideo(cb: (frame: VideoFrame) => void): void;
  onAudio(cb: (samples: Int16Array) => void): void;
  saveRam(): Uint8Array | null;
  writeSaveRam(data: Uint8Array): boolean;
  /**
   * Estado de guardado: una copia de todo el juego tal como está, o null si ahora no se puede (sin juego, o el emulador
   * no lo permite). Los estados los guarda y los carga la app, nunca una funcionalidad por su cuenta (ADR 0025).
   */
  saveState(): Uint8Array | null;
  /**
   * Vuelve a un estado de `saveState`. False, sin tocar el juego, si el estado está dañado o el emulador no lo acepta.
   * No sabe de qué juego es un estado: puede aceptar el de otra ROM. Eso lo comprueba quien carga (ADR 0025).
   */
  loadState(data: Uint8Array): boolean;
  /**
   * La hora del reloj de la consola. Con null, sigue a la del PC a cualquier velocidad del juego. Con un número de 0 a
   * 23, se queda en esa hora: la fecha, los minutos y los segundos siguen siendo los del PC (ADR 0026).
   */
  setClockHour(hour: number | null): void;
  /**
   * La hora que tiene ahora el reloj de la consola, de 0 a 23: la de `setClockHour`, o la del PC (ADR 0026). Opcional:
   * quien no la sepa no la ofrece, y quien la use cae en la del PC.
   */
  clockHour?(): number;
  /**
   * Lleva el sonido `slowdown` veces más despacio que el juego, sin cambiar su tono, desde el fotograma siguiente (ADR 0021):
   * con el juego a esa misma velocidad, sale a su ritmo y no hay que tocarlo. 1 es el de la consola. False si no puede ir
   * a ese. Un estado no lo lleva. Opcional: solo lo ofrece quien sabe hacerlo sin cambiar el juego; donde no, está
   * `SystemPlugin.soundPacing`.
   */
  setSoundSlowdown?(slowdown: number): boolean;
  unload(): void;
}

export interface Memory {
  regions(): MemoryRegion[];
  /**
   * Copia actual de una región, o null si no existe o no hay juego cargado. Con `part`, solo ese trozo, con las mismas
   * direcciones; null si no cabe entero en la región o si el juego no usa alguna parte. En una consola con la memoria en
   * zonas sueltas, la región entera es siempre null (ADR 0074). Copiar una región entera cuesta: quien lea en cada
   * fotograma, que pida solo lo que necesita (ADR 0028). Puede ser la misma copia para varios lectores: no se modifica.
   */
  read(region: string, part?: MemoryPart): MemoryView | null;
  /**
   * Escribe en la memoria de la consola. False, sin escribir nada, si no hay juego cargado, si no cabe entero en la
   * región o si el juego no usa alguna parte (ADR 0074). No sirve para cambiar código que el juego ya haya ejecutado: el emulador puede tener una copia (ADR 0021).
   * Para eso está `writeCode`.
   */
  write(region: string, address: number, bytes: Uint8Array): boolean;
  /**
   * Escribe código, y el juego ejecuta el nuevo aunque ya hubiera ejecutado el de antes (ADR 0037). Todos los trozos o
   * ninguno: false, con la memoria como estaba, si alguno no cabe o si el emulador no puede (ahora, o nunca). Para el juego unas
   * décimas de segundo como mucho: nunca en cada fotograma.
   */
  writeCode(region: string, pieces: readonly MemoryPiece[]): boolean;
  /**
   * Guarda este momento del juego, en la memoria del PC, y devuelve cómo volver a él (ADR 0039). Null si no se
   * puede. `back` deja el juego como estaba, y false, sin cambiar nada, si ya no se puede. No es un estado de guardado:
   * no sale de aquí, y es para deshacer algo que se ha empezado y no puede acabar. Puede parar el juego cerca de un segundo, y en la
   * 3DS no deshace una partida guardada entre medias (ADR 0074).
   */
  checkpoint(): { back(): boolean } | null;
}

/** Unos bytes y dónde van. */
export interface MemoryPiece {
  address: number;
  bytes: Uint8Array;
}

export interface Storage {
  get(key: string): Promise<Uint8Array | null>;
  put(key: string, data: Uint8Array): Promise<void>;
  /** Cuándo se escribió por última vez (milisegundos desde 1970), también en otra sesión, o null si no existe. */
  savedAt(key: string): Promise<number | null>;
}

export interface UiChannel<M> {
  post(msg: M): void;
  on(cb: (msg: M) => void): Disposable;
}

/** Canal tipado entre la lógica de un plugin (motor) y su interfaz (ventana). */
export interface UiBridge {
  channel<M>(pluginId: string): UiChannel<M>;
}

/** Lo que anuncia un jugador de la sala sobre el juego que tiene cargado (ADR 0006, 0013). */
export interface PeerHello {
  systemId: string;
  familyId: string | null;
  engineId: string | null;
  versionId: string | null;
  /** Lo que se muestra: el nombre de la versión reconocida o, si no, el título de la cabecera. */
  label: string;
  /** Versión del formato común de red de su familia (`FamilyPlugin.wireVersion`), o null si no tiene. */
  familyWire: number | null;
  /** Ids de las funcionalidades activas en su sesión. */
  features: string[];
}

/**
 * Otro jugador de la sala. `game` es null mientras no tenga un juego cargado. Todo lo escribe el cliente de ese
 * jugador: quien implementa `NETWORK` solo entrega jugadores validados con `parseRoomPeer`, y `name` y `label`
 * se muestran siempre como texto.
 */
export interface RoomPeer {
  id: string;
  name: string;
  appVersion: string;
  game: PeerHello | null;
}

/**
 * Canal de una funcionalidad con las mismas funcionalidades de los demás jugadores. Lo que llega no es de fiar: valídalo.
 * Una funcionalidad puede tener varios: su id, o su id seguido de `.` y un nombre (`friend-panel.duo`, ADR 0031).
 */
export interface NetChannel {
  /**
   * A un jugador (su `id`) o a todos (`'*'`), nunca a uno mismo. Fuera de una sala, a un id que ya no está o si
   * el mensaje pasa del tamaño máximo de la sala (`ROOM_LIMITS.messageBytes`), se descarta sin error.
   */
  send(to: string | '*', msg: unknown): void;
  on(cb: (from: string, msg: unknown) => void): Disposable;
}

/**
 * La sala en la que está el jugador (ADR 0013). Entrar y salir lo decide la app, no las funcionalidades:
 * ellas ven quién hay y hablan por su canal. Lo implementa la plataforma con jugadores ya validados (`parseRoomPeer`).
 */
export interface Network {
  /** Los demás jugadores de la sala, sin uno mismo. Fuera de una sala, vacío. */
  peers(): RoomPeer[];
  /** Avisa con la lista nueva cada vez que cambia: alguien entra, sale o cambia de juego. No avisa al suscribirse. */
  onPeers(cb: (peers: RoomPeer[]) => void): Disposable;
  /** `featureId`: el id de la funcionalidad, o el id seguido de `.` y un nombre. `app.` es de la app (ADR 0019). */
  channel(featureId: string): NetChannel;
}

/**
 * La ROM cargada, de solo lectura y a trozos (ADR 0035): para sacar de ella lo que el juego no tiene en memoria, como
 * los sprites. A trozos, porque guardar otra copia entera costaría 128 MiB en una DS. Más allá del final da los bytes
 * que haya (ninguno, si empieza fuera).
 */
export interface RomReader {
  read(offset: number, length: number): Promise<Uint8Array>;
}

/**
 * El archivo de una ROM, para identificarla sin cargarla entera (ADR 0072). La huella la calcula quien lo lee: Web Crypto,
 * lo único que hay en todas las plataformas, no admite trozos.
 */
export interface RomFile extends RomReader {
  /** SHA-1 del archivo entero, en hexadecimal y minúsculas. Lo recorre todo: con 2 GB tarda segundos. */
  sha1(): Promise<string>;
}

export const EMULATOR = defineKey<Emulator>('core.emulator');
export const MEMORY = defineKey<Memory>('core.memory');
export const STORAGE = defineKey<Storage>('core.storage');
export const UI_BRIDGE = defineKey<UiBridge>('core.ui-bridge');
export const NETWORK = defineKey<Network>('core.network');
export const ROM = defineKey<RomReader>('core.rom');
