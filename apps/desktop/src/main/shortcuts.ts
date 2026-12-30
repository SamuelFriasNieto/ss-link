// Accesos directos de la app instalada: los crea y los quita el Update.exe de Squirrel (ADR 0016).
import { win32 } from 'node:path';

export type ShortcutAction = 'create' | 'refresh' | 'remove';

export interface ShortcutDeps {
  /** El ejecutable de la app: <instalación>\app-<versión>\<app>.exe. */
  exe: string;
  hasDesktopIcon(): boolean;
  run(file: string, args: string[]): Promise<void>;
}

export const squirrelShortcuts =
  (d: ShortcutDeps) =>
  (action: ShortcutAction): Promise<void> => {
    const update = win32.join(win32.dirname(d.exe), '..', 'Update.exe');
    // Al actualizar, un icono que se quitó del escritorio no vuelve.
    const places = action === 'refresh' && !d.hasDesktopIcon() ? 'StartMenu' : 'Desktop,StartMenu';
    return d.run(update, [action === 'remove' ? '--removeShortcut' : '--createShortcut', win32.basename(d.exe), '--shortcut-locations', places]);
  };
