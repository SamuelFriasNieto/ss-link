import type { Texts } from './es';

export const fr: Texts = {
  follow: {
    button: 'Suivre',
    following: 'Suivi actif',
    label: (name) => `Suivre ${name}`,
    title: 'Une étiquette et une flèche par-dessus le jeu vous indiquent sa position',
  },
  where: {
    here: 'ici',
    tiles: (n) => `${n} ${n < 2 ? 'case' : 'cases'}`,
    otherMap: 'sur une autre carte',
    playing: (game) => `joue à ${game}`,
  },
};
