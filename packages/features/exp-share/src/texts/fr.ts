import type { Texts } from './es';

export const fr: Texts = {
  unsupported: "Ce jeu ne permet pas de partager les Points d'Exp.",
  capFailed: (reason) => `Impossible d'appliquer la limite de niveau. ${reason}`,
  capReached: (nickname, level) => `${nickname} a atteint la limite de niveau (N. ${level})`,
  title: 'Votre équipe',
  share: "Points d'Exp. pour le reste de l'équipe",
  off: 'Non',
  percent: (n) => `${n} %`,
  help: "Les Pokémon qui ne combattent pas gagnent cette part des Points d'Exp. de ceux qui combattent, même dans les combats à deux. Ceux qui combattent ne perdent rien. Les EV sont donnés en entier, et tant que cette option est activée, l'objet Multi Exp n'a aucun effet supplémentaire.",
  cap: {
    label: 'Limite de niveau',
    offset: 'Décalage',
    next: (leader, level, limit) => `Prochain boss : ${leader}, N. ${level} · ${limit === null ? 'Aucune limite' : `Votre limite : N. ${limit}`}`,
    help: "Une fois la limite atteinte, vos Pokémon ne gagnent plus de Points d'Exp. en combat. La limite suit vos Badges et ne s'applique qu'à votre jeu.",
  },
};
