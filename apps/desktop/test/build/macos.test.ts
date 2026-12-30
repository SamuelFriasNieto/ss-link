import { expect, test } from 'vitest';
import { insideOut, isMachO, tellsWhoBuiltIt } from '../../src/build/macos';

test('lo que hay que firmar se reconoce por dentro: no todo lleva una extensión que lo diga', () => {
  expect(isMachO(Uint8Array.of(0xcf, 0xfa, 0xed, 0xfe, 0x0c, 0x00))).toBe(true); // para un procesador
  expect(isMachO(Uint8Array.of(0xca, 0xfe, 0xba, 0xbe, 0x00, 0x00))).toBe(true); // para varios
  expect(isMachO(new TextEncoder().encode('#!/bin/sh'))).toBe(false);
  expect(isMachO(new Uint8Array())).toBe(false);
});

test('se firma de dentro hacia fuera, y la app, la última: cada firma sella las que lleva dentro', () => {
  const app = 'Contents/MacOS/ss-link';
  const core = 'Contents/Resources/cores/mgba_libretro.dylib';
  const helper = 'Contents/Frameworks/ss-link Helper.app/Contents/MacOS/ss-link Helper';
  const framework = 'Contents/Frameworks/Electron Framework.framework/Versions/A/Electron Framework';
  const inFramework = 'Contents/Frameworks/Electron Framework.framework/Versions/A/Libraries/libEGL.dylib';
  const all = [app, framework, inFramework, core, helper];
  const order = insideOut(all, (path) => path);
  expect(order.toSorted()).toEqual(all.toSorted());
  expect(order.indexOf(inFramework)).toBeLessThan(order.indexOf(framework));
  expect(order.at(-1)).toBe(app);
});

test('lo de un framework se firma una sola vez, por su ruta de verdad: por un enlace, que es más corto, iría después de sellarlo', () => {
  const framework = 'Contents/Frameworks/Squirrel.framework/Versions/A/Squirrel';
  const inFramework = 'Contents/Frameworks/Squirrel.framework/Versions/A/Resources/ShipIt';
  const links = ['Contents/Frameworks/Squirrel.framework/Versions/Current/Resources/ShipIt', 'Contents/Frameworks/Squirrel.framework/Resources/ShipIt'];
  const real = (path: string) => (links.includes(path) ? inFramework : path);
  expect(insideOut([framework, ...links, inFramework], real)).toEqual([inFramework, framework]);
});

test('un archivo dice quién lo ha compilado si lleva su carpeta o la temporal de su cuenta, que es su identificador (ADR 0081)', () => {
  const built = (path: string) => Buffer.from(`\0assert\0${path}/core/b/src/main.cpp\0`);
  expect(tellsWhoBuiltIt(built('/Users/ana/ss-link'), '/Users/ana')).toBe(true);
  expect(tellsWhoBuiltIt(built('/private/var/folders/x1/8k/T/sslink-core-a1b2c3'), '/Users/ana')).toBe(true);
  expect(tellsWhoBuiltIt(built('/tmp/sslink-core-a1b2c3'), '/Users/ana')).toBe(false); // la misma para todos
});
