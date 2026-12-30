import { describe, expect, test } from 'vitest';
import { peerHello } from './hello';
import { parsePeerHello } from './room';
import type { EnginePlugin, FamilyPlugin, FeatureStatus, Plugins, SessionIdentity, SystemPlugin } from './plugin';

const system: SystemPlugin = {
  kind: 'system',
  id: 'sys',
  name: 'Sistema',
  extensions: ['.rom'],
  screens: [],
  memoryMap: [],
  readHeader: async () => null,
};

const family = (id: string, wireVersion?: number, applies = true): FamilyPlugin => ({
  kind: 'family',
  id,
  name: id,
  ...(wireVersion === undefined ? {} : { wireVersion }),
  appliesTo: () => applies,
  activate: () => ({ dispose: () => {} }),
});

const engine: EnginePlugin = {
  kind: 'engine',
  games: [],
  id: 'eng',
  name: 'Motor',
  systemId: 'sys',
  familyId: 'fam-b',
  identify: () => null,
  activate: () => ({ dispose: () => {} }),
};

const rom = { sha1: 'abc', header: { title: 'TITULO', gameCode: 'ABCD' }, systemId: 'sys' };
const withEngine: SessionIdentity = { rom, match: { engineId: 'eng', gameId: 'game', level: 'exact', versionId: 'v-es', label: 'Juego (España)' } };
const withoutEngine: SessionIdentity = { rom, match: null };

const features: FeatureStatus[] = [
  { id: 'panel', name: 'Panel', available: true },
  { id: 'roto', name: 'Roto', available: false, reason: 'falta algo' },
  { id: 'amigos', name: 'Amigos', available: true },
];

const plugins = (families: FamilyPlugin[]): Plugins => ({ systems: [system], families, engines: [engine], features: [] });

describe('peerHello', () => {
  test('con motor: su familia (no la primera que se aplica), su versión, su etiqueta y solo las funcionalidades activas', () => {
    expect(peerHello(withEngine, plugins([family('fam-a', 1), family('fam-b', 7)]), features)).toEqual({
      systemId: 'sys',
      familyId: 'fam-b',
      engineId: 'eng',
      versionId: 'v-es',
      label: 'Juego (España)',
      familyWire: 7,
      features: ['panel', 'amigos'],
    });
  });

  test('sin motor: la primera familia que se aplica a la ROM y el título de la cabecera', () => {
    const hello = peerHello(withoutEngine, plugins([family('no-aplica', 9, false), family('fam-a', 2)]), []);
    expect(hello).toEqual({
      systemId: 'sys',
      familyId: 'fam-a',
      engineId: null,
      versionId: null,
      label: 'TITULO',
      familyWire: 2,
      features: [],
    });
  });

  test('un motor reconocido que no está registrado se trata como sin motor: la primera familia que se aplica', () => {
    const unknownEngine: SessionIdentity = { rom, match: { engineId: 'otro', gameId: 'game', level: 'code', versionId: null, label: 'Otro juego' } };
    expect(peerHello(unknownEngine, plugins([family('fam-a', 2)]), [])).toMatchObject({
      familyId: 'fam-a',
      familyWire: 2,
      engineId: 'otro',
      label: 'Otro juego',
    });
  });

  test('si la familia del motor no está registrada, no hay familia (no se toma otra)', () => {
    expect(peerHello(withEngine, plugins([family('fam-a', 2)]), [])).toMatchObject({ familyId: null, familyWire: null });
  });

  test('una versión con etiqueta vacía se anuncia con el título de la cabecera', () => {
    const emptyLabel: SessionIdentity = { rom, match: { engineId: 'eng', gameId: 'game', level: 'code', versionId: null, label: '' } };
    expect(peerHello(emptyLabel, plugins([]), []).label).toBe('TITULO');
  });

  test('una cabecera con caracteres ocultos se anuncia sin ellos, y el anuncio es válido', () => {
    const odd: SessionIdentity = { rom: { ...rom, header: { title: 'PO\u0000KE\u0085MON\u00AD', gameCode: 'ABCD' } }, match: null };
    const hello = peerHello(odd, plugins([]), []);
    expect(hello.label).toBe('POKEMON');
    expect(parsePeerHello(hello)).toEqual(hello);
  });

  test('una ROM sin título en la cabecera se anuncia con su código de juego', () => {
    const untitled: SessionIdentity = { rom: { ...rom, header: { title: '  ', gameCode: 'ABCD' } }, match: null };
    expect(peerHello(untitled, plugins([]), []).label).toBe('ABCD');
  });

  test('una etiqueta larga se recorta para que el anuncio quepa en la sala', () => {
    const long: SessionIdentity = { rom, match: { engineId: 'eng', gameId: 'game', level: 'exact', versionId: 'v', label: 'é'.repeat(100) } };
    const hello = peerHello(long, plugins([family('fam-b', 1)]), features);
    expect(hello.label).toBe('é'.repeat(80));
    expect(parsePeerHello(hello)).toEqual(hello);
  });

  test('sin familia, o con una familia sin formato de red, no hay versión de formato', () => {
    expect(peerHello(withoutEngine, plugins([]), [])).toMatchObject({ familyId: null, familyWire: null });
    expect(peerHello(withoutEngine, plugins([family('fam-a')]), [])).toMatchObject({ familyId: 'fam-a', familyWire: null });
  });
});
