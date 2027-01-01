// Lo que QuickJS no trae (quickjs/globals.ts y quickjs/node.ts), con el código de verdad que lo usa y un disco de verdad
// detrás. Corre en un mundo aparte, sin nada de Node: así falla si el motor usa algo que en QuickJS no está.
import { build } from 'esbuild';
import { createHash } from 'node:crypto';
import * as fs from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createContext, runInContext } from 'node:vm';
import { crc32 } from 'node:zlib';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import type { FsStorage } from '../../../../packages/adapters/storage-fs/src/index';
import type { seal, unseal } from '../../../../packages/adapters/libretro-desktop/src/state-seal';
import type { romFile } from '../../src/engine/rom-file';
import { texts } from '../../src/texts';
import { forQuickjs, quickjs } from '../../prototype-tauri/quickjs/plugin';

const slashes = (p: string) => p.replaceAll('\\', '/');
const ENTRY = `
import './globals';
import { FsStorage } from '../../../../packages/adapters/storage-fs/src/index';
import { romFile } from '../../src/engine/rom-file';
import { seal, unseal } from '../../../../packages/adapters/libretro-desktop/src/state-seal';
import { texts } from '../../src/texts';
import { resolve } from './node';
const date = (ms, locale) => new Date(ms).toLocaleString(locale);
Object.assign(globalThis, { FsStorage, romFile, seal, unseal, resolve, texts, date });`;

let dir = '';
let now = 0;
/** Lo que deja `ENTRY` en su mundo, y los temporizadores de globals.ts. */
interface World {
  FsStorage: typeof FsStorage;
  romFile: typeof romFile;
  seal: typeof seal;
  unseal: typeof unseal;
  resolve(...parts: string[]): string;
  texts: typeof texts;
  date(ms: number, locale: string): string;
  setTimeout(cb: () => void, ms: number): number;
  setInterval(cb: () => void, ms: number): number;
  clearTimeout(id: number): void;
  clearInterval(id: number): void;
  __timers(): number;
}
let world: World;

beforeAll(async () => {
  dir = slashes(fs.mkdtempSync(join(tmpdir(), 'sslink-quickjs-')));
  const resolveDir = join(__dirname, '../../prototype-tauri/quickjs');
  const { outputFiles } = await build({ ...forQuickjs, stdin: { contents: ENTRY, resolveDir, loader: 'ts' }, plugins: [quickjs], write: false });
  let sha1 = createHash('sha1');
  const native = {
    log() {},
    now: () => now,
    cwd: () => 'C:\\juegos',
    origin: () => 0,
    utf8: (s: string) => new Uint8Array(Buffer.from(s)),
    text: (b: Uint8Array) => Buffer.from(b).toString(),
    crc32: (b: Uint8Array) => crc32(b),
    sha1Start: () => void (sha1 = createHash('sha1')),
    sha1Update: (b: Uint8Array) => void sha1.update(b),
    sha1End: () => sha1.digest('hex'),
    size: (p: string) => fs.statSync(p, { throwIfNoEntry: false })?.size,
    modified: (p: string) => fs.statSync(p).mtimeMs,
    isDir: (p: string) => fs.statSync(p, { throwIfNoEntry: false })?.isDirectory() ?? false,
    readAt: (p: string, offset: number, length: number) => new Uint8Array(fs.readFileSync(p).subarray(offset, offset + length)),
    write: (p: string, b: Uint8Array) => fs.writeFileSync(p, b),
    rename: (a: string, b: string) => fs.renameSync(a, b),
    mkdir: (p: string) => void fs.mkdirSync(p, { recursive: true }),
  };
  const context = createContext({ native });
  // De JavaScript, lo que QuickJS no trae: los idiomas.
  runInContext('delete globalThis.Intl; delete Date.prototype.toLocaleString', context);
  runInContext(outputFiles[0].text, context);
  world = context as unknown as World;
});
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

describe('las partidas, con el disco de Rust', () => {
  test('se guardan en subcarpetas que no existían, se leen, y no queda el temporal', async () => {
    const s = new world.FsStorage(dir);
    await s.put('saves/juego.sav', Uint8Array.of(1, 2, 3));
    await s.put('saves/juego.sav', Uint8Array.of(4, 5));
    expect([...(await s.get('saves/juego.sav'))!]).toEqual([4, 5]);
    expect(fs.readdirSync(join(dir, 'saves'))).toEqual(['juego.sav']);
    expect(await s.savedAt('saves/juego.sav')).toBe(Math.round(fs.statSync(join(dir, 'saves/juego.sav')).mtimeMs));
  });

  test('una que no existe es null', async () => {
    const s = new world.FsStorage(dir);
    expect(await s.get('saves/nada.sav')).toBeNull();
    expect(await s.savedAt('saves/nada.sav')).toBeNull();
  });

  test.each(['../fuera.sav', 'saves/../../fuera.sav', '..\\fuera.sav', 'C:/fuera.sav', '/fuera.sav'])(
    'una clave no puede salir de la carpeta: %s',
    async (key) => {
      await expect(new world.FsStorage(dir).put(key, Uint8Array.of(1))).rejects.toThrow(/fuera de la carpeta/);
    },
  );

  test('una carpeta que empieza igual también es fuera', async () => {
    const key = ['..', `${dir.split('/').at(-1)}2`, 'x.sav'].join('/');
    await expect(new world.FsStorage(dir).put(key, Uint8Array.of(1))).rejects.toThrow(/fuera de la carpeta/);
  });
});

