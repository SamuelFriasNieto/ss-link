import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, test } from 'vitest';
import { loadResources } from './recursos.mjs';

const dirs = [];
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

/** Carpeta de recursos con `files` creados y `recursos.json` con `data`. */
function resources(data, files = []) {
  const d = mkdtempSync(join(tmpdir(), 'sslink-recursos-'));
  dirs.push(d);
  for (const f of files) {
    mkdirSync(join(d, f, '..'), { recursive: true });
    writeFileSync(join(d, f), 'x');
  }
  if (data !== undefined) writeFileSync(join(d, 'recursos.json'), typeof data === 'string' ? data : JSON.stringify(data));
  return d;
}

const valid = {
  roms: [{ id: 'soul-silver-es', ruta: 'roms/soul-silver-es.nds' }],
  partidas: [{ id: 'totodile-segundo', rom: 'soul-silver-es', ruta: 'partidas/totodile.sav', describe: 'Totodile en el 2.º hueco' }],
};

describe('loadResources: recursos.json y que todo exista', () => {
  test('válido: sin errores y con las rutas absolutas', () => {
    const d = resources(valid, ['roms/soul-silver-es.nds', 'partidas/totodile.sav']);
    const r = loadResources(d);
    expect(r.errors).toEqual([]);
    expect(r.roms[0].path).toBe(join(d, 'roms/soul-silver-es.nds'));
    expect(r.partidas[0].path).toBe(join(d, 'partidas/totodile.sav'));
  });

  test('sin recursos.json o con un JSON roto', () => {
    expect(loadResources(resources(undefined)).errors[0]).toMatch(/recursos\.json/);
    expect(loadResources(resources('{ roto')).errors[0]).toMatch(/recursos\.json/);
  });

  test('sin las listas roms y partidas', () => {
    expect(loadResources(resources({})).errors.join('\n')).toMatch(/roms[\s\S]*partidas/);
  });

  test('un archivo que falta', () => {
    const d = resources(valid, ['roms/soul-silver-es.nds']);
    expect(loadResources(d).errors).toEqual([expect.stringMatching(/totodile-segundo.*partidas\/totodile\.sav/)]);
  });

  test('ids repetidos y una partida de una ROM que no existe', () => {
    const data = {
      roms: [valid.roms[0], { ...valid.roms[0] }],
      partidas: [{ ...valid.partidas[0], rom: 'heart-gold-es' }],
    };
    const errors = loadResources(resources(data, ['roms/soul-silver-es.nds', 'partidas/totodile.sav'])).errors.join('\n');
    expect(errors).toMatch(/soul-silver-es.*repetid/);
    expect(errors).toMatch(/heart-gold-es/);
  });

  test('una entrada sin id o sin ruta', () => {
    const errors = loadResources(resources({ roms: [{ id: 'a' }], partidas: [{ ruta: 'p.sav', rom: 'a' }] }, ['p.sav'])).errors.join('\n');
    expect(errors).toMatch(/ruta/);
    expect(errors).toMatch(/id/);
  });
});
