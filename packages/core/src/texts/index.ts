import type { Locale } from '../locale';
import { en } from './en';
import { es, type Texts } from './es';

export const texts: Record<Locale, Texts> = { es, en };
