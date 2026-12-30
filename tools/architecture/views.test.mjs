import { describe, expect, test } from 'vitest';
import { layers } from './graph.mjs';
import { keysView, packagesView, views } from './views.mjs';

const pkg = (name, kind, more = {}) => ({
  name: `@ss-link/${name}`,
  dir: `x/${name}`,
  kind,
  description: '',
  files: 1,
  lines: 1,
  testFiles: 0,
  gives: [],
  reads: [],
  implements: [],
  ...more,
});
const dep = (from, to, files = 1) => ({ from: `@ss-link/${from}`, to: `@ss-link/${to}`, files, testFiles: 1 });
const key = (id, type) => ({ id, constant: id.toUpperCase(), type, package: '@ss-link/core', description: null });
const graph = {
  layers: layers(),
  packages: [
    pkg('app', 'app', { gives: ['port'] }),
    pkg('panel', 'feature', { reads: ['port', 'party', 'story'] }),
    pkg('gen4', 'engine', { gives: ['party'], reads: ['port'] }),
    pkg('disk', 'adapter', { implements: ['port'] }),
    pkg('nds', 'system'),
    pkg('core', 'core'),
  ],
  dependencies: [
    dep('app', 'panel'),
    dep('app', 'gen4'),
    dep('app', 'core'),
    dep('gen4', 'nds'),
    dep('gen4', 'core'),
    dep('nds', 'core'),
    dep('panel', 'core', 0),
  ],
  keys: [key('party', 'capability'), key('port', 'port'), key('story', 'capability')],
  plugins: [{ id: 'panel', kind: 'feature', name: 'Mi panel', package: '@ss-link/panel', requires: ['party'], requiresPorts: ['port'] }],
  contracts: [],
  warnings: [],
};
const edge = (view, from, to) => view.edges.find((e) => e.from === from && e.to === to);
const heights = (view) => Object.fromEntries(view.plates.flatMap((p) => p.nodes.map((n) => [n.id, p.y])));

describe('la vista de los paquetes', () => {
  const view = packagesView(graph);

  test('cada paquete una vez, en el piso de su capa, y lo que usa siempre queda debajo', () => {
    expect(view.plates.flatMap((p) => p.nodes)).toHaveLength(graph.packages.length);
    const y = heights(view);
    for (const e of view.edges) expect(y[e.from], `${e.from} → ${e.to}`).toBeGreaterThan(y[e.to]);
  });

  test('un plugin sale con su nombre, y lo demás con el de su carpeta', () => {
    const labels = Object.fromEntries(view.plates.flatMap((p) => p.nodes.map((n) => [n.id, n.label])));
    expect(labels).toMatchObject({ 'pieza-panel': 'Mi panel', 'pieza-gen4': 'gen4' });
  });

  test('están todas las dependencias; las que se deducen de otras van marcadas', () => {
    expect(edge(view, 'pieza-app', 'pieza-gen4').implied).toBe(false);
    expect(edge(view, 'pieza-app', 'pieza-core').implied).toBe(true);
    expect(edge(view, 'pieza-gen4', 'pieza-core').implied).toBe(true);
    expect(edge(view, 'pieza-nds', 'pieza-core').implied).toBe(false);
  });

  test('lo que solo usan los tests, o se declara sin usar, no es un cable', () => {
    expect(edge(view, 'pieza-panel', 'pieza-core')).toBeUndefined();
  });
});

describe('la vista de capacidades y puertos', () => {
  const view = keysView(graph);

  test('arriba quien las usa, en medio las claves y abajo quien las da', () => {
    const y = heights(view);
    for (const id of ['clave-party', 'clave-port', 'clave-story']) {
      expect(y['pieza-panel']).toBeGreaterThan(y[id]);
      expect(y[id]).toBeGreaterThan(y['pieza-gen4']);
      expect(y[id]).toBeGreaterThan(y['pieza-disk']);
    }
    expect(y['pieza-app']).toBe(y['pieza-panel']);
  });

  test('una app se queda arriba aunque ponga en práctica un puerto: lo que más hace es usarlas', () => {
    const y = heights(keysView({ ...graph, packages: graph.packages.map((p) => (p.kind === 'app' ? { ...p, implements: ['port'] } : p)) }));
    expect(y['pieza-app']).toBe(y['pieza-panel']);
  });

  test('se distingue lo que necesita, lo que usa si está, lo que da y lo que pone en práctica', () => {
    const kinds = Object.fromEntries(view.edges.map((e) => [`${e.from} ${e.to}`, e.type]));
    expect(kinds).toEqual({
      'pieza-app clave-port': 'gives',
      'pieza-panel clave-party': 'needs',
      'pieza-panel clave-port': 'needs',
      'pieza-panel clave-story': 'reads',
      'pieza-gen4 clave-party': 'gives',
      'pieza-gen4 clave-port': 'reads',
      'pieza-disk clave-port': 'implements',
    });
  });

  test('un paquete que no toca ninguna clave no sale', () => {
    expect(heights(view)).not.toHaveProperty('pieza-nds');
  });
});

test('nada se pisa: ni las piezas de una placa ni las placas de un piso', () => {
  const many = { ...graph, packages: [...graph.packages, ...Array.from({ length: 23 }, (_, i) => pkg(`f${i}`, 'feature', { reads: ['party'] }))] };
  for (const view of views(many)) {
    const boxes = [...view.plates.map((p) => ({ ...p, group: p.y })), ...view.plates.flatMap((p) => p.nodes.map((n) => ({ ...n, group: p.name })))];
    for (const [i, a] of boxes.entries()) {
      for (const b of boxes.slice(i + 1).filter((b) => b.group === a.group)) {
        expect(Math.abs(a.x - b.x) >= (a.w + b.w) / 2 || Math.abs(a.z - b.z) >= (a.d + b.d) / 2, `${a.name ?? a.id} y ${b.name ?? b.id}`).toBe(true);
      }
    }
    for (const p of view.plates) for (const n of p.nodes) expect(Math.abs(n.x - p.x) + n.w / 2).toBeLessThan(p.w / 2);
  }
});
