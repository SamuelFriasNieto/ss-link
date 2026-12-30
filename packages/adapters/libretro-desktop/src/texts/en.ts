import type { Texts } from './es';

export const en: Texts = {
  cannotLoad: (rom) => `The emulator couldn't load the ROM: ${rom}. The file may be incomplete or damaged.`,
  noVulkan: "This PC can't run 3DS games: they need a graphics card with Vulkan 1.1. If yours has it, update its driver and try again.",
  encrypted: "The emulator sees this ROM as encrypted and can't open it. You need a decrypted copy of your cartridge.",
  oldCpu: "This PC can't run 3DS games: they need a processor with SSE4.2.",
  blocked: (dll) =>
    `Windows didn't let ss-link open the emulator (${dll}). As it isn't signed yet, it's usually Smart App Control or an antivirus. ` +
    'Check Windows Security, under "App & browser control". Before turning anything off, read what Windows says: on some versions you can\'t turn it back on. If that isn\'t it, install ss-link again.',
};
