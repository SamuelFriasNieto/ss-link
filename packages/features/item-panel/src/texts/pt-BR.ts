import type { Texts } from './es';

export const ptBR: Texts = {
  kinds: { ball: 'No chão', hidden: 'Ocultos', gift: 'Presentes', berry: 'Berries' },
  otherKind: 'Outros',
  groupLeft: (group, left, total) => `${group} · ${left === 1 ? 'falta' : 'faltam'} ${left} de ${total}`,
  allItems: (left, total) => `Todos os itens: ${left === 1 ? 'falta' : 'faltam'} ${left} de ${total}`,
  hiddenItem: 'Item oculto',
  nameHidden: 'Dizer o nome dos ocultos',
  taken: 'já pego',
  noBerries: 'sem berries',
  gift: 'presente',
};
