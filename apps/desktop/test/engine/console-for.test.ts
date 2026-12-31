import { expect, test } from 'vitest';
import { coreFile } from '@ss-link/adapter-libretro-desktop';
import { ndsSystem } from '@ss-link/system-nds';
import { consoleFor } from '../../src/engine/console-for';

const other = { ...ndsSystem, id: '3ds', extensions: ['.3ds'] };
const plugins = { systems: [ndsSystem, other] };
const norm = (p: string) => p.replace(/\\/g, '/');

test('cada ROM, con el núcleo de su consola', () => {
  const ds = consoleFor('F:/juego.nds', plugins, 'C:/cores', { release: false, locale: 'es', exists: () => true });
  const n3ds = consoleFor('F:/Juego.3DS', plugins, 'C:/cores', { release: false, locale: 'es', exists: () => true });
  expect([ds, n3ds]).toEqual([ndsSystem, other]);
});

test('si falta el núcleo de esa consola, se dice cuál', () => {
  const exists = (path: string) => norm(path) === `C:/cores/${coreFile('nds')}`; // en macOS, un .dylib (ADR 0081)
  expect(() => consoleFor('juego.nds', plugins, 'C:/cores', { release: false, locale: 'es', exists })).not.toThrow();
  expect(() => consoleFor('juego.3ds', plugins, 'C:/cores', { release: false, locale: 'es', exists })).toThrow(/azahar_libretro\.(?:dll|dylib).*fetch-core/);
});

test('un archivo que no es de ninguna consola', () => {
  expect(() => consoleFor('juego.zip', plugins, 'C:/cores', { release: true, locale: 'es', exists: () => true })).toThrow('Ningún sistema reconoce esta ROM');
});
