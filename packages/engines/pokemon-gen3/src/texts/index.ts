import type { Locale } from '@ss-link/core';
import { en } from './en';
import { es, type Texts } from './es';
import { fr } from './fr';
import { ptBR } from './pt-BR';

export type { StoryTexts, Texts } from './es';
export const texts: Record<Locale, Texts> = { es, en, 'pt-BR': ptBR, fr };
