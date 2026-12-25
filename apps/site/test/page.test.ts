// @vitest-environment jsdom
// La página tal como llega, sin programa: tiene que bastar por sí sola (la «página quieta» del ADR 0069).
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import media from '../media.json';
import { CALM } from '../src/live';
import { EMOTES } from '../src/live/overlay';
import { CHAPTERS, gameAt, SCENE_IDS, SCENES, type SceneId } from '../src/live/scenes';

const SITE = 'https://ss-link-app.vercel.app/';
const REPO = 'https://github.com/SamuelFriasNieto/ss-link';
const INSTALLER = `${REPO}/releases/latest/download/ss-link-Setup.exe`;

const html = readFileSync('src/index.html', 'utf8');
const css = readFileSync('src/style.css', 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const page = new DOMParser().parseFromString(html, 'text/html');
const all = <E extends Element = HTMLElement>(selector: string, from: ParentNode = page) => Array.from(from.querySelectorAll<E>(selector));
const text = (e: Element | null) => (e?.textContent ?? '').replace(/\s+/g, ' ').trim();
const cssUrls = Array.from(css.matchAll(/url\(['"]?([^'")]+)['"]?\)/g), (m) => m[1]);

describe('lo que carga', () => {
  test('no pide nada a otros sitios', () => {
    const loaded = [...all('[src]').map((e) => e.getAttribute('src')!), ...all('link:not([rel=canonical])').map((e) => e.getAttribute('href')!), ...cssUrls];
    expect(loaded.length).toBeGreaterThan(5);
    for (const url of loaded) expect(url).not.toMatch(/^([a-z]+:)?\/\//i);
    expect(css).not.toContain('@import');
  });

  test('de media/ usa justo lo que dice la lista, que es lo único que hay en git', () => {
    const used = new Set<string>();
    for (const url of [...all('[src]').map((e) => e.getAttribute('src')!), ...cssUrls]) if (url.startsWith('media/')) used.add(url.slice('media/'.length));
    for (const id of SCENE_IDS) used.add(`${id}.mp4`);
    used.add(page.querySelector('meta[property="og:image"]')!.getAttribute('content')!.slice(`${SITE}media/`.length));
    expect([...used].sort()).toEqual([...media].sort());
  });

  test('solo la foto de la portada se pide al entrar; las demás, al acercarse', () => {
    for (const img of all<HTMLImageElement>('img')) {
      const first = img.getAttribute('src') === 'media/towns.webp';
      expect(img.getAttribute('loading'), img.getAttribute('src')!).toBe(first ? null : 'lazy');
    }
  });
});

test('la tira dice los juegos y no los idiomas: la app está hecha para todos, y los probados se cuentan en las preguntas', () => {
  expect(all('.games li').map(text)).toEqual(['HeartGold', 'SoulSilver', 'Platino', 'Diamante', 'Perla']);
  const answer = all('.faq details').find((d) => text(d).includes('otro idioma'))!;
  expect(text(answer)).toContain('en español o en inglés');
});

describe('la descarga y los enlaces', () => {
  test('cada botón de descargar es un enlace normal al instalador de la última versión', () => {
    const buttons = all('[data-download]');
    expect(buttons.map((b) => text(b.querySelector('.windows')))).toEqual(['Descargar', 'Descargar para Windows', 'Descargar para Windows']);
    expect(buttons.map((b) => text(b.querySelector('.other')))).toEqual(['Enviar al PC', 'Envíamelo al PC', 'Envíamelo al PC']);
    // El que baja el instalador, con el logotipo de Windows, que un lector de pantalla se salta; el que lo manda al PC, sin él.
    expect(buttons.map((b) => b.querySelector('.windows svg')?.getAttribute('aria-hidden'))).toEqual(['true', 'true', 'true']);
    expect(buttons.flatMap((b) => [...b.querySelectorAll('.other svg')])).toEqual([]);
    for (const b of buttons) expect([b.tagName, b.getAttribute('href')]).toEqual(['A', INSTALLER]);
  });

  test('fuera de Windows queda también un enlace al instalador, por si el sistema no se detecta bien', () => {
    const link = page.querySelector('.intro small a.other')!;
    expect([text(link), link.getAttribute('href')]).toEqual(['Bajar el instalador de todas formas', INSTALLER]);
  });

  test('los enlaces de fuera son todos del proyecto', () => {
    const outside = all('a[href^="http"]').map((a) => a.getAttribute('href')!);
    for (const href of outside) expect(href.startsWith(REPO), href).toBe(true);
    expect(outside).toContain(REPO);
    expect(outside.filter((h) => h === `${REPO}#instalar`)).toHaveLength(2); // qué hacer si Windows no deja seguir
    expect(readFileSync('../../README.md', 'utf8')).toContain('<a id="instalar"></a>'); // el README está en inglés: el ancla va a mano
  });

  test('las tres formas de ayudar llevan a algún sitio', () => {
    const ways = all('.join li a');
    expect(ways.map((a) => text(a.querySelector('b')))).toEqual(['Prueba tu juego', 'Traduce la app', 'Escribe código']);
    const [form, translate, code] = ways.map((a) => a.getAttribute('href')!);
    // GitHub no avisa si el formulario no existe: abre un issue en blanco
    const template = new URL(form).searchParams.get('template');
    expect(form).toBe(`${REPO}/issues/new?template=${template}`);
    expect(existsSync(`../../.github/ISSUE_TEMPLATE/${template}`), form).toBe(true);
    expect(translate).toBe(`${REPO}/issues/354`);
    expect(new URL(code).searchParams.get('q')).toBe('is:open label:"good first issue"');
  });

  test('cada enlace de dentro lleva a algo que existe', () => {
    const inside = all('a[href^="#"]').map((a) => a.getAttribute('href')!.slice(1));
    expect(inside).toEqual(expect.arrayContaining(['inicio', 'que-hace', 'colabora', 'preguntas']));
    for (const id of inside) expect(page.getElementById(id), id).not.toBeNull();
  });
});

describe('se lee entera sin moverse', () => {
  test('los cuatro capítulos, en orden, con su texto y la foto de las dos partidas', () => {
    const chapters = all('.chapter');
    expect(chapters.map((c) => c.dataset.chapter)).toEqual([...CHAPTERS]);
    expect(chapters.map((c) => text(c.querySelector('h3')))).toEqual(['1 Os veis por el mapa', '2 ¿Te unes?', '3 Cada uno con su equipo', '4 La medalla es de los dos']);
    for (const c of chapters) {
      expect(text(c.querySelector('p')).length).toBeGreaterThan(60);
      expect(all('.window', c).map((w) => text(w.querySelector('figcaption b'))).sort()).toEqual(['Ana', 'Leo']);
      for (const img of all('.window img', c)) expect(img.getAttribute('src')).toBe(`media/${c.dataset.chapter}.webp`);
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
    const game = (id: SceneId) => gameAt(SCENES[id], SCENES[id].still);
    for (const part of all('.pair, .closing')) expect(labels(part)).toEqual([game('towns'), game('towns')]);
    for (const c of all('.chapter')) expect(labels(c), c.id).toEqual([game(c.dataset.chapter as SceneId), game(c.dataset.chapter as SceneId)]);
  });

  test('lo que la app enseña encima del juego se cuenta, con sus mismas palabras, en la descripción de la foto', () => {
    const shown = all('.chapter :is(.dialog b, .dialog p:first-of-type, .notice, .follow)');
    expect(shown).toHaveLength(4);
    for (const part of shown) expect(part.closest('.window')!.querySelector('img')!.alt).toContain(text(part).replace(/\.$/, ''));
  });

  test('no promete en todos los juegos lo que solo hacen HeartGold y SoulSilver: que un Pokémon te siga', () => {
    expect(text(page.querySelector('#capitulo-1 .words'))).toContain('en HeartGold y SoulSilver, con su Pokémon detrás');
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
    expect(text(page.querySelector('footer'))).toContain('Proyecto de fans, sin relación con Nintendo, Game Freak ni The Pokémon Company. No incluye ningún juego.');
  });
});

describe('los botones', () => {
  test('los emotes son los de la app, con el nombre que oye un lector de pantalla', () => {
    const buttons = all('.emotes button');
    expect(buttons.map((b) => b.dataset.emote)).toEqual(Object.keys(EMOTES));
    expect(buttons.map((b) => b.getAttribute('aria-label'))).toEqual(['Exclamación', 'Pregunta', 'Corazón', 'Sonrisa', 'No', 'Sí', 'Puntos', 'Sueño']);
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
  expect(page.title).toBe('ss-link: juega a tu Pokémon de DS con amigos por internet');
  expect(meta('og:title')).toBe(page.title);
  expect(meta('og:description')).toBe(meta('description'));
  expect(meta('description')).toMatch(/^Cada uno juega su partida.*para Windows\.$/);
  expect(page.querySelector('link[rel=canonical]')!.getAttribute('href')).toBe(SITE);
  expect(meta('og:url')).toBe(SITE);
  expect(meta('og:image')).toBe(`${SITE}media/share.jpg`);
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
    new Function('document', 'navigator', 'matchMedia', script)(doc, { userAgent: agent }, (query: string) => ({ matches: query.split(', ').includes(matches) }));
    const before = { live: root.classList.contains('live'), system: root.dataset.system };
    if (starts) root.dataset.started = '';
    for (const f of ready) f();
    return { before, live: root.classList.contains('live'), js: root.classList.contains('js'), system: root.dataset.system };
  }

  test('en Windows toca descargar y en lo demás, mandarlo al PC', () => {
    expect(run().system).toBe('windows');
    for (const agent of ['Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X)', 'Mozilla/5.0 (Linux; Android 15)', 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 'Mozilla/5.0 (X11; Linux x86_64)']) {
      expect(run({ agent }).system, agent).toBe('other');
    }
  });

  test('se mueve, salvo que el sistema pida «reducir movimiento» o la ventana sea tan baja que los capítulos no quepan', () => {
    expect(run()).toMatchObject({ live: true, js: true });
    for (const matches of ['(prefers-reduced-motion: reduce)', '(max-height: 540px)']) expect(run({ matches }), matches).toMatchObject({ live: false, js: true });
    expect(script).toContain(`matchMedia('${CALM}')`); // la que live/ sigue mirando después
  });

  test('si el programa no llega a arrancar, vuelve a la página quieta, con el botón de siempre', () => {
    const agent = 'Mozilla/5.0 (Linux; Android 15)';
    expect(run({ agent, starts: false })).toEqual({ before: { live: true, system: 'other' }, live: false, js: false, system: undefined });
  });
});
