// Las tarjetas de la guía, con la página en marcha: suben a distinta velocidad al llegar a ellas y se inclinan un poco con el ratón.
import { clamp } from './live/math';

/** Cuánto más abajo sale cada una, en píxeles. */
const RISE = [110, 30, 190];

/** Devuelve cómo ponerlas según lo que se haya bajado. `viewport`: el alto de la ventana, o null para dejarlas en su sitio. */
export function setUpCards(): { rise(viewport: number | null): void } {
  const deck = document.querySelector<HTMLElement>('.cards')!;
  const cards = Array.from(deck.children) as HTMLElement[];
  for (const card of cards) {
    card.addEventListener('pointermove', (e) => {
      if (e.pointerType !== 'mouse') return;
      const { left, top, width, height } = card.getBoundingClientRect();
      card.style.setProperty('--ry', `${((e.clientX - left) / width - 0.5) * 9}deg`);
      card.style.setProperty('--rx', `${(0.5 - (e.clientY - top) / height) * 7}deg`);
    });
    card.addEventListener('pointerleave', () => {
      card.style.removeProperty('--rx');
      card.style.removeProperty('--ry');
    });
  }
  return {
    rise(viewport) {
      const arrived = viewport === null ? 1 : clamp((viewport - deck.getBoundingClientRect().top) / (viewport * 0.75));
      cards.forEach((card, i) => card.style.setProperty('--rise', `${((1 - arrived) * RISE[i]).toFixed(1)}px`));
    },
  };
}
