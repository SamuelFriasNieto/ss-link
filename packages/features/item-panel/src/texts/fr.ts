import type { Texts } from './es';

export const fr: Texts = {
  kinds: { ball: 'Au sol', hidden: 'Cachés', gift: 'Cadeaux', berry: 'Baies' },
  otherKind: 'Autres',
  groupLeft: (group, left, total) => `${group} · il en reste ${left} sur ${total}`,
  allItems: (left, total) => `Tous les objets : il en reste ${left} sur ${total}`,
  hiddenItem: 'Objet caché',
  nameHidden: 'Afficher le nom des objets cachés',
  taken: 'obtenu',
  noBerries: 'pas de Baies',
  gift: 'cadeau',
};
