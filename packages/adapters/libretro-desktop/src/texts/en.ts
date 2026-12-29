import type { Texts } from './es';

export const en: Texts = {
  cannotLoad: (rom) => `The emulator couldn't load the ROM: ${rom}`,
  noVulkan: "This PC can't run 3DS games: they need a graphics card with Vulkan 1.1. If yours has it, update its driver and try again.",
};
