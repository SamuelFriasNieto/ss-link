import type { Texts } from './es';

export const ptBR: Texts = {
  follow: {
    button: 'Seguir',
    following: 'Seguindo',
    label: (name) => `Seguir ${name}`,
    title: 'Uma etiqueta e uma seta sobre o jogo mostram onde está',
  },
  where: {
    here: 'aqui',
    tiles: (n) => `${n} ${n === 1 ? 'quadrado' : 'quadrados'}`,
    otherMap: 'em outro mapa',
    playing: (game) => `jogando ${game}`,
  },
};
