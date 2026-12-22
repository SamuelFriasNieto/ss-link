// Reglas de capas de ss-link (ADR 0003). Cambiar este archivo es cambiar un contrato: necesita ADR y revisión.

/** Qué capas puede usar cada capa (dependencias `@ss-link/*` declaradas en package.json). */
export const ALLOWED_DEPS = {
  core: [],
  system: ['core'],
  family: ['core'],
  engine: ['core', 'system', 'family'],
  feature: ['core', 'family'],
  adapter: ['core'],
  app: ['core', 'system', 'family', 'engine', 'feature', 'adapter'],
};

/** Dónde vive cada capa (rutas relativas a la raíz, con `/`). */
export const LAYOUT = [
  { kind: 'core', pattern: /^packages\/core$/ },
  { kind: 'system', pattern: /^packages\/systems\/[^/]+$/ },
  { kind: 'family', pattern: /^packages\/families\/[^/]+$/ },
  { kind: 'engine', pattern: /^packages\/engines\/[^/]+$/ },
  { kind: 'feature', pattern: /^packages\/features\/[^/]+$/ },
  { kind: 'adapter', pattern: /^packages\/adapters\/[^/]+$/ },
  { kind: 'app', pattern: /^apps\/[^/]+$/ },
];

/** Módulos de plataforma (además de `node:*` y los módulos nativos de Node). */
export const PLATFORM_MODULES = ['electron', 'koffi'];

/** Módulos de interfaz (React/DOM). */
export const DOM_MODULES = ['react', 'react-dom'];

/**
 * ¿Puede este archivo usar plataforma o DOM? `rel` es la ruta del archivo relativa al paquete.
 * Adaptadores y apps pueden usar plataforma; apps, también DOM.
 * En una funcionalidad: `src/desktop/` puede usar plataforma y `src/ui/` puede usar DOM.
 * En una familia: `src/ui/` puede usar DOM (la interfaz común a sus juegos, ADR 0052), nunca plataforma.
 */
export function allows(kind, rel) {
  if (kind === 'app') return { platform: true, dom: true };
  if (kind === 'adapter') return { platform: true, dom: false };
  if (kind === 'feature') return { platform: rel.startsWith('src/desktop/'), dom: rel.startsWith('src/ui/') };
  if (kind === 'family') return { platform: false, dom: rel.startsWith('src/ui/') };
  return { platform: false, dom: false };
}

/** El código de prueba no forma parte del motor o la familia que usa la app. */
export function testingOnly(kind, spec) {
  return (kind === 'engine' || kind === 'family') && spec.split('/')[2] === 'testing';
}

export function testingSource(kind, path) {
  return (kind === 'engine' || kind === 'family') && /^src\/(?:games\/[^/]+\/)?testing(?:[./]|$)/.test(path);
}
