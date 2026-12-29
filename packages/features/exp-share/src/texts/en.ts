import type { Texts } from './es';

export const en: Texts = {
  unsupported: "This game doesn't support sharing Exp. Points",
  capFailed: (reason) => `Couldn't apply the level cap. ${reason}`,
  capReached: (nickname, level) => `${nickname} has reached the level cap (Lv. ${level})`,
  title: 'Your team',
  share: 'Exp. Points for the rest of the team',
  off: 'Off',
  percent: (n) => `${n}%`,
  help: "Pokémon that don't battle get this share of the Exp. Points earned by those that do, in duo battles too. The ones that battle don't lose anything. EVs are given in full, and while this is on the Exp. Share item has no extra effect.",
  cap: {
    label: 'Level cap',
    offset: 'Offset',
    next: (leader, level, limit) => `Next leader: ${leader}, Lv. ${level} · ${limit === null ? 'No cap' : `Your cap: Lv. ${limit}`}`,
    help: 'Once they reach the cap, your Pokémon stop gaining Exp. Points in battle. The cap follows your Badges and only applies to your game.',
  },
};
