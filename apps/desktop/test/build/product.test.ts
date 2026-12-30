import { expect, test } from 'vitest';
import { PRODUCT, TEST_PRODUCT } from '../../src/build/product';

test('la identidad de la app publicada no cambia nunca: sin ella, las instaladas dejan de actualizarse', () => {
  expect(PRODUCT).toEqual({
    id: 'sslink',
    name: 'ss-link',
    bundleId: 'io.github.samuelfriasnieto.sslink',
    repoUrl: 'https://github.com/SamuelFriasNieto/ss-link',
    feedUrl: 'https://github.com/SamuelFriasNieto/ss-link/releases/latest/download',
  });
});

test('la compilación de prueba no comparte nada con la de verdad: ni instalación, ni partidas, ni actualizaciones', () => {
  expect(TEST_PRODUCT.id).not.toBe(PRODUCT.id);
  expect(TEST_PRODUCT.name).not.toBe(PRODUCT.name); // la carpeta de datos lleva este nombre
  expect(TEST_PRODUCT.bundleId).not.toBe(PRODUCT.bundleId); // en macOS, quién es la app
  expect(new URL(TEST_PRODUCT.feedUrl).hostname).toBe('127.0.0.1');
});
