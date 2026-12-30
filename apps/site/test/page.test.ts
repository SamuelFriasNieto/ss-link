// @vitest-environment jsdom
// La página tal como llega, sin programa: tiene que bastar por sí sola (la «página quieta» del ADR 0069).
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import media from '../media.json';
import { CALM } from '../src/live';
import { EMOTES } from '../src/live/overlay';
import { CHAPTERS, gameAt, SCENE_IDS, SCENES, type SceneId } from '../src/live/scenes';
import { TEXTS } from '../src/texts';
import { LANGS, readPage } from './dom';

const SITE = 'https://ss-link-app.vercel.app/';
const REPO = 'https://github.com/SamuelFriasNieto/ss-link';
/** La redirección de `src/vercel.json`: la usan también las apps ya instaladas. */
const DISCORD = `${SITE}discord`;
const INSTALLER = `${REPO}/releases/latest/download/ss-link-Setup.exe`;

/** Lo que dice cada página. */
const WORDS = {
  en: {
    games: ['HeartGold', 'SoulSilver', 'Platinum', 'Diamond', 'Pearl', 'Black', 'White', 'X and Y', 'Emerald'],
    otherLanguage: 'another language',
    tested: 'in Spanish or English',
    everyLanguage: 'It should, except for Emerald, which for now only works in Spanish and English.',
    download: ['Download', 'Download for Windows', 'Download for Windows'],
    send: ['Send to PC', 'Send it to my PC', 'Send it to my PC'],
    anyway: 'Download the installer anyway',
    blocked: 'guide/index.html#if-windows-blocks-it',
    gamesPage: 'games/index.html',
    ways: ['Join the Discord', 'Test your game', 'Translate the app', 'Write code'],
    sections: ['top', 'what-it-does', 'contribute', 'questions'],
    chapters: ['1 See each other on the map', '2 Do you want to join?', '3 Each with your own team', '4 The badge belongs to both of you'],
    followers: 'in HeartGold and SoulSilver, with their Pokémon behind them',
    fans: 'Fan project, not affiliated with Nintendo, Game Freak or The Pokémon Company. No games included.',
    emotes: ['Exclamation', 'Question', 'Heart', 'Smile', 'No', 'Yes', 'Dots', 'Sleepy'],
    title: 'ss-link: play your DS, 3DS and GBA Pokémon games with friends online',
    description: /^Everyone plays their own game.*for Windows\.$/,
    locale: 'en_US',
    share: 'share.jpg',
  },
  es: {
    games: ['HeartGold', 'SoulSilver', 'Platino', 'Diamante', 'Perla', 'Blanco', 'Negro', 'X e Y', 'Esmeralda'],
    otherLanguage: 'otro idioma',
    tested: 'en español o en inglés',
    everyLanguage: 'Debería, menos Esmeralda, que por ahora solo va en español y en inglés.',
    download: ['Descargar', 'Descargar para Windows', 'Descargar para Windows'],
    send: ['Enviar al PC', 'Envíamelo al PC', 'Envíamelo al PC'],
    anyway: 'Bajar el instalador de todas formas',
    blocked: 'guia/index.html#si-windows-la-bloquea',
    gamesPage: 'juegos/index.html',
    ways: ['Entra en el Discord', 'Prueba tu juego', 'Traduce la app', 'Escribe código'],
    sections: ['inicio', 'que-hace', 'colabora', 'preguntas'],
    chapters: ['1 Os veis por el mapa', '2 ¿Te unes?', '3 Cada uno con su equipo', '4 La medalla es de los dos'],
    followers: 'en HeartGold y SoulSilver, con su Pokémon detrás',
    fans: 'Proyecto de fans, sin relación con Nintendo, Game Freak ni The Pokémon Company. No incluye ningún juego.',
    emotes: ['Exclamación', 'Pregunta', 'Corazón', 'Sonrisa', 'No', 'Sí', 'Puntos', 'Sueño'],
    title: 'ss-link: juega a tu Pokémon de DS, 3DS o GBA con amigos por internet',
    description: /^Cada uno juega su partida.*para Windows\.$/,
    locale: 'es_ES',
    share: 'share-es.jpg',
  },
};
const ADDRESS = { en: SITE, es: `${SITE}es/` };

