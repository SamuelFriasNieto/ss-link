import type { WebContents } from 'electron';

/**
 * La página tiene un preload con acceso al proceso principal (cargar ROMs), así que nunca debe cambiar por otra:
 * ni al soltar un archivo en la ventana (Chromium navegaría a él) ni abriendo ventanas nuevas.
 */
export function lockNavigation(wc: WebContents): void {
  wc.on('will-navigate', (e) => e.preventDefault());
  wc.setWindowOpenHandler(() => ({ action: 'deny' }));
}
