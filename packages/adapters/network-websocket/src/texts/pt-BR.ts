import type { Texts } from './es';

export const ptBR: Texts = {
  badCode: 'Esse código de sala não é válido: são 6 letras ou números, sem O, 0, I, 1 nem L',
  badName: (max) => `Esse nome não é válido: de 1 a ${max} caracteres, sem caracteres invisíveis (nem emojis combinados)`,
};
