import type { Texts } from './es';

export const en: Texts = {
  badCode: "That room code isn't valid: it's 6 letters or numbers, without O, 0, I, 1 or L",
  badName: (max) => `That name isn't valid: 1 to ${max} characters, with no invisible ones (or combined emoji)`,
};
