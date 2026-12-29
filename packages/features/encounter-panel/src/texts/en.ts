import type { Texts } from './es';

export const en: Texts = {
  wildMon: (species) => `Wild ${species}`,
  level: (n) => `Lv. ${n}`,
  trainer: 'Trainer',
  settings: {
    title: 'Opponent in battle',
    help: "Which of the opponent's details the panel shows during a battle.",
    wild: { title: 'Wild Pokémon', fields: 'Wild Pokémon details' },
    trainers: { title: 'Trainers', fields: 'Trainer details' },
    show: 'Show them',
    all: 'Select all',
    none: 'Clear all',
    hideUnseen: "Hide the ones that haven't appeared yet",
    evYields: 'Show the EVs you get for defeating it (for wild Pokémon too)',
  },
};
