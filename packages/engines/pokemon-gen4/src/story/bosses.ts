// La forma de un jefe es común a los motores: vive en la familia (ADR 0030).
import type { BossData } from '@ss-link/family-pokemon';
import type { StoryTexts } from '../texts';

/** Un jefe en las tablas de `games/`: con las claves de sus textos (`texts/`). */
export type BossTable = BossData<StoryTexts>;
export type { Boss, Changes, Condition } from '@ss-link/family-pokemon';
