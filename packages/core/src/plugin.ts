// Tipos de plugin (ADR 0002). Los plugins se registran en una lista fija en la raíz de composición de cada app.
import type { CapabilityRegistry } from './capabilities';
import type { EventBus } from './events';
import type { Disposable, Key } from './keys';
import type { MemoryRegion, MemoryView } from './memory';
import type { PortRegistry } from './ports';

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
export interface EngineMatch {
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
  frame: number;
  'session:start': SessionIdentity;
  'session:end': undefined;
};

export interface SessionContext {
  rom: RomInfo;
  match: EngineMatch | null;
  capabilities: CapabilityRegistry;
  ports: PortRegistry;
  events: EventBus<CoreEvents>;
  /** Copia actual de una región (por defecto, la primera del sistema), o null. */
  memory(region?: string): MemoryView | null;
}

export interface SystemPlugin {
  kind: 'system';
  id: string;
  name: string;
  /** Extensiones de archivo en minúsculas, con punto. */
  extensions: string[];
  memoryMap: MemoryRegion[];
  readHeader(rom: Uint8Array): RomHeader | null;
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
  id: string;
  name: string;
  systemId: string;
  familyId: string;
  identify(rom: RomInfo): EngineMatch | null;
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
