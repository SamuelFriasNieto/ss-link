import type { Texts } from './es';

export const fr: Texts = {
  wildMon: (species) => `${species} sauvage`,
  level: (n) => `N. ${n}`,
  trainer: 'Dresseur',
  settings: {
    title: 'Adversaire en combat',
    help: "Les infos de l'adversaire que montre le panneau pendant un combat.",
    wild: { title: 'Pokémon sauvages', fields: 'Infos des Pokémon sauvages' },
    trainers: { title: 'Dresseurs', fields: 'Infos des Dresseurs' },
    show: 'Les afficher',
    all: 'Tout cocher',
    none: 'Tout décocher',
    hideUnseen: 'Masquer ceux qui ne sont pas encore apparus',
    evYields: 'Afficher les EV donnés en cas de victoire (aussi dans « Pokémon sauvages »)',
  },
};
