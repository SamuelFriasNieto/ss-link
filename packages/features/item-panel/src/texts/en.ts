import type { Texts } from './es';

export const en: Texts = {
  kinds: { ball: 'On the ground', hidden: 'Hidden', gift: 'Gifts', berry: 'Berries' },
  otherKind: 'Other',
  groupLeft: (group, left, total) => `${group} · ${left} of ${total} left`,
  allItems: (left, total) => `All items: ${left} of ${total} left`,
  hiddenItem: 'Hidden item',
  nameHidden: 'Name hidden items',
  taken: 'taken',
  noBerries: 'no berries',
  gift: 'gift',
};
