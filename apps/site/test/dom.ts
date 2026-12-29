// La página de verdad, montada en el documento de mentira de jsdom.
import { readFileSync } from 'node:fs';

/** La página de cada idioma. */
export const PAGES = { en: 'src/index.html', es: 'src/es/index.html' } as const;
export type Lang = keyof typeof PAGES;
export const LANGS = Object.keys(PAGES) as Lang[];

export const readPage = (lang: Lang): Document => new DOMParser().parseFromString(readFileSync(PAGES[lang], 'utf8'), 'text/html');

/** Pone la página en `document`, sin ejecutar sus programas. */
export function mountPage(lang: Lang = 'en'): void {
  const page = readPage(lang);
  for (const s of page.querySelectorAll('script')) s.remove();
  document.head.replaceChildren(...Array.from(page.head.childNodes));
  document.body.replaceChildren(...Array.from(page.body.childNodes));
  const root = document.documentElement;
  root.lang = page.documentElement.lang;
  root.className = '';
  for (const k of Object.keys(root.dataset)) delete root.dataset[k];
  root.dataset.theme = 'night';
}

/** Pone también sus estilos, para mirar lo que de verdad se ve y se lee: jsdom no coloca nada, pero sabe qué está escondido. */
export function mountStyles(): void {
  const style = document.createElement('style');
  style.textContent = readFileSync('src/style.css', 'utf8');
  document.head.append(style);
}

export const $ = <E extends Element = HTMLElement>(selector: string): E => {
  const found = document.querySelector<E>(selector);
  if (!found) throw new Error(`No está en la página: ${selector}`);
  return found;
};