test('la ROM se lee a trozos, también al final, y su huella es la de siempre', async () => {
  const bytes = Uint8Array.from({ length: (8 << 20) + 100 }, (_, i) => i * 31);
  fs.writeFileSync(join(dir, 'juego.nds'), bytes);
  const rom = world.romFile(`${dir}/juego.nds`);
  expect([...(await rom.read(10, 4))]).toEqual([...bytes.subarray(10, 14)]);
  expect((await rom.read(bytes.length - 3, 100)).length).toBe(3);
  expect(await rom.sha1()).toBe(createHash('sha1').update(bytes).digest('hex'));
});

test('un estado de guardado con un byte cambiado no pasa', () => {
  const sealed = world.seal(Uint8Array.of(1, 2, 3));
  expect([...world.unseal(sealed)!]).toEqual([1, 2, 3]);
  sealed[1] ^= 1;
  expect(world.unseal(sealed)).toBeNull();
});

// Compila el motor entero: suelto es un momento, pero con todos los tests a la vez pasa de los 5 s de serie.
test('el motor entero, con todos los plugins, arranca sin nada de Node', { timeout: 60_000 }, async () => {
  const engine = join(__dirname, '../../prototype-tauri/quickjs/engine.ts');
  const { outputFiles } = await build({ ...forQuickjs, entryPoints: [engine], define: { __PRODUCT__: 'null' }, plugins: [quickjs], write: false });
  const said: string[] = [];
  const context = createContext({
    native: { config: '{}', log: (s: string) => said.push(s), now: () => 0, origin: () => 0, separateThreads: () => 0, env: () => [] },
  });
  runInContext(outputFiles[0].text, context);
  expect(['__open', '__message', '__timers', '__done'].filter((name) => typeof context[name] !== 'function')).toEqual([]);
  expect(said).toEqual([]);
});

test('una ruta suelta es de la carpeta desde la que se ha abierto la app, como en Node', () => {
  expect(world.resolve('datos/..', 'b.nds')).toBe('C:/juegos/b.nds');
  expect(world.resolve('D:\\otra', './b.nds')).toBe('D:/otra/b.nds');
  expect(world.resolve('/data/user', 'roms')).toBe('/data/user/roms');
});

describe.each(['es', 'en', 'pt-BR'] as const)('los idiomas, sin Intl: %s', (locale) => {
  test('una lista de consolas se lee como en Node', () => {
    const consoles = ['Nintendo DS', 'Nintendo 3DS', 'Game Boy Advance'];
    for (const some of [consoles, consoles.slice(1), consoles.slice(2)]) expect(world.texts[locale].library.rom(some)).toBe(texts[locale].library.rom(some));
  });

  test.each(['2026-12-30T20:46:05', '2026-01-02T00:03:00', '2026-07-09T12:30:59'])('una fecha se lee como en Node: %s', (when) => {
    const ms = new Date(when).getTime();
    expect(world.date(ms, locale)).toBe(new Date(ms).toLocaleString(locale).replace('\u202f', ' '));
  });
});

describe('los temporizadores', () => {
  const at = (ms: number) => ((now = ms), world.__timers());

  test('suenan cuando toca, y dicen cuánto falta para el siguiente', () => {
    const rang: string[] = [];
    now = 0;
    world.setTimeout(() => rang.push('una vez'), 20);
    const every = world.setInterval(() => rang.push('siempre'), 50);
    expect(at(0)).toBe(20);
    expect(at(20)).toBe(30);
    at(50);
    at(100);
    expect(rang).toEqual(['una vez', 'siempre', 'siempre']);
    world.clearInterval(every);
    expect(at(1000)).toBe(1000);
    expect(rang).toHaveLength(3);
  });

  test('uno puede quitar a otro que tocaba a la vez', () => {
    let rang = false;
    now = 0;
    let other = 0;
    world.setTimeout(() => world.clearTimeout(other), 5);
    other = world.setTimeout(() => (rang = true), 5);
    at(10);
    expect(rang).toBe(false);
  });
});
