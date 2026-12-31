import type { Locale } from '@ss-link/core';
import type { MenuItemConstructorOptions } from 'electron';
import { describe, expect, test } from 'vitest';
import { macMenu } from '../../src/main/menu';
import { texts } from '../../src/texts';

const submenu = (item: MenuItemConstructorOptions) => item.submenu as MenuItemConstructorOptions[];
const items = (locale: Locale) => macMenu(texts[locale].menu).flatMap((menu) => [menu, ...submenu(menu)]);
const roles = items('es').flatMap((i) => (i.role ? [i.role] : []));

describe('el menú de macOS', () => {
  test('trae los atajos del sistema: salir, ocultar, y copiar y pegar en los cuadros de texto', () => {
    expect(roles).toEqual(
      expect.arrayContaining(['quit', 'hide', 'hideOthers', 'undo', 'redo', 'cut', 'copy', 'paste', 'selectAll', 'minimize', 'togglefullscreen']),
    );
  });

  test('en mitad de la partida no deja cerrar con Cmd+W, recargar, cambiar el zoom ni abrir las herramientas de desarrollo', () => {
    const unwanted: MenuItemConstructorOptions['role'][] = ['close', 'reload', 'forceReload', 'toggleDevTools', 'resetZoom', 'zoomIn', 'zoomOut'];
    // Los menús enteros de Electron las traen dentro.
    const whole: MenuItemConstructorOptions['role'][] = ['appMenu', 'fileMenu', 'editMenu', 'viewMenu', 'windowMenu'];
    expect(roles.filter((r) => [...unwanted, ...whole].includes(r))).toEqual([]);
  });

  test('sale en el idioma de la app, sin dejar ningún texto en manos de Electron', () => {
    for (const locale of Object.keys(texts) as Locale[]) {
      const labels = items(locale)
        .filter((i) => i.type !== 'separator')
        .map((i) => i.label);
      expect(new Set(labels)).toEqual(new Set(['ss-link', ...Object.values(texts[locale].menu)]));
    }
  });
});
