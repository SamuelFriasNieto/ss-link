// La guía y los juegos compatibles: salen de los Markdown de docs/, los mismos que se leen en GitHub.
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, posix } from 'node:path';
import { JSDOM } from 'jsdom';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { buildSite } from '../build.mjs';
import { DOCS, renderDoc } from '../docs.mjs';

const ROOT = '../..';
const SITE = 'https://ss-link-app.vercel.app/';
const text = (e) => (e?.textContent ?? '').replace(/\s+/g, ' ').trim();
const parse = (html) => new JSDOM(html).window.document;
const source = (doc) => readFileSync(join(ROOT, 'docs', doc.source), 'utf8');
const other = (doc) => DOCS.find((d) => d.id === doc.id && d.lang !== doc.lang);

let dir;
/** Una página ya construida, por su archivo. */
const page = (file) => parse(readFileSync(join(dir, file), 'utf8'));
beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), 'ss-link-docs-'));
  await buildSite({ outDir: dir, mediaDir: join(dir, 'no-hay') });
});
afterAll(() => rmSync(dir, { recursive: true, force: true }));

describe('de Markdown a página', () => {
  const guide = DOCS.find((d) => d.id === 'guide' && d.lang === 'en');
  const render = (markdown, doc = guide) => parse(renderDoc(`# Title\n\n${markdown}`, doc));

  test('cada apartado lleva el mismo ancla que en GitHub, también si se repite', () => {
    const ids = [...render("## What's *new*?\n\n### Pokémon X and Y\n\n## Same\n\n## Same").querySelectorAll('main :is(h2, h3)')].map((h) => h.id);
    expect(ids).toEqual(['whats-new', 'pokémon-x-and-y', 'same', 'same-1']);
  });

  test('un enlace a otro de estos documentos lleva a su página; uno a otro archivo, a GitHub', () => {
    const links = [...render('[a](games.md#other) [b](../README.md#install) [c](#here) [d](https://example.com/)').querySelectorAll('main p a')];
    expect(links.map((a) => a.getAttribute('href'))).toEqual([
      '../games/index.html#other',
      'https://github.com/SamuelFriasNieto/ss-link/blob/main/README.md#install',
      '#here',
      'https://example.com/',
    ]);
    expect(links.map((a) => a.getAttribute('target'))).toEqual([null, '_blank', null, '_blank']);
  });

  test('un texto con símbolos de HTML no rompe la página', () => {
    expect(text(render('## A & B <c>').querySelector('title')) + text(render('Save as `<game>.sav`').querySelector('main p'))).toContain('<game>.sav');
  });

  test('sin título no hay página', () => {
    expect(() => renderDoc('Some text', guide)).toThrow(/título/);
  });
});

test('hay guía y juegos, en los dos idiomas', () => {
  expect(DOCS.map((d) => d.out)).toEqual(['guide/index.html', 'games/index.html', 'es/guia/index.html', 'es/juegos/index.html']);
});

