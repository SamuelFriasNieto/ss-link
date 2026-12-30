import type { Texts } from './es';

export const ptBR: Texts = {
  you: 'Você',
  waiting: 'Esperando o jogo…',
  foundByScan: 'equipe encontrada automaticamente',
  heal: {
    button: 'Curar',
    healing: 'Curando…',
    label: 'Curar sua equipe',
    ready: 'Cura sua equipe como em um Centro Pokémon: HP e PP completos e sem problemas de status',
    blocked: {
      battle: 'Você não pode curar durante uma batalha',
      'not-on-field': 'Volte ao mapa para curar',
      healthy: 'Sua equipe já está em plena forma',
    },
  },
  healResult: {
    healed: 'Sua equipe está novinha em folha!',
    healthy: 'Sua equipe já está em plena forma',
    battle: 'Você não pode curar durante uma batalha',
    'not-on-field': 'Volte ao mapa para curar',
    timeout: 'O jogo não respondeu: tente novamente',
    unsupported: 'Este jogo não permite curar sua equipe',
  },
};
