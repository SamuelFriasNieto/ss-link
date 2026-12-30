// La guía y los juegos compatibles: de los Markdown de docs/, que también se leen en GitHub, a páginas de la web. El texto se
// toca allí, en los dos idiomas; aquí solo está lo que lo rodea, y su forma, en src/doc.html.
import { Marked } from 'marked';
import { readFileSync } from 'node:fs';
import { posix } from 'node:path';

const SITE = 'https://ss-link-app.vercel.app/';
const REPO = 'https://github.com/SamuelFriasNieto/ss-link';

/** Cada página: de qué archivo de docs/ sale y dónde queda. `id` es la misma en los dos idiomas. */
export const DOCS = [
  {
    id: 'guide',
    lang: 'en',
    source: 'playing.md',
    out: 'guide/index.html',
    description:
      'How to install ss-link, open your Pokémon game, create a room and play the story with a friend. With the controls, the options and what to do if something goes wrong.',
  },
  {
    id: 'games',
    lang: 'en',
    source: 'games.md',
    out: 'games/index.html',
    description: 'Which Pokémon games work with ss-link, in which languages, and which ROM you need. Check it before you download the app.',
  },
  {
    id: 'guide',
    lang: 'es',
    source: 'playing.es.md',
    out: 'es/guia/index.html',
    description:
      'Cómo instalar ss-link, abrir tu juego de Pokémon, crear una sala y jugar la historia con un amigo. Con los controles, las opciones y qué hacer si algo falla.',
  },
  {
    id: 'games',
    lang: 'es',
    source: 'games.es.md',
    out: 'es/juegos/index.html',
    description: 'Qué juegos de Pokémon funcionan con ss-link, en qué idiomas y qué ROM necesitas. Míralo antes de descargar la app.',
  },
];

/** Lo que rodea al texto. */
const WORDS = {
  en: {
    locale: 'en_US',
    share: 'share.jpg',
    home: 'ss-link, home page',
    pages: 'Pages',
    guide: 'Guide',
    games: 'Supported games',
    language: 'Español',
    download: 'Download',
    contents: 'On this page',
    fans: 'Fan project, not affiliated with Nintendo, Game Freak or The Pokémon Company. No games included.',
  },
  es: {
    locale: 'es_ES',
    share: 'share-es.jpg',
    home: 'ss-link, portada',
    pages: 'Páginas',
    guide: 'Guía',
    games: 'Juegos compatibles',
    language: 'English',
    download: 'Descargar',
    contents: 'En esta página',
    fans: 'Proyecto de fans, sin relación con Nintendo, Game Freak ni The Pokémon Company. No incluye ningún juego.',
  },
};

const template = readFileSync(new URL('src/doc.html', import.meta.url), 'utf8');
const escape = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const find = (id, lang) => DOCS.find((d) => d.id === id && d.lang === lang);
const address = (doc) => SITE + doc.out.replace('index.html', '');

/** El ancla que pone GitHub a un título: así un enlace a un apartado vale allí y aquí. */
const slug = (title) =>
  title
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s_-]/gu, '')
    .trim()
    .replace(/\s/g, '-');

/** La página entera de un documento, lista para guardar en `doc.out`. */
export function renderDoc(markdown, doc) {
  const to = (file) => posix.relative(posix.dirname(doc.out), file);
  const sections = [];
  const used = new Map();
  let title;

  const link = (href) => {
    if (/^(https?:|#)/.test(href)) return href;
    const [path, id] = href.split('#');
    const hash = id ? `#${id}` : '';
    const page = DOCS.find((d) => d.source === path);
    return page ? to(page.out) + hash : `${REPO}/blob/main/${posix.join('docs', path)}${hash}`;
  };

  const marked = new Marked({
    renderer: {
      heading({ tokens, depth }) {
        const html = this.parser.parseInline(tokens);
        const plain = this.parser.parseInline(tokens, this.parser.textRenderer);
        if (depth === 1) {
          title = plain;
          return ''; // va aparte, encima del índice
        }
        const base = slug(plain.replace(/&[^;]+;/g, ''));
        const times = used.get(base) ?? 0;
        used.set(base, times + 1);
        const id = times ? `${base}-${times}` : base;
        if (depth === 2) sections.push(`<li><a href="#${id}">${html}</a></li>`);
        return `<h${depth} id="${id}">${html}</h${depth}>\n`;
      },
      link({ href, tokens }) {
        const url = link(href);
        const outside = /^https?:/.test(url) ? ' target="_blank" rel="noopener"' : '';
        return `<a href="${escape(url)}"${outside}>${this.parser.parseInline(tokens)}</a>`;
      },
    },
  });
  // En el móvil una tabla ancha se desplaza sola, sin mover la página; con el teclado, también.
  const content = marked.parse(markdown).replace(/<table>[\s\S]*?<\/table>/g, (table) => `<div class="table" tabindex="0">${table}</div>`);
  if (!title) throw new Error(`A ${doc.source} le falta el título (# …)`);

  const words = WORDS[doc.lang];
  const other = find(doc.id, doc.lang === 'en' ? 'es' : 'en');
  const [en, es] = doc.lang === 'en' ? [doc, other] : [other, doc];
  const here = (id) => (doc.id === id ? ' aria-current="page"' : '');
  const values = {
    ...Object.fromEntries(Object.entries(words).map(([k, v]) => [k, escape(v)])),
    lang: doc.lang,
    title,
    description: escape(doc.description),
    root: to('.') + '/',
    url: address(doc),
    urlEn: address(en),
    urlEs: address(es),
    homeUrl: to(doc.lang === 'en' ? 'index.html' : 'es/index.html'),
    guideUrl: to(find('guide', doc.lang).out),
    guideHere: here('guide'),
    gamesUrl: to(find('games', doc.lang).out),
    gamesHere: here('games'),
    otherLang: other.lang,
    otherUrl: to(other.out),
    sections: sections.join(''),
    content,
  };
  return template.replace(/\{\{(\w+)\}\}/g, (_, name) => {
    if (!(name in values)) throw new Error(`doc.html pide «${name}», que no existe`);
    return values[name];
  });
}
