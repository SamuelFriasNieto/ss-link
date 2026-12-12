import { describe, expect, test, vi } from 'vitest';
import { corePath, squirrelEvent, startApp, type StartupDeps } from '../../src/main/startup';

/** Apunta lo que hace el arranque, en orden. */
function setup(over: Partial<StartupDeps> = {}) {
  const log: string[] = [];
  let second = () => {};
  const deps: StartupDeps = {
    argv: ['ss-link.exe'],
    shortcuts: async (action) => void log.push(`accesos:${action}`),
    setDataDir: (dir) => void log.push(`datos:${dir}`),
    lock: () => (log.push('bloqueo'), true),
    onSecondInstance: (cb) => void (second = cb),
    quit: () => void log.push('salir'),
    open: () => void log.push('abrir'),
    focus: () => void log.push('al frente'),
    ...over,
  };
  return { deps, log, second: () => second() };
}

describe('startApp', () => {
  test('normal: coge el bloqueo y abre la ventana', async () => {
    const { deps, log } = setup();
    await startApp(deps);
    expect(log).toEqual(['bloqueo', 'abrir']);
  });

  test('si ya hay otra abierta, sale sin abrir nada', async () => {
    const { deps, log } = setup({ lock: () => false });
    await startApp(deps);
    expect(log).toEqual(['salir']);
  });

  test('un segundo intento trae al frente la ventana de la primera', async () => {
    const { deps, log, second } = setup();
    await startApp(deps);
    second();
    expect(log).toEqual(['bloqueo', 'abrir', 'al frente']);
  });

  test('--data-dir va antes del bloqueo: el bloqueo es de cada carpeta de datos', async () => {
    const { deps, log } = setup({ argv: ['ss-link.exe', '--data-dir=C:/pruebas/a'] });
    await startApp(deps);
    expect(log).toEqual(['datos:C:/pruebas/a', 'bloqueo', 'abrir']);
  });

  test.each([
    ['--squirrel-install', 'create'],
    ['--squirrel-updated', 'refresh'],
    ['--squirrel-uninstall', 'remove'],
  ])('%s: arregla los accesos directos y sale sin pedir el bloqueo (la versión vieja puede seguir abierta)', async (flag, action) => {
    const { deps, log } = setup({ argv: ['ss-link.exe', flag, '0.3.0'] });
    await startApp(deps);
    expect(log).toEqual([`accesos:${action}`, 'salir']);
  });

  test('--squirrel-obsolete: sale sin más', async () => {
    const { deps, log } = setup({ argv: ['ss-link.exe', '--squirrel-obsolete', '0.3.0'] });
    await startApp(deps);
    expect(log).toEqual(['salir']);
  });

  test('si fallan los accesos directos, sale igual: Squirrel espera a que el proceso termine', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { deps, log } = setup({ argv: ['ss-link.exe', '--squirrel-install', '0.3.0'], shortcuts: async () => Promise.reject(new Error('sin Update.exe')) });
    await startApp(deps);
    expect(log).toEqual(['salir']);
    expect(error).toHaveBeenCalledOnce();
    error.mockRestore();
  });

  test('la primera apertura tras instalar (--squirrel-firstrun) es una apertura normal', async () => {
    const { deps, log } = setup({ argv: ['ss-link.exe', '--squirrel-firstrun'] });
    await startApp(deps);
    expect(log).toEqual(['bloqueo', 'abrir']);
  });
});

test('los avisos de Squirrel solo valen como primer argumento', () => {
  expect(squirrelEvent(['ss-link.exe', '--squirrel-install', '0.3.0'])).toBe('install');
  expect(squirrelEvent(['ss-link.exe', '--rom=a.nds', '--squirrel-install'])).toBeNull();
  expect(squirrelEvent(['ss-link.exe', '--squirrel-otra'])).toBeNull();
  expect(squirrelEvent(['ss-link.exe'])).toBeNull();
});

test('el núcleo: en los recursos de la app instalada, o en cores/ del repositorio', () => {
  const norm = (p: string) => p.replace(/\\/g, '/');
  expect(norm(corePath({ packaged: true, resources: 'C:/app/resources', appPath: 'C:/app/resources/app.asar' }))).toBe('C:/app/resources/cores/melondsds_libretro.dll');
  expect(norm(corePath({ packaged: false, resources: 'C:/electron/resources', appPath: 'C:/repo/apps/desktop' }))).toBe('C:/repo/cores/melondsds_libretro.dll');
});
