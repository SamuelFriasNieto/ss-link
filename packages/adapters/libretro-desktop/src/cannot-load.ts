import type { Locale } from '@ss-link/core';
import { texts } from './texts';

/** Por qué no carga una ROM, para quien juega. `message`: lo último que ha dicho el núcleo, que habla en inglés y para quien lo conoce. */
export const whyNot = (rom: string, message: string | null, locale: Locale): string =>
  message?.includes('Vulkan') ? texts[locale].noVulkan : texts[locale].cannotLoad(rom);
