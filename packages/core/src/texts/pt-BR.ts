import type { Texts } from './es';

export const ptBR: Texts = {
  noPlugin: 'Não é possível neste jogo',
  needsPort: (port) => `Precisa de ${port}, que não está disponível nesta plataforma`,
  failedToStart: (why) => `Não foi possível iniciar: ${why}`,
  noMessage: 'erro sem mensagem',
};
