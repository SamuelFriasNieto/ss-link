import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { instanceArgs, lastRom, parseArgs, preparePlayer, romOf } from './setup';

let dir: string;
beforeEach(() => void (dir = mkdtempSync(join(tmpdir(), 'ss-link-coop-'))));
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const put = (name: string, text: string) => {
  const file = join(dir, name);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text);
  return file;
};

describe('parseArgs', () => {
  test('sin nada, todo por defecto; el «--» de pnpm no cuenta', () => {
    expect(parseArgs(['--'], dir)).toEqual({ reset: false });
  });

  test('las rutas se entienden desde donde se lanzó el comando', () => {
    expect(parseArgs(['--rom=j.nds', '--sav-a=a.sav', '--sav-b=b.sav', '--reset'], dir)).toEqual({
      rom: join(dir, 'j.nds'),
      savA: join(dir, 'a.sav'),
      savB: join(dir, 'b.sav'),
      reset: true,
    });
  });

  test('la segunda copia puede jugar a otro juego', () => {
    expect(parseArgs(['--rom=a.nds', '--rom-b=b.nds'], dir)).toEqual({ rom: join(dir, 'a.nds'), romB: join(dir, 'b.nds'), reset: false });
    expect(romOf('A', { rom: 'a.nds', romB: 'b.nds', reset: false }, null)).toBe('a.nds');
    expect(romOf('B', { rom: 'a.nds', romB: 'b.nds', reset: false }, null)).toBe('b.nds');
    expect(romOf('B', { rom: 'a.nds', reset: false }, 'ultima.nds')).toBe('a.nds');
    expect(romOf('A', { romB: 'b.nds', reset: false }, 'ultima.nds')).toBe('ultima.nds');
    expect(romOf('A', { reset: false }, null)).toBeNull();
  });

  test('--speed acelera las dos copias, y una velocidad que la app no tiene se rechaza', () => {
    expect(parseArgs(['--speed=5'], dir)).toEqual({ speed: 5, reset: false });
    expect(() => parseArgs(['--speed=8'], dir)).toThrow(/--speed=8/);
  });

  test('una opción desconocida o sin valor se rechaza: callarla haría creer que se aplicó', () => {
    expect(() => parseArgs(['--save-a=x'], dir)).toThrow(/--save-a=x/);
    expect(() => parseArgs(['--rom='], dir)).toThrow(/--rom=/);
    expect(() => parseArgs(['juego.nds'], dir)).toThrow(/juego\.nds/);
  });
});

describe('lastRom', () => {
  test('la última ROM abierta en la app, o null si no hay o no se entiende', () => {
    expect(lastRom(dir)).toBeNull();
    put('config.json', '{"lastRom":"F:/juego.nds"}');
    expect(lastRom(dir)).toBe('F:/juego.nds');
    put('config.json', '{roto');
    expect(lastRom(dir)).toBeNull();
  });
});

describe('preparePlayer', () => {
  const ROM = 'F:/roms/Mi juego.nds';
  const prepare = (over: Partial<Parameters<typeof preparePlayer>[0]> = {}) =>
    preparePlayer({ dataDir: join(dir, 'a'), rom: ROM, source: join(dir, 'real.sav'), reset: false, ...over });
  const save = () => readFileSync(join(dir, 'a/saves/Mi juego.sav'), 'utf8');

  test('la primera vez copia la partida con el nombre de la ROM, y no toca la original', () => {
    const real = put('real.sav', 'real');
    expect(prepare()).toBe('copied');
    expect(save()).toBe('real');
    expect(readFileSync(real, 'utf8')).toBe('real');
  });

  test('después conserva lo que se jugó en las pruebas', () => {
    put('real.sav', 'real');
    put('a/saves/Mi juego.sav', 'avanzada');
    expect(prepare()).toBe('kept');
    expect(save()).toBe('avanzada');
  });

  test('con --reset vuelve a copiarla y olvida la pareja de las pruebas', () => {
    put('real.sav', 'real');
    put('a/saves/Mi juego.sav', 'avanzada');
    const duo = put('a/duo/hgss-1-41.json', '{}');
    expect(prepare({ reset: true })).toBe('copied');
    expect(save()).toBe('real');
    expect(existsSync(duo)).toBe(false);
  });

  test('sin partida que copiar empieza de cero, y --reset no borra la de las pruebas', () => {
    expect(prepare()).toBe('new');
    put('a/saves/Mi juego.sav', 'avanzada');
    expect(prepare({ reset: true })).toBe('kept');
    expect(save()).toBe('avanzada');
  });

  test('si esa copia de la app está abierta no toca nada: la pisaría al guardar', () => {
    put('real.sav', 'real');
    put('a/saves/Mi juego.sav', 'avanzada');
    put('a/lockfile', '');
    expect(() => prepare({ reset: true })).toThrow(/abierta/);
    expect(save()).toBe('avanzada');
  });

  // En macOS Chromium deja un enlace que dice el equipo y el proceso, y que se queda ahí si la app se cae.
  test.skipIf(process.platform === 'win32')('en macOS también lo sabe, y no se fía de la marca de una que se cayó', () => {
    put('real.sav', 'real');
    put('a/saves/Mi juego.sav', 'avanzada');
    const lock = join(dir, 'a', 'SingletonLock');
    symlinkSync(`mi-equipo.local-${process.pid}`, lock);
    expect(() => prepare({ reset: true })).toThrow(/abierta/);
    rmSync(lock);
    symlinkSync('mi-equipo.local-999999999', lock);
    expect(prepare({ reset: true })).toBe('copied');
  });
});

test('instanceArgs: A a la izquierda con sonido y B a la derecha sin él, en la misma sala', () => {
  const at = { rom: 'F:/j.nds', roomsUrl: 'ws://127.0.0.1:5000' };
  const a = instanceArgs('A', { ...at, dataDir: 'C:/p/a' });
  const b = instanceArgs('B', { ...at, dataDir: 'C:/p/b' });
  expect(a).toEqual(['--rom=F:/j.nds', '--rooms-url=ws://127.0.0.1:5000', '--data-dir=C:/p/a', '--room=PRUEBA:Jugador A', '--side=left']);
  expect(b).toEqual(['--rom=F:/j.nds', '--rooms-url=ws://127.0.0.1:5000', '--data-dir=C:/p/b', '--room=PRUEBA:Jugador B', '--side=right', '--muted']);
  expect(instanceArgs('A', { ...at, dataDir: 'C:/p/a', speed: 5 })).toEqual([...a, '--speed=5']);
});
