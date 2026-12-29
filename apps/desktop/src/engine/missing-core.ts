import type { Locale } from '@ss-link/core';
import { texts } from '../texts';

/** Qué decir si falta el núcleo del emulador: quien juega con la app instalada no tiene el repositorio ni pnpm. */
export function missingCoreMessage(dll: string, { release, locale }: { release: boolean; locale: Locale }): string {
  const t = texts[locale].engine;
  return release ? t.missingCore(dll) : t.missingCoreDev(dll);
}
