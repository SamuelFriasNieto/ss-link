import type { Texts } from './es';

export const en: Texts = {
  noPlugin: 'Not possible in this game',
  needsPort: (port) => `Needs ${port}, which is not available on this platform`,
  failedToStart: (why) => `Failed to start: ${why}`,
  noMessage: 'error without a message',
};
