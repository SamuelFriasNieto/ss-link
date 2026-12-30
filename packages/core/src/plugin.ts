// Tipos de plugin (ADR 0002). Los plugins se registran en una lista fija en la raíz de composición de cada app.
import type { CapabilityRegistry } from './capabilities';
import type { EventBus } from './events';
import type { Disposable, Key } from './keys';
import type { Locale } from './locale';
import type { MemoryPart, MemoryRegion, MemoryView } from './memory';
import type { PortRegistry, RomReader } from './ports';

export interface RomHeader {
  title: string;
  gameCode: string;
}

export interface RomInfo {
  sha1: string;
  header: RomHeader;
  systemId: string;
}

/** Cómo reconoció un motor la ROM (ADR 0008). */
export interface EngineGame {
  id: string;
  name: string;
  prefixes: readonly string[];
  coverUrl: string;
}

export interface EngineMatch {
  gameId: string;
  engineId: string;
  level: 'exact' | 'code' | 'prefix';
  versionId: string | null;
  label: string;
}

export interface SessionIdentity {
  rom: RomInfo;
  match: EngineMatch | null;
}

export type CoreEvents = {
  /**
   * El juego ha avanzado; lleva la cuenta de avisos. No pasa del ritmo normal de la consola (unos 60 por segundo)
   * aunque el juego vaya acelerado: entre dos avisos puede haber varios fotogramas emulados (ADR 0021).
   */
  frame: number;
  'session:start': SessionIdentity;
  'session:end': undefined;
};

export interface SessionContext {
  rom: RomInfo;
  match: EngineMatch | null;
  /** El idioma de los textos para el jugador: avisos y motivos (ADR 0075). No cambia durante la sesión. */
  locale: Locale;
  capabilities: CapabilityRegistry;
  ports: PortRegistry;
  events: EventBus<CoreEvents>;
  /** Copia actual de una región (por defecto, la primera del sistema) o de un trozo de ella, o null. */
  memory(region?: string, part?: MemoryPart): MemoryView | null;
}

/** Una pantalla de la consola: su sitio dentro de la imagen que da el emulador, y si es táctil (ADR 0022). Siempre en píxeles de la consola, aunque la imagen venga a más resolución (ADR 0070). */
export interface ScreenArea {
  x: number;
  y: number;
  width: number;
  height: number;
  touch: boolean;
}

/**
 * Una pantalla de la consola tal como se ve en la ventana (ADR 0048): su sitio en la imagen del emulador y su caja, en
 * píxeles de la ventana, dentro del hueco del juego. Para lo que una funcionalidad dibuja encima del juego.
 */
export interface PlacedScreen {
  area: ScreenArea;
  left: number;
  top: number;
  width: number;
  height: number;
}

/** Un cambio en la copia de la ROM que se le da al emulador. El archivo del jugador nunca se toca. */
export interface RomPatch {
  offset: number;
  bytes: Uint8Array;
}

/** Cómo llevar el sonido de un juego a su propio ritmo aunque el juego vaya a otro (ADR 0021). */
export interface SoundPacing {
  /** Hay que aplicarlos antes de cargar la ROM. Mientras no se escriba ningún ritmo, el sonido va como siempre. */
  patches: RomPatch[];
  /** Lo que hay que escribir en la memoria de la consola para que el sonido vaya `slowdown` veces más lento que el juego. */
  pace(slowdown: number): { region: string; address: number; bytes: Uint8Array };
}

export interface SystemPlugin {
  kind: 'system';
  id: string;
  name: string;
  /** Extensiones de archivo en minúsculas, con punto. */
  extensions: string[];
  /** Una región puede tener huecos: leer un trozo que el juego no usa da null, y leerla entera también (ADR 0074). */
  memoryMap: MemoryRegion[];
  /** Sus pantallas, empezando por la principal. Cómo se colocan lo decide la app. */
  screens: ScreenArea[];
  /** Tiene un joystick, aparte de la cruceta (ADR 0076). Sin él, el del mando hace de cruceta. */
  stick?: boolean;
  /** No tiene botones X e Y: la app no los enseña ni los manda. Algún emulador los usa para otra cosa, como el turbo. */
  withoutXY?: boolean;
  /** Algunos de sus juegos cuentan desde la hora que el jugador pone dentro de ellos, no desde la del reloj de la consola: la app lo avisa (ADR 0026). */
  clockSetInGame?: boolean;
  /**
   * Null si no es una ROM de esta consola. Si lo es pero no se puede jugar (está cifrada), falla con un mensaje para el
   * jugador, en el idioma `locale`: aún no hay sesión de la que leerlo (ADR 0074 y 0075). Lee solo los bytes de la cabecera: el archivo puede ocupar 2 GB (ADR 0072).
   */
  readHeader(rom: RomReader, locale: Locale): Promise<RomHeader | null>;
  /**
   * Null si no se reconoce cómo genera el sonido este juego. Sin este método, la consola no lo permite, y la app no lee
   * la ROM entera: solo hace falta para aplicar estos cambios (ADR 0072).
   */
  soundPacing?(rom: Uint8Array): SoundPacing | null;
}

export interface FamilyPlugin {
  kind: 'family';
  id: string;
  name: string;
  /** Versión del formato común de red de la familia (ADR 0006, 0013), si tiene. Va en el anuncio de juego. */
  wireVersion?: number;
  appliesTo(rom: RomInfo): boolean;
  activate(ctx: SessionContext): Disposable;
}

export interface EnginePlugin {
  kind: 'engine';
  games: readonly EngineGame[];
  id: string;
  name: string;
  systemId: string;
  familyId: string;
  identify(rom: RomInfo): EngineMatch | null;
  /**
   * Si la ROM lleva de verdad el programa de esa coincidencia (ADR 0008): el código de la cabecera lo conservan muchos hacks
   * con la memoria en otro sitio. Con false, este motor no la reconoce. `identifyRom` solo lo pregunta si la huella no es
   * exacta. Sin este método, vale siempre. Lee solo unos trozos: el archivo puede ocupar 2 GB (ADR 0072).
   */
  confirm?(match: EngineMatch, rom: RomReader): Promise<boolean>;
  activate(ctx: SessionContext, match: EngineMatch): Disposable;
}

export interface FeaturePlugin {
  kind: 'feature';
  id: string;
  name: string;
  /** Capacidades que necesita (ADR 0009). */
  requires: Key<unknown>[];
  /** Puertos que necesita; si no existen en la plataforma, la funcionalidad no está disponible (ADR 0007). */
  requiresPorts?: Key<unknown>[];
  activate(ctx: SessionContext): Disposable;
}

export interface Plugins {
  systems: SystemPlugin[];
  families: FamilyPlugin[];
  engines: EnginePlugin[];
  features: FeaturePlugin[];
}

export interface FeatureStatus {
  id: string;
  name: string;
  available: boolean;
  reason?: string;
}
