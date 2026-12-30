import { CapabilityRegistry } from './capabilities';
import { EventBus } from './events';
import { type Disposable, isUnavailable } from './keys';
import type { Locale } from './locale';
import type { CoreEvents, EngineMatch, EnginePlugin, FeaturePlugin, FeatureStatus, Plugins, SessionContext, SessionIdentity, SystemPlugin } from './plugin';
import { MEMORY, type PortRegistry, type RomFile } from './ports';
import { texts } from './texts';

const LEVEL_RANK = { exact: 3, code: 2, prefix: 1 } as const;

const extensionOf = (path: string) => /\.[^./\\]+$/.exec(path)?.[0].toLowerCase() ?? '';

/** La consola de un archivo, por su extensión, o null. Para lo que hay que saber antes de leerlo: qué emulador le toca (ADR 0074). */
export function systemFor(path: string, plugins: Pick<Plugins, 'systems'>): SystemPlugin | null {
  const ext = extensionOf(path);
  return plugins.systems.find((s) => s.extensions.includes(ext)) ?? null;
}

/**
 * Identifica una ROM (ADR 0008): el sistema por extensión y cabecera; el motor, por la mejor
 * coincidencia (exacta > código > prefijo) que ese motor confirme. null si ningún sistema la reconoce; falla, con el motivo, si es de una consola
 * pero no sirve. No carga el archivo entero (ADR 0072). `locale` es el idioma de ese motivo (ADR 0075).
 */
export async function identifyRom(rom: RomFile, path: string, plugins: Plugins, locale: Locale = 'es'): Promise<SessionIdentity | null> {
  const ext = extensionOf(path);
  for (const system of plugins.systems.filter((s) => s.extensions.includes(ext))) {
    const header = await system.readHeader(rom, locale);
    if (!header) continue;
    const info = { sha1: await rom.sha1(), header, systemId: system.id };
    const found = plugins.engines
      .filter((e) => e.systemId === system.id)
      .map((engine) => ({ engine, match: engine.identify(info) }))
      .filter((f): f is { engine: EnginePlugin; match: EngineMatch } => f.match !== null)
      .sort((a, b) => LEVEL_RANK[b.match.level] - LEVEL_RANK[a.match.level]);
    for (const { engine, match } of found) {
      if (match.level === 'exact' || !engine.confirm || (await engine.confirm(match, rom))) return { rom: info, match };
    }
    return { rom: info, match: null };
  }
  return null;
}

export interface Session {
  ctx: SessionContext;
  features: FeatureStatus[];
  dispose(): void;
}

/** Por qué no puede activarse una funcionalidad, o null si tiene todo lo que pide. */
function missingFor(f: FeaturePlugin, ctx: SessionContext): string | null {
  const port = (f.requiresPorts ?? []).find((k) => ctx.ports.get(k) === undefined);
  if (port) return texts[ctx.locale].needsPort(port.id);
  return f.requires.map((k) => ctx.capabilities.get(k)).find(isUnavailable)?.reason ?? null;
}

/**
 * Arranca una sesión: familias que apliquen → motor → funcionalidades con todo lo que piden.
 * Los fallos de un plugin se aíslan: no impiden cargar la ROM ni desactivar a los demás.
 * `locale` es el idioma de lo que lee el jugador (ADR 0075).
 */
export function startSession(id: SessionIdentity, plugins: Plugins, ports: PortRegistry, locale: Locale = 'es'): Session {
  const events = new EventBus<CoreEvents>();
  const system = plugins.systems.find((s) => s.id === id.rom.systemId);
  const ctx: SessionContext = {
    ...id,
    locale,
    capabilities: new CapabilityRegistry(locale),
    ports,
    events,
    memory: (region, part) => ports.get(MEMORY)?.read(region ?? system?.memoryMap[0]?.name ?? 'main', part) ?? null,
  };
  const active: Disposable[] = [];
  const tryActivate = (what: string, fn: () => Disposable): string | null => {
    try {
      active.push(fn());
      return null;
    } catch (err) {
      console.error(`No se pudo activar ${what}:`, err);
      return (err instanceof Error ? err.message : String(err)) || texts[locale].noMessage;
    }
  };

  for (const family of plugins.families.filter((f) => f.appliesTo(id.rom))) tryActivate(`la familia ${family.id}`, () => family.activate(ctx));
  const engine = id.match && plugins.engines.find((e) => e.id === id.match?.engineId);
  if (engine && id.match) {
    const match = id.match;
    tryActivate(`el motor ${engine.id}`, () => engine.activate(ctx, match));
  }

  const features: FeatureStatus[] = plugins.features.map((f) => {
    const missing = missingFor(f, ctx);
    if (missing) return { id: f.id, name: f.name, available: false, reason: missing };
    const failed = tryActivate(`la funcionalidad ${f.id}`, () => f.activate(ctx));
    if (failed !== null) return { id: f.id, name: f.name, available: false, reason: texts[locale].failedToStart(failed) };
    return { id: f.id, name: f.name, available: true };
  });

  events.emit('session:start', id);
  let disposed = false;
  return {
    ctx,
    features,
    dispose: () => {
      if (disposed) return;
      disposed = true;
      for (const d of [...active].reverse()) {
        try {
          d.dispose();
        } catch (err) {
          console.error('Error al desactivar un plugin:', err);
        }
      }
      events.emit('session:end', undefined);
    },
  };
}
