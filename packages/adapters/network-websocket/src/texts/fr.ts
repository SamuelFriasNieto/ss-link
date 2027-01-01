import type { Texts } from './es';

export const fr: Texts = {
  badCode: "Ce code de salon n'est pas valide : il faut 6 lettres ou chiffres, sans O, 0, I, 1 ni L",
  badName: (max) => `Ce nom n'est pas valide : de 1 à ${max} caractères, sans caractère invisible (ni émoji composé)`,
};
