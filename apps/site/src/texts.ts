// Lo que dicen los programas, en el idioma de la página. Lo demás está escrito en las páginas: index.html y es/index.html.
import type { Game } from './live/scenes';

const es = {
  share: 'Pokémon de DS y 3DS con amigos, por internet. Para el PC.',
  copied: 'Enlace copiado. Ábrelo en el PC.',
  openOnPc: (address: string) => `Abre ${address} en el PC.`,
  /** La etiqueta de «Seguir», con las mismas palabras que la quieta (`.follow`). */
  follow: 'Ana · 2 casillas',
  replies: (emote: string) => `Ana contesta: ${emote}`,
  /** El rótulo de cada ventana. */
  games: { SoulSilver: 'SoulSilver', Platinum: 'Platino' } as Record<Game, string>,
};
export type Texts = typeof es;

const en: Texts = {
  share: 'DS and 3DS Pokémon games with friends, over the internet. For PC.',
  copied: 'Link copied. Open it on your PC.',
  openOnPc: (address) => `Open ${address} on your PC.`,
  follow: 'Ana · 2 tiles',
  replies: (emote) => `Ana replies: ${emote}`,
  games: { SoulSilver: 'SoulSilver', Platinum: 'Platinum' },
};

export const TEXTS = { en, es };

export const texts = (): Texts => (document.documentElement.lang === 'es' ? es : en);
