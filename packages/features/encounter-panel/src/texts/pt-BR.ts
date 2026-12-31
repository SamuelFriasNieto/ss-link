import type { Texts } from './es';

export const ptBR: Texts = {
  wildMon: (species) => `${species} selvagem`,
  level: (n) => `Nv. ${n}`,
  trainer: 'Treinador',
  settings: {
    title: 'Adversário em batalha',
    help: 'Quais dados do adversário o painel mostra durante uma batalha.',
    wild: { title: 'Pokémon selvagens', fields: 'Dados dos Pokémon selvagens' },
    trainers: { title: 'Treinadores', fields: 'Dados dos treinadores' },
    show: 'Mostrar',
    all: 'Marcar tudo',
    none: 'Desmarcar tudo',
    hideUnseen: 'Ocultar os que ainda não apareceram',
    evYields: 'Mostrar os EVs que você ganha ao derrotá-lo (também nos selvagens)',
  },
};
