import type { Texts } from './es';

export const en: Texts = {
  you: 'You',
  waiting: 'Waiting for the game…',
  foundByScan: 'team found automatically',
  heal: {
    button: 'Heal',
    healing: 'Healing…',
    label: 'Heal your team',
    ready: 'Heal your team like at a Pokémon Center: full HP and PP, and no status conditions',
    blocked: {
      battle: "You can't heal during a battle",
      'not-on-field': 'Go back to the map to heal',
      healthy: 'Your team is already in top shape',
    },
  },
  healResult: {
    healed: 'Your team is as good as new!',
    healthy: 'Your team is already in top shape',
    battle: "You can't heal during a battle",
    'not-on-field': 'Go back to the map to heal',
    timeout: "The game didn't respond: try again",
    unsupported: "This game can't heal your team",
  },
};