describe.each(DOCS)('$out', (doc) => {
  const address = (d) => SITE + d.out.replace('index.html', '');

  test('dice su idioma y cuál es la misma página en el otro', () => {
    const html = page(doc.out);
    expect(html.documentElement.lang).toBe(doc.lang);
    expect(html.querySelector('link[rel=canonical]').getAttribute('href')).toBe(address(doc));
    const versions = Object.fromEntries([...html.querySelectorAll('link[rel=alternate]')].map((l) => [l.hreflang, l.getAttribute('href')]));
    const [en, es] = doc.lang === 'en' ? [doc, other(doc)] : [other(doc), doc];
    expect(versions).toEqual({ en: address(en), es: address(es), 'x-default': address(en) });
    expect(posix.join(dirname(doc.out), html.querySelector('a.lang').getAttribute('href'))).toBe(other(doc).out);
  });

  test('tiene título y descripción, y un solo título principal', () => {
    const html = page(doc.out);
    const h1 = html.querySelectorAll('h1');
    expect(h1).toHaveLength(1);
    expect(html.title).toBe(`${text(h1[0])} · ss-link`);
    expect(html.querySelector('meta[name=description]').content.length).toBeGreaterThan(50);
    expect(html.documentElement.outerHTML).not.toMatch(/\{\{|undefined/);
  });

  test('todo lo que carga y enlaza dentro de la web existe, con su ancla', () => {
    const html = page(doc.out);
    const urls = [...html.querySelectorAll('[href], [src]')].map((e) => e.getAttribute('href') ?? e.getAttribute('src')).filter((u) => !/^https?:/.test(u));
    expect(urls.length).toBeGreaterThan(8);
    for (const url of urls) {
      const [path, id] = url.split('#');
      const file = path ? posix.join(dirname(doc.out), path) : doc.out;
      expect(existsSync(join(dir, file)), url).toBe(true);
      if (id) expect(page(file).getElementById(decodeURIComponent(id)), url).not.toBeNull();
    }
  });

  test('cada enlace al repositorio lleva a un archivo que existe', () => {
    for (const a of page(doc.out).querySelectorAll('a[href*="/blob/main/"]')) {
      const file = new URL(a.href).pathname.split('/blob/main/')[1];
      expect(existsSync(join(ROOT, file)), a.href).toBe(true);
    }
  });

  test('en ella se ven los dos idiomas a la par: los mismos apartados, tablas, listas y enlaces de fuera', () => {
    const shape = (d) => [...page(d.out).querySelectorAll('main :is(h1, h2, h3, table, tr, td, th, ul, ol, li, pre)')].map((e) => e.tagName);
    const outside = (d) => [...page(d.out).querySelectorAll('main a[href^="http"]')].map((a) => a.getAttribute('href'));
    expect(shape(doc)).toEqual(shape(other(doc)));
    expect(outside(doc)).toEqual(outside(other(doc)));
  });

  test('el índice lleva a cada apartado', () => {
    const html = page(doc.out);
    const index = [...html.querySelectorAll('.contents a')];
    expect(index.map(text)).toEqual([...html.querySelectorAll('main h2')].map(text));
    expect(index.length).toBeGreaterThan(2);
  });
});

test.each(['index.html', 'es/index.html'])('desde el pie de %s se llega a la guía y a los juegos de su idioma', (file) => {
  const lang = file.startsWith('es') ? 'es' : 'en';
  const links = [...page(file).querySelectorAll('footer a')].map((a) => posix.join(dirname(file), a.getAttribute('href')));
  expect(links).toEqual(DOCS.filter((d) => d.lang === lang).map((d) => d.out));
});

test.each(['index.html', 'es/index.html'])('los enlaces de %s a estas páginas llevan a un apartado que existe', (file) => {
  const links = [...page(file).querySelectorAll('main a[href*="index.html"], dialog a[href*="index.html"]')].map((a) => a.getAttribute('href').split('#'));
  expect(links.length).toBeGreaterThan(2);
  for (const [path, id] of links) {
    const target = page(posix.join(dirname(file), path));
    if (id) expect(target.getElementById(id), id).not.toBeNull();
  }
});

test('las anclas a las que se llega desde el README siguen ahí', () => {
  const ids = [...readFileSync(join(ROOT, 'README.md'), 'utf8').matchAll(/docs\/(playing|games)\.md#([^)]+)/g)];
  expect(ids.length).toBeGreaterThan(1);
  for (const [, name, id] of ids) expect(page(DOCS.find((d) => d.source === `${name}.md`).out).getElementById(id), id).not.toBeNull();
});

test('los documentos se enlazan bien también en GitHub', () => {
  for (const doc of DOCS) {
    for (const [, url] of source(doc).matchAll(/\]\((?!https?:|#)([^)#]+)/g)) expect(existsSync(join(ROOT, 'docs', url)), `${doc.source}: ${url}`).toBe(true);
  }
});

describe('la tabla de juegos dice «comprobado» justo donde hay datos de esa versión', () => {
  const NAMES = {
    'heart-gold': ['HeartGold', 'HeartGold'],
    'soul-silver': ['SoulSilver', 'SoulSilver'],
    platinum: ['Platinum', 'Platino'],
    diamond: ['Diamond', 'Diamante'],
    pearl: ['Pearl', 'Perla'],
    black: ['Black', 'Negro'],
    white: ['White', 'Blanco'],
    x: ['X', 'X'],
    y: ['Y', 'Y'],
    'omega-ruby': ['Omega Ruby', 'Rubí Omega'],
    'alpha-sapphire': ['Alpha Sapphire', 'Zafiro Alfa'],
    emerald: ['Emerald', 'Esmeralda'],
  };
  const COLUMNS = ['en', 'es', 'other'];
  const engines = join(ROOT, 'packages/engines');
  const versions = readdirSync(engines).flatMap((engine) => {
    const folder = join(engines, engine, 'versions');
    return existsSync(folder)
      ? readdirSync(folder)
          .filter((f) => f.endsWith('.json'))
          .map((f) => JSON.parse(readFileSync(join(folder, f), 'utf8')))
      : [];
  });
  // Un cartucho de 3DS lleva todos los idiomas, y sus datos no dicen ninguno.
  const tested = versions.flatMap(({ gameId, language }) =>
    (language ? [COLUMNS.includes(language) ? language : 'other'] : COLUMNS).map((column) => `${gameId} ${column}`),
  );

  test.each(DOCS.filter((d) => d.id === 'games'))('$source', (doc) => {
    expect(versions.length).toBeGreaterThan(10);
    const rows = [...page(doc.out).querySelector('main table').querySelectorAll('tbody tr')].map((tr) => [...tr.children].map(text));
    const names = Object.entries(NAMES).map(([id, [en, es]]) => [id, `Pokémon ${doc.lang === 'en' ? en : es}`]);
    expect(rows.map((r) => r[0])).toEqual(names.map(([, name]) => name));
    const said = rows.flatMap((row, i) => COLUMNS.filter((_, c) => row[c + 1].startsWith('✅')).map((column) => `${names[i][0]} ${column}`));
    expect(said.sort()).toEqual([...new Set(tested)].sort());
    for (const row of rows) for (const cell of row.slice(1)) expect(cell).toMatch(/^(✅|🟡|❌) \S/);
  });
});
