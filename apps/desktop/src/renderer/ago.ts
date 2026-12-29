import type { Locale } from '@ss-link/core';
import { texts } from '../texts';

/** Cuánto hace de algo, en corto: «hace 5 min». */
export function ago(at: number, now: number, locale: Locale): string {
  const t = texts[locale].ago;
  const minutes = Math.floor((now - at) / 60_000);
  if (minutes < 1) return t.now;
  if (minutes < 60) return t.minutes(minutes);
  const hours = Math.floor(minutes / 60);
  return hours < 24 ? t.hours(hours) : t.days(Math.floor(hours / 24));
}

/** Cuándo fue algo, en corto: la hora si fue hoy, y si no la fecha (con el año si fue otro). */
export function clock(at: number, now: number, locale: Locale): string {
  const [then, today] = [new Date(at), new Date(now)];
  if (then.toDateString() === today.toDateString()) return then.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' });
  const year = then.getFullYear() === today.getFullYear() ? undefined : 'numeric';
  return then.toLocaleDateString(locale, { day: 'numeric', month: 'numeric', year });
}
