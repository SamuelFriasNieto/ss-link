// El menú de macOS (ADR 0081): de él salen los atajos del sistema, así que sin menú no van Cmd+Q, Cmd+C ni Cmd+V. El que
// pone Electron si no se le da otro trae además recargar, el zoom, las herramientas de desarrollo y Cmd+W, que en mitad de
// la partida la cerraría: en Windows no están, porque la ventana no tiene menú, y aquí tampoco.
import type { MenuItemConstructorOptions } from 'electron';
import type { Texts } from '../texts';

const LINE: MenuItemConstructorOptions = { type: 'separator' };

export const macMenu = (t: Texts['menu']): MenuItemConstructorOptions[] => [
  {
    label: 'ss-link',
    submenu: [
      { role: 'about', label: t.about },
      LINE,
      { role: 'hide', label: t.hide },
      { role: 'hideOthers', label: t.hideOthers },
      { role: 'unhide', label: t.showAll },
      LINE,
      { role: 'quit', label: t.quit },
    ],
  },
  {
    label: t.edit,
    submenu: [
      { role: 'undo', label: t.undo },
      { role: 'redo', label: t.redo },
      LINE,
      { role: 'cut', label: t.cut },
      { role: 'copy', label: t.copy },
      { role: 'paste', label: t.paste },
      { role: 'selectAll', label: t.selectAll },
    ],
  },
  {
    role: 'window',
    label: t.window,
    submenu: [{ role: 'minimize', label: t.minimize }, { role: 'togglefullscreen', label: t.fullScreen }, LINE, { role: 'front', label: t.bringAllToFront }],
  },
];
