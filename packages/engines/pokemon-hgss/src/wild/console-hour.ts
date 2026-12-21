import type { Emulator } from '@ss-link/core';

/**
 * La hora del reloj de la consola, que dice qué salvajes salen: la del emulador, que puede ser la elegida en la app
 * (ADR 0026), o la del PC si no la sabe.
 */
export const consoleHour =
  (emulator: Pick<Emulator, 'clockHour'> | undefined) =>
  (): number =>
    emulator?.clockHour?.() ?? new Date().getHours();
