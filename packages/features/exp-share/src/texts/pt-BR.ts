import type { Texts } from './es';

export const ptBR: Texts = {
  unsupported: 'Este jogo não permite dividir os Pontos de Exp.',
  capFailed: (reason) => `Não foi possível aplicar o limite de nível. ${reason}`,
  capReached: (nickname, level) => `${nickname} chegou ao limite de nível (Nv. ${level})`,
  title: 'Sua equipe',
  share: 'Pontos de Exp. para o resto da equipe',
  off: 'Desligado',
  percent: (n) => `${n}%`,
  help: 'Os Pokémon que não batalham ganham esta parte dos Pontos de Exp. dos que batalham, também nas batalhas em dupla. Os que batalham não perdem nada. Os EVs são dados por inteiro e, com isto ligado, o item Exp. Share não tem efeito extra.',
  cap: {
    label: 'Limite de nível',
    offset: 'Ajuste',
    next: (leader, level, limit) => `Próximo líder: ${leader}, Nv. ${level} · ${limit === null ? 'Sem limite' : `Seu limite: Nv. ${limit}`}`,
    help: 'Ao chegar ao limite, seus Pokémon param de ganhar Pontos de Exp. em batalha. O limite acompanha suas insígnias e só vale para o seu jogo.',
  },
};
