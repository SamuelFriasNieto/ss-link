import type { Texts } from './es';

export const fr: Texts = {
  noPlugin: 'Impossible dans ce jeu',
  needsPort: (port) => `Nécessite ${port}, qui n'existe pas sur cette plateforme`,
  failedToStart: (why) => `Échec de l'activation : ${why}`,
  noMessage: 'erreur sans message',
};
