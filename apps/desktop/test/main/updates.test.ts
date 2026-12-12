import { EventEmitter } from 'node:events';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { Updates } from '../../src/main/updates';

/** El autoUpdater de Electron en Windows: mismos métodos y eventos. */
class FakeUpdater extends EventEmitter {
  feed = '';
  checks = 0;
  installed = false;
  setFeedURL(o: { url: string }) {
    this.feed = o.url;
  }
  checkForUpdates() {
    this.checks++;
  }
  quitAndInstall() {
    this.installed = true;
  }
  downloaded(version: string) {
    this.emit('update-downloaded', {}, '', version);
  }
}

const HOUR = 3_600_000;
const FEED = 'https://ejemplo.invalid/descargas';
const REPO = 'https://ejemplo.invalid/ss-link';

function setup() {
  const updater = new FakeUpdater();
  const ready: string[] = [];
  const updates = new Updates(updater, { feedUrl: FEED, repoUrl: REPO, onReady: (v) => ready.push(v) });
  return { updater, ready, updates };
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('cuándo comprueba', () => {
  test('a los pocos segundos de abrir (Squirrel los necesita tras instalar) y luego cada hora', () => {
    const { updater, updates } = setup();
    updates.start();
    expect(updater.feed).toBe(FEED);
    expect(updater.checks).toBe(0);
    vi.advanceTimersByTime(15_000);
    expect(updater.checks).toBe(1);
    updater.emit('update-not-available');
    vi.advanceTimersByTime(HOUR);
    expect(updater.checks).toBe(2);
  });

  test('no empieza otra comprobación mientras descarga: bajaría la versión dos veces', () => {
    const { updater, updates } = setup();
    updates.start();
    vi.advanceTimersByTime(15_000);
    updater.emit('update-available');
    vi.advanceTimersByTime(3 * HOUR);
    expect(updater.checks).toBe(1);
  });

  test('con una versión lista, deja de comprobar', () => {
    const { updater, updates } = setup();
    updates.start();
    vi.advanceTimersByTime(15_000);
    updater.downloaded('0.4.0');
    vi.advanceTimersByTime(3 * HOUR);
    expect(updater.checks).toBe(1);
  });

  test('un fallo (sin internet, GitHub caído) va al registro y se reintenta a la hora siguiente', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { updater, updates, ready } = setup();
    updates.start();
    vi.advanceTimersByTime(15_000);
    updater.emit('error', new Error('sin red'));
    expect(warn).toHaveBeenCalledOnce();
    expect(ready).toEqual([]);
    vi.advanceTimersByTime(HOUR);
    expect(updater.checks).toBe(2);
  });

  test('si el sistema de actualizaciones no arranca, la app sigue', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { updater, updates } = setup();
    updater.setFeedURL = () => {
      throw new Error('no instalada');
    };
    expect(() => updates.start()).not.toThrow();
    vi.advanceTimersByTime(HOUR);
    expect(updater.checks).toBe(0);
  });
});

describe('con una versión lista', () => {
  const deps = () => {
    const log: string[] = [];
    return { log, playing: () => false, confirm: async () => (log.push('pregunta'), true), shutdown: async () => void log.push('guarda y para') };
  };

  test('avisa con su número y sabe cuál es la página de novedades', () => {
    const { updater, updates, ready } = setup();
    expect(updates.newsUrl()).toBeNull();
    updater.downloaded('0.4.0');
    expect(ready).toEqual(['0.4.0']);
    expect(updates.newsUrl()).toBe(`${REPO}/releases/tag/v0.4.0`);
  });

  test('si el número no tiene forma de versión, las novedades son la lista de versiones', () => {
    const { updater, updates } = setup();
    updater.downloaded('../../otro/repo');
    expect(updates.newsUrl()).toBe(`${REPO}/releases`);
  });

  test('reiniciar: primero guarda la partida y para el motor, después instala', async () => {
    const { updater, updates } = setup();
    updater.downloaded('0.4.0');
    const d = deps();
    let installedBefore = true;
    d.shutdown = async () => {
      installedBefore = updater.installed;
    };
    await updates.restart(d);
    expect(installedBefore).toBe(false);
    expect(updater.installed).toBe(true);
  });

  test('con un juego abierto pregunta antes; si se cancela, no pasa nada', async () => {
    const { updater, updates } = setup();
    updater.downloaded('0.4.0');
    const d = deps();
    await updates.restart({ ...d, playing: () => true, confirm: async () => false });
    expect(d.log).toEqual([]);
    expect(updater.installed).toBe(false);
    await updates.restart({ ...d, playing: () => true });
    expect(d.log).toEqual(['pregunta', 'guarda y para']);
    expect(updater.installed).toBe(true);
  });

  test('sin ninguna versión lista, reiniciar no cierra nada', async () => {
    const { updater, updates } = setup();
    const d = deps();
    await updates.restart(d);
    expect(d.log).toEqual([]);
    expect(updater.installed).toBe(false);
  });

  test('pulsar reiniciar dos veces seguidas pregunta y cierra una sola vez', async () => {
    const { updater, updates } = setup();
    updater.downloaded('0.4.0');
    const d = { ...deps(), playing: () => true };
    await Promise.all([updates.restart(d), updates.restart(d)]);
    expect(d.log).toEqual(['pregunta', 'guarda y para']);
  });
});
