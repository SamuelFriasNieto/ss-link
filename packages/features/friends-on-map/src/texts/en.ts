import type { Texts } from './es';

export const en: Texts = {
  follow: {
    button: 'Follow',
    following: 'Following',
    label: (name) => `Follow ${name}`,
    title: 'A label and an arrow over the game show you where they are',
  },
  where: {
    here: 'here',
    tiles: (n) => `${n} ${n === 1 ? 'tile' : 'tiles'}`,
    otherMap: 'on another map',
    playing: (game) => `playing ${game}`,
  },
};
