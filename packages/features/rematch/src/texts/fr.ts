import type { Texts } from './es';

export const fr: Texts = {
  unsupported: 'Ce jeu ne permet pas les revanches',
  setting: {
    title: 'Revanche',
    label: 'Revanche contre les Dresseurs vaincus',
    help: "Quand vous parlez à un Dresseur ou à un Champion d'Arène que vous avez déjà vaincu, l'app vous demande si vous voulez l'affronter à nouveau. Il a la même équipe qu'avant et donne des Points d'Exp. et de l'argent.",
  },
  question: {
    title: 'Combattre à nouveau ?',
    trainer: "Vous avez déjà vaincu ce Dresseur. Il a la même équipe qu'avant.",
    leader:
      "Vous avez déjà vaincu ce Champion. Il a la même équipe qu'avant : vous gagnez des Points d'Exp. et de l'argent, mais ni le Badge ni la CT une deuxième fois.",
    no: 'Pas maintenant',
    yes: 'Combattre',
  },
};
