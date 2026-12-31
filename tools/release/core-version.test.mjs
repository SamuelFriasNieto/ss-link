import { expect, test } from 'vitest';
import { checkCoreVersion, UNCHANGED_LABEL } from './core-version.mjs';

const BUILD = 'tools/core/mgba/build.sh';
const ENV = 'tools/core/mgba/source.env';
const PATCH = 'tools/core/mgba/patches/01-psg-slowdown.patch';
const check = (over) => checkCoreVersion({ core: 'mgba', tag: 'core-mgba-1-sslink.1', changed: [BUILD], isPublished: () => true, labels: () => [], ...over });
const never = () => {
  throw new Error('no debería preguntarlo');
};

test('si el PR no cambia el núcleo, pasa sin preguntar nada a GitHub', () => {
  expect(check({ changed: [], isPublished: never, labels: never }).ok).toBe(true);
});

test('si la versión aún no está publicada, pasa sin mirar las etiquetas', () => {
  expect(check({ changed: [PATCH, ENV], isPublished: () => false, labels: never }).ok).toBe(true);
});

test('con la versión ya publicada, cambiar build.sh falla y dice las dos salidas', () => {
  const { ok, message } = check({ labels: () => ['bug'] });
  expect(ok).toBe(false);
  expect(message).toContain('core-mgba-1-sslink.1');
  expect(message).toContain(ENV);
  expect(message).toContain(UNCHANGED_LABEL);
});

test('con la etiqueta, un cambio solo de build.sh pasa', () => {
  expect(check({ labels: () => ['bug', UNCHANGED_LABEL] }).ok).toBe(true);
});

test.each([[PATCH], [ENV]])('la etiqueta no vale si también cambia %s', (path) => {
  const { ok, message } = check({ changed: [BUILD, path], labels: () => [UNCHANGED_LABEL] });
  expect(ok).toBe(false);
  expect(message).toContain(ENV);
  expect(message).not.toContain(UNCHANGED_LABEL); // no se ofrece una salida que aquí no sirve
});
