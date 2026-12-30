import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { drawIcon } from '../../src/build/macos-icon';

// Lo dibuja el sistema: en Windows no se usa.
// Dibujar un icono arranca una docena de programas: con el equipo ocupado, un test puede pasar de los 5 s que da Vitest.
const mac = (name: string, fn: () => void) => test.runIf(process.platform === 'darwin')(name, { timeout: 40000 }, fn);
const windowsIcon = join(__dirname, '..', '..', 'assets', 'icon.ico');

let tmp: string;
beforeEach(() => void (tmp = mkdtempSync(join(tmpdir(), 'sslink icono-'))));
afterEach(() => rmSync(tmp, { recursive: true, force: true }));

mac('el icono de macOS sale del de Windows, en todos los tamaños que pide el sistema', () => {
  const icon = drawIcon(windowsIcon, tmp);
  expect(readdirSync(tmp)).toEqual(['icon.icns']); // sin restos: la carpeta es la del paquete
  const set = join(tmp, 'visto.iconset');
  execFileSync('iconutil', ['-c', 'iconset', '-o', set, icon]);
  const sizes = [16, 32, 128, 256, 512].flatMap((side) => [`icon_${side}x${side}.png`, `icon_${side}x${side}@2x.png`]);
  expect(readdirSync(set).toSorted()).toEqual(sizes.toSorted());
});

mac('y lleva dentro el dibujo que se le da: con otro, sale otro icono', () => {
  const icon = drawIcon(windowsIcon, tmp);
  const folder = join(tmp, 'otro');
  mkdirSync(folder);
  expect(readFileSync(drawIcon(icon, folder)).equals(readFileSync(icon))).toBe(false);
});

mac('sin el icono de Windows, falla: no deja uno vacío', () => {
  expect(() => drawIcon(join(tmp, 'no-está.ico'), tmp)).toThrow('no-está.ico');
  expect(existsSync(join(tmp, 'icon.icns'))).toBe(false);
});
