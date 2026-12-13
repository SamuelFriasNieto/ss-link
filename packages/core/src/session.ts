import { CapabilityRegistry } from './capabilities';
import { EventBus } from './events';
import { type Disposable, isUnavailable } from './keys';
import type { CoreEvents, FeaturePlugin, FeatureStatus, Plugins, SessionContext, SessionIdentity } from './plugin';
import { MEMORY, type PortRegistry } from './ports';
import { sha1Hex } from './sha1';

const LEVEL_RANK = { exact: 3, code: 2, prefix: 1 } as const;

const extensionOf = (path: string) => /\.[^./\\]+$/.exec(path)?.[0].toLowerCase() ?? '';
const message = (err: unknown) => (err instanceof Error ? err.message : String(err)) || 'error sin mensaje';

/**
 * Identifica una ROM (ADR 0008): el sistema por extensión y cabecera; el motor, por la mejor
 * coincidencia (exacta > código > prefijo). null si ningún sistema la reconoce.
 */
export async function identifyRom(rom: Uint8Array, path: string, plugins: Plugins): Promise<SessionIdentity | null> {
  const ext = extensionOf(path);
  for (const system of plugins.systems.filter((s) => s.extensions.includes(ext))) {
    const header = system.readHeader(rom);
    if (!header) continue;
    const info = { sha1: await sha1Hex(rom), header, systemId: system.id };
    const match =
      plugins.engines
        .filter((e) => e.systemId === system.id)
        .map((e) => e.identify(info))
        .filter((m) => m !== null)
        .sort((a, b) => LEVEL_RANK[b.level] - LEVEL_RANK[a.level])[0] ?? null;
    return { rom: info, match };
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
  if (port) return `Necesita ${port.id}, que no existe en esta plataforma`;
  return f.requires.map((k) => ctx.capabilities.get(k)).find(isUnavailable)?.reason ?? null;
}

/**
 * Arranca una sesión: familias que apliquen → motor → funcionalidades con todo lo que piden.
 * Los fallos de un plugin se aíslan: no impiden cargar la ROM ni desactivar a los demás.
 */
export function startSession(id: SessionIdentity, plugins: Plugins, ports: PortRegistry): Session {
  const events = new EventBus<CoreEvents>();
  const system = plugins.systems.find((s) => s.id === id.rom.systemId);
  const ctx: SessionContext = {
    ...id,
    capabilities: new CapabilityRegistry(),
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
      return message(err);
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
    if (failed !== null) return { id: f.id, name: f.name, available: false, reason: `Error al activarse: ${failed}` };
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