const css = readFileSync('src/style.css', 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const cssUrls = Array.from(css.matchAll(/url\(['"]?([^'")]+)['"]?\)/g), (m) => m[1]);
const text = (e: Element | null) => (e?.textContent ?? '').replace(/\s+/g, ' ').trim();

describe.each(LANGS)('la página en «%s»', (lang) => {
  const is = WORDS[lang];
  const address = ADDRESS[lang];
  /** Cómo se llega desde ella a lo que comparten las dos. */
  const up = lang === 'en' ? '' : '../';
  const page = readPage(lang);
  const all = <E extends Element = HTMLElement>(selector: string, from: ParentNode = page) => Array.from(from.querySelectorAll<E>(selector));

  test('dice en qué idioma está, y un enlace normal lleva a la otra, con su nombre en su idioma', () => {
    expect(page.documentElement.lang).toBe(lang);
    const link = page.querySelector('.bar a.lang')!;
    const [other, name, href] = lang === 'en' ? ['es', 'Español', 'es/index.html'] : ['en', 'English', '../index.html'];
    expect([link.getAttribute('lang'), link.getAttribute('hreflang'), text(link), link.getAttribute('href')]).toEqual([other, other, name, href]);
  });

  test('los buscadores saben cuál es la de cada idioma', () => {
    const versions = Object.fromEntries(all('link[rel=alternate]').map((l) => [l.getAttribute('hreflang'), l.getAttribute('href')]));
    expect(versions).toEqual({ ...ADDRESS, 'x-default': SITE });
  });

  describe('lo que carga', () => {
    test('no pide nada a otros sitios', () => {
      const loaded = [
        ...all('[src]').map((e) => e.getAttribute('src')!),
        ...all('link:not([rel=canonical], [rel=alternate])').map((e) => e.getAttribute('href')!),
        ...cssUrls,
      ];
      expect(loaded.length).toBeGreaterThan(5);
      for (const url of loaded) expect(url).not.toMatch(/^([a-z]+:)?\/\//i);
      expect(css).not.toContain('@import');
    });

    test('de media/ usa justo lo que dice la lista, que es lo único que hay en git', () => {
      const used = new Set<string>();
      for (const url of [...all('[src]').map((e) => e.getAttribute('src')!), ...cssUrls.map((u) => up + u)])
        if (url.startsWith(`${up}media/`)) used.add(url.slice(`${up}media/`.length));
      for (const id of SCENE_IDS) used.add(`${id}.mp4`);
      used.add(page.querySelector('meta[property="og:image"]')!.getAttribute('content')!.slice(`${SITE}media/`.length));
      const other = WORDS[lang === 'en' ? 'es' : 'en'].share; // la imagen de compartir es una por idioma
      expect([...used].sort()).toEqual(media.filter((file: string) => file !== other).sort());
    });

    test('solo la foto de la portada se pide al entrar; las demás, al acercarse', () => {
      for (const img of all<HTMLImageElement>('img')) {
        const first = img.getAttribute('src') === `${up}media/towns.webp`;
        expect(img.getAttribute('loading'), img.getAttribute('src')!).toBe(first ? null : 'lazy');
      }
    });
  });

  test('la tira dice los juegos y no los idiomas: la app está hecha para todos, y los probados se cuentan en las preguntas', () => {
    expect(all('.games li').map(text)).toEqual(is.games);
    const answer = all('.faq details').find((d) => text(d).includes(is.otherLanguage))!;
    expect(text(answer)).toContain(is.tested);
    expect(text(answer)).toContain(is.everyLanguage);
  });

  describe('la descarga y los enlaces', () => {
    test('cada botón de descargar es un enlace normal al instalador de la última versión', () => {
      const buttons = all('[data-download]');
      expect(buttons.map((b) => text(b.querySelector('.windows')))).toEqual(is.download);
      expect(buttons.map((b) => text(b.querySelector('.other')))).toEqual(is.send);
      // El que baja el instalador, con el logotipo de Windows, que un lector de pantalla se salta; el que lo manda al PC, sin él.
      expect(buttons.map((b) => b.querySelector('.windows svg')?.getAttribute('aria-hidden'))).toEqual(['true', 'true', 'true']);
      expect(buttons.flatMap((b) => [...b.querySelectorAll('.other svg')])).toEqual([]);
      for (const b of buttons) expect([b.tagName, b.getAttribute('href')]).toEqual(['A', INSTALLER]);
    });

    test('fuera de Windows queda también un enlace al instalador, por si el sistema no se detecta bien', () => {
      const link = page.querySelector('.intro small a.other')!;
      expect([text(link), link.getAttribute('href')]).toEqual([is.anyway, INSTALLER]);
    });

    test('los enlaces de fuera son todos del proyecto', () => {
      const outside = all('a[href^="http"]').map((a) => a.getAttribute('href')!);
      for (const href of outside) expect(href.startsWith(REPO) || href === DISCORD, href).toBe(true);
      expect(outside).toContain(REPO);
    });

    test('si Windows no deja instalarla, dos enlaces llevan a ese apartado de la guía (que existe lo mira docs.test.mjs)', () => {
      expect(all('a').filter((a) => a.getAttribute('href') === is.blocked)).toHaveLength(2);
    });

    test('las formas de ayudar llevan a algún sitio', () => {
      const ways = all('.join li a');
      expect(ways.map((a) => text(a.querySelector('b')))).toEqual(is.ways);
      const [discord, form, translate, code] = ways.map((a) => a.getAttribute('href')!);
      expect(discord).toBe(DISCORD);
      // GitHub no avisa si el formulario no existe: abre un issue en blanco
      const template = new URL(form).searchParams.get('template');
      expect(form).toBe(`${REPO}/issues/new?template=${template}`);
      expect(existsSync(`../../.github/ISSUE_TEMPLATE/${template}`), form).toBe(true);
      expect(translate).toBe(`${REPO}/blob/main/CONTRIBUTING.md`);
      expect(new URL(code).searchParams.get('q')).toBe('is:open label:"good first issue"');
    });

    test('quien tiene el juego en otro idioma y ve que algo no va, tiene dónde contarlo', () => {
      const answer = all('.faq details').find((d) => text(d).includes(is.otherLanguage))!;
      expect(all('a', answer).map((a) => a.getAttribute('href'))).toEqual([DISCORD, is.gamesPage]);
    });

    test('cada enlace de dentro lleva a algo que existe', () => {
      const inside = all('a[href^="#"]').map((a) => a.getAttribute('href')!.slice(1));
      expect(inside).toEqual(expect.arrayContaining(is.sections));
      for (const id of inside) expect(page.getElementById(id), id).not.toBeNull();
    });
  });

  describe('se lee entera sin moverse', () => {
    test('los cuatro capítulos, en orden, con su texto y la foto de las dos partidas', () => {
      const chapters = all('.chapter');
      expect(chapters.map((c) => c.dataset.chapter)).toEqual([...CHAPTERS]);
      expect(chapters.map((c) => text(c.querySelector('h3')))).toEqual(is.chapters);
      for (const c of chapters) {
        expect(text(c.querySelector('p')).length).toBeGreaterThan(60);
        expect(
          all('.window', c)
            .map((w) => text(w.querySelector('figcaption b')))
            .sort(),
        ).toEqual(['Ana', 'Leo']);
        for (const img of all('.window img', c)) expect(img.getAttribute('src')).toBe(`${up}media/${c.dataset.chapter}.webp`);
      }
    });

    test('cada foto de la portada y de los capítulos se describe', () => {
      const photos = all('.hero img, .chapter img');
      expect(photos).toHaveLength(10);
      for (const img of photos) expect(img.getAttribute('alt')!.length, img.outerHTML).toBeGreaterThan(30);
      for (const img of all('img')) expect(img.hasAttribute('alt'), img.outerHTML).toBe(true);
    });

    test('el rótulo de cada ventana dice de qué juego es su foto', () => {
      const labels = (from: ParentNode) => all('.window figcaption span', from).map(text);
      const game = (id: SceneId) => TEXTS[lang].games[gameAt(SCENES[id], SCENES[id].still)];
      for (const part of all('.pair, .closing')) expect(labels(part)).toEqual([game('towns'), game('towns')]);
      for (const c of all('.chapter')) expect(labels(c), c.id).toEqual([game(c.dataset.chapter as SceneId), game(c.dataset.chapter as SceneId)]);
    });

    test('lo que la app enseña encima del juego se cuenta, con sus mismas palabras, en la descripción de la foto', () => {
      const shown = all('.chapter :is(.dialog b, .dialog p:first-of-type, .notice, .follow)');
      expect(shown).toHaveLength(4);
      expect(text(page.querySelector('.follow'))).toBe(TEXTS[lang].follow); // la que pinta live/ en marcha
      for (const part of shown) expect(part.closest('.window')!.querySelector('img')!.alt).toContain(text(part).replace(/\.$/, ''));
    });

    test('no promete en todos los juegos lo que solo hacen HeartGold y SoulSilver: que un Pokémon te siga', () => {
      expect(text(page.querySelector('[data-chapter=map] .words'))).toContain(is.followers);
    });

    test('cada tarjeta de la guía se cuenta con palabras, en lugar de leer sus números sueltos', () => {
      const cards = all('.card');
      expect(cards).toHaveLength(3);
      for (const c of cards) {
        expect(c.getAttribute('role')).toBe('img');
        expect(c.getAttribute('aria-label')!.length).toBeGreaterThan(60);
      }
    });

    test('los títulos van en orden, con uno solo principal', () => {
      const levels = all('main h1, main h2, main h3').map((h) => Number(h.tagName[1]));
      expect(levels.filter((l) => l === 1)).toHaveLength(1);
      expect(levels[0]).toBe(1);
      for (let i = 1; i < levels.length; i++) expect(levels[i] - levels[i - 1]).toBeLessThanOrEqual(1);
    });

    test('avisa de que es un proyecto de fans', () => {
      expect(text(page.querySelector('footer'))).toContain(is.fans);
    });
  });

  describe('los botones', () => {
    test('los emotes son los de la app, con el nombre que oye un lector de pantalla', () => {
      const buttons = all('.emotes button');
      expect(buttons.map((b) => b.dataset.emote)).toEqual(Object.keys(EMOTES));
      expect(buttons.map((b) => b.getAttribute('aria-label'))).toEqual(is.emotes);
      expect(buttons.map((b) => text(b))).toEqual(Object.values(EMOTES));
    });

    test('cada botón dice qué hace y ninguno envía formularios por descuido', () => {
      for (const b of all('button')) {
        expect((b.getAttribute('aria-label') ?? text(b)).length, b.outerHTML).toBeGreaterThan(1);
        if (!b.closest('form')) expect(b.getAttribute('type'), b.outerHTML).toBe('button');
      }
    });
  });

  test('en los buscadores y al compartir el enlace: título, descripción e imagen, con la dirección entera', () => {
    const meta = (name: string) => page.querySelector(`meta[name="${name}"], meta[property="${name}"]`)?.getAttribute('content');
    expect(page.title).toBe(is.title);
    expect(meta('og:title')).toBe(page.title);
    expect(meta('og:description')).toBe(meta('description'));
    expect(meta('description')).toMatch(is.description);
    expect(page.querySelector('link[rel=canonical]')!.getAttribute('href')).toBe(address);
    expect(meta('og:url')).toBe(address);
    expect(meta('og:locale')).toBe(is.locale);
    expect(meta('og:image')).toBe(`${SITE}media/${is.share}`);
    expect(meta('og:image:alt')!.length).toBeGreaterThan(20);
    expect(meta('twitter:card')).toBe('summary_large_image');
  });

  describe('antes de pintar (el programa del <head>)', () => {
    const script = page.querySelector('head script:not([src])')!.textContent!;
    /** Lo ejecuta con ese navegador y dice cómo queda la página al terminar de cargar. */
    function run({ agent = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)', matches = '', starts = true } = {}) {
      const root = document.documentElement;
      root.className = '';
      for (const k of Object.keys(root.dataset)) delete root.dataset[k];
      const ready: (() => void)[] = [];
      const doc = { documentElement: root, addEventListener: (type: string, f: () => void) => type === 'DOMContentLoaded' && ready.push(f) };
      new Function('document', 'navigator', 'matchMedia', script)(doc, { userAgent: agent }, (query: string) => ({
        matches: query.split(', ').includes(matches),
      }));
      const before = { live: root.classList.contains('live'), system: root.dataset.system };
      if (starts) root.dataset.started = '';
      for (const f of ready) f();
      return { before, live: root.classList.contains('live'), js: root.classList.contains('js'), system: root.dataset.system };
    }

    test('en Windows toca descargar y en lo demás, mandarlo al PC', () => {
      expect(run().system).toBe('windows');
      for (const agent of [
        'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X)',
        'Mozilla/5.0 (Linux; Android 15)',
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)',
        'Mozilla/5.0 (X11; Linux x86_64)',
      ]) {
        expect(run({ agent }).system, agent).toBe('other');
      }
    });

    test('se mueve, salvo que el sistema pida «reducir movimiento» o la ventana sea tan baja que los capítulos no quepan', () => {
      expect(run()).toMatchObject({ live: true, js: true });
      for (const matches of ['(prefers-reduced-motion: reduce)', '(max-height: 540px)'])
        expect(run({ matches }), matches).toMatchObject({ live: false, js: true });
      expect(script).toContain(`matchMedia('${CALM}')`); // la que live/ sigue mirando después
    });

    test('si el programa no llega a arrancar, vuelve a la página quieta, con el botón de siempre', () => {
      const agent = 'Mozilla/5.0 (Linux; Android 15)';
      expect(run({ agent, starts: false })).toEqual({ before: { live: true, system: 'other' }, live: false, js: false, system: undefined });
    });
  });
});

describe('las dos páginas son la misma', () => {
  /** Las etiquetas y sus atributos, sin lo que cambia con el idioma. Lo que solo hace falta en una lleva `data-only`. */
  const TRANSLATED = new Set(['alt', 'aria-label', 'title', 'content', 'href', 'hreflang', 'lang', 'id']);
  const shape = (root: Element): string[] => {
    if (root.hasAttribute('data-only')) return [];
    const attributes = Array.from(root.attributes, ({ name, value }) =>
      TRANSLATED.has(name) ? name : `${name}=${name === 'src' ? value.replace(/^\.\.\//, '') : value}`,
    );
    return [`${root.tagName} ${attributes.join(' ')}`, ...Array.from(root.children).flatMap(shape)];
  };
  const [en, es] = [readPage('en'), readPage('es')];

  test('con las mismas partes, en el mismo orden', () => {
    expect(shape(en.documentElement)).toEqual(shape(es.documentElement));
  });

  test('con el mismo programa en el <head>', () => {
    const script = (page: Document) =>
      page
        .querySelector('head script:not([src])')!
        .textContent!.replace(/\/\/.*/g, '')
        .replace(/\s+/g, ' ');
    expect(script(en)).toBe(script(es));
  });

  test('con los mismos enlaces de fuera y los mismos números en las tarjetas', () => {
    const outside = (page: Document) => Array.from(page.querySelectorAll('a[href^="http"]:not([data-only] a)'), (a) => a.getAttribute('href')!);
    expect(outside(en)).toEqual(outside(es));
    const numbers = (page: Document) => Array.from(page.querySelectorAll('.card'), (c) => text(c).match(/\d+/g));
    expect(numbers(en)).toEqual(numbers(es));
  });

  test('en la inglesa no queda nada en español, salvo el enlace a la otra', () => {
    const copy = en.documentElement.cloneNode(true) as Element;
    copy.querySelector('.lang')!.remove();
    for (const s of copy.querySelectorAll('script')) s.remove();
    const words = [
      copy.textContent!,
      ...Array.from(copy.querySelectorAll('*')).flatMap((e) => ['alt', 'aria-label', 'title', 'content'].map((a) => e.getAttribute(a) ?? '')),
    ].join(' ');
    expect(words.replaceAll('Pokémon', '')).not.toMatch(/[áéíóúñ¿¡«»]|\b(el|los|las|una|con|para|partida|juego|tu|que)\b/i);
  });

  test('la inglesa dice en las preguntas que la app está en inglés, y avisa de que los clips están en español', () => {
    const question = Array.from(en.querySelectorAll('.faq details')).find((d) => text(d.querySelector('summary')) === 'Is the app in English?');
    expect(text(question!.querySelector('p'))).toMatch(/^Yes, in English, Spanish and Brazilian Portuguese\./);
    expect(text(en.body)).not.toMatch(/only (in|speaks) Spanish/);
    expect(text(en.querySelector('.faq'))).not.toContain('Unirse'); // el botón también está en inglés
    expect(text(en.querySelector('.hint'))).toContain('recorded with the games in Spanish');
    expect(es.querySelector('[data-only]')).toBeNull();
  });
});
