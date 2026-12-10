import type { FeatureStatus, Plugins, SessionIdentity } from './plugin';
import type { PeerHello } from './ports';
import { ROOM_LIMITS, withoutHidden } from './room';

const clip = (s: string, max: number) => Array.from(s).slice(0, max).join('');

/** El nombre de la versión reconocida, o el título de la cabecera, o su código; sin caracteres ocultos. */
const label = (id: SessionIdentity) =>
  [id.match?.label, id.rom.header.title, id.rom.header.gameCode].map((s) => withoutHidden(s ?? '').trim()).find(Boolean) ?? '';

/**
 * El anuncio de juego de una sesión (ADR 0013): lo que ven los demás jugadores de la sala. No lo construye
 * `startSession`: lo llama quien aloja la sesión (el anfitrión del motor) al arrancarla, y lo manda a la sala.
 * La familia es la del motor que reconoció la ROM o, sin motor, la primera que se aplica a ella.
 */
export function peerHello(id: SessionIdentity, plugins: Plugins, features: FeatureStatus[]): PeerHello {
  const engine = id.match && plugins.engines.find((e) => e.id === id.match?.engineId);
  const family = engine
    ? plugins.families.find((f) => f.id === engine.familyId)
    : plugins.families.find((f) => f.appliesTo(id.rom));
  return {
    systemId: id.rom.systemId,
    familyId: family?.id ?? null,
    engineId: id.match?.engineId ?? null,
    versionId: id.match?.versionId ?? null,
    label: clip(label(id), ROOM_LIMITS.labelChars),
    familyWire: family?.wireVersion ?? null,
    features: features.filter((f) => f.available).map((f) => f.id),
  };
}
