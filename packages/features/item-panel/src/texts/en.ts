import type { Texts } from './es';

export const en: Texts = {
  kinds: { ball: 'On the ground', hidden: 'Hidden', gift: 'Gifts' },
  otherKind: 'Other',
  groupLeft: (group, left, total) => `${group} · ${left} of ${total} left`,
  allItems: (left, total) => `All items: ${left} of ${total} left`,
  hiddenItem: 'Hidden item',
  nameHidden: 'Name hidden items',
  taken: 'taken',
  gift: 'gift',
  here: 'here',
  steps: (n, way) => `${n} ${n === 1 ? 'step' : 'steps'} ${way}`,
  ways: {
    right: 'to the right',
    downRight: 'down and to the right',
    down: 'down',
    downLeft: 'down and to the left',
    left: 'to the left',
    upLeft: 'up and to the left',
    up: 'up',
    upRight: 'up and to the right',
  },
};
