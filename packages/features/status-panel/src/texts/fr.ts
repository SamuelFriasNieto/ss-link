import type { Texts } from './es';

export const fr: Texts = {
  you: 'Vous',
  waiting: 'En attente des données du jeu…',
  foundByScan: 'équipe trouvée automatiquement',
  heal: {
    button: 'Soigner',
    healing: 'Soin en cours…',
    label: "Soigner l'équipe",
    ready: "Soigner l'équipe comme au Centre Pokémon : tous les PV et tous les PP, sans aucun problème de statut",
    blocked: {
      battle: 'Impossible pendant un combat',
      'not-on-field': 'Retournez sur la carte pour soigner votre équipe',
      healthy: 'Votre équipe est déjà en pleine forme',
    },
  },
  healResult: {
    healed: 'Votre équipe est en pleine forme !',
    healthy: 'Votre équipe est déjà en pleine forme',
    battle: 'Impossible de soigner votre équipe pendant un combat',
    'not-on-field': 'Retournez sur la carte pour soigner votre équipe',
    timeout: "Le jeu n'a pas répondu : réessayez",
    unsupported: 'Ce jeu ne permet pas de soigner votre équipe',
  },
};
