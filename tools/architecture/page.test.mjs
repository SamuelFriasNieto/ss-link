import { fileURLToPath } from 'node:url';
import { expect, test } from 'vitest';
import { readGraph } from './graph.mjs';
import { readNotes } from './notes.mjs';
import { buildPage } from './page.mjs';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const graph = await readGraph(ROOT);
const notes = readNotes();
const made = { date: '2026-12-30', commit: 'abc1234', dirty: false };
const html = buildPage({ made, graph, notes });
/** El trozo de la página que va del elemento con ese id al siguiente cierre de `tag`. */
const part = (id, tag) => html.slice(html.indexOf(`id="${id}"`)).split(`</${tag}>`)[0];
const short = (name) => name.replace('@ss-link/', '');

test('no pide nada a internet', () => {
  expect(html).not.toMatch(/(?:src|href|action)\s*=\s*["']?(?:https?:)?\/\//i);
  expect(html).not.toMatch(/@import|url\(\s*['"]?(?:https?:)?\/\/|\bfetch\(|\bimport\(/);
  expect(html).not.toMatch(/<link\b/);
});

test('la tabla dice lo mismo que el mapa: todas las dependencias, paquete a paquete', () => {
  for (const { name } of graph.packages) {
    const row = part(`fila-${short(name)}`, 'tr');
    for (const d of graph.dependencies.filter((d) => d.from === name)) expect(row, name).toContain(`href="#pieza-${short(d.to)}"`);
    for (const d of graph.dependencies.filter((d) => d.to === name)) expect(row, name).toContain(`href="#pieza-${short(d.from)}"`);
  }
});

test('y todas las capacidades y puertos, con quien los da y quien los usa', () => {
  for (const { id } of graph.keys) {
    const row = part(`fila-${id}`, 'tr');
    for (const p of graph.packages.filter((p) => [...p.gives, ...p.reads, ...p.implements].includes(id)))
      expect(row, id).toContain(`href="#pieza-${short(p.name)}"`);
  }
});

test('cada pieza tiene su ficha, con sus notas, y ningún enlace lleva a un sitio que no existe', () => {
  const body = html.replace(/<script[\s\S]*?<\/script>/g, '');
  const ids = [...body.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]);
  expect(ids.filter((id, i) => ids.indexOf(id) !== i)).toEqual([]);
  for (const [, to] of body.matchAll(/href="#([^"]*)"/g)) expect(ids).toContain(to);
  for (const n of [...notes.performance, ...notes.debt]) for (const p of n.packages) expect(part(`pieza-${short(p)}`, 'article'), p).toContain(n.what);
});

test('lo que viene del código no se cuela como HTML ni cierra el bloque de datos', () => {
  const evil = {
    ...graph,
    packages: graph.packages.map((p) => ({ ...p, description: '</script><img src=x>' })),
    plugins: graph.plugins.map((p) => ({ ...p, name: '</script><b>' })),
  };
  const page = buildPage({ made, graph: evil, notes });
  expect(page).not.toContain('<img src=x>');
  expect(page.match(/<\/script>/g)).toHaveLength(html.match(/<\/script>/g).length);
});

test('dice de qué commit sale, y avisa de lo que no se ha sabido leer', () => {
  expect(html).toContain('abc1234');
  expect(html).not.toContain('No se ha sabido leer');
  expect(buildPage({ made, graph: { ...graph, warnings: ['algo raro'] }, notes })).toContain('algo raro');
});
