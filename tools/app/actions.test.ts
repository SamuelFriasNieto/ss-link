import { describe, expect, test } from 'vitest';
import { parseDo, parseOpen } from './actions';

describe('parseDo', () => {
  test('sin decir a quién, a la primera copia', () => {
    expect(parseDo(['--', 'wait:60'])).toEqual({ players: ['A'], actions: [{ wait: 60 }] });
    expect(parseDo(['b', 'wait:60']).players).toEqual(['B']);
    expect(parseDo(['ab', 'wait:60']).players).toEqual(['A', 'B']);
  });

  test('jugar: lo mismo que en un plan de headless', () => {
    expect(parseDo(['press:A', 'press:B+LEFT/30/5', 'touch:128,96', 'until:map', 'until:battle/LEFT,RIGHT/5000', 'shot:fin']).actions).toEqual([
      { press: ['A'], frames: 6, after: 20 },
      { press: ['B', 'LEFT'], frames: 30, after: 5 },
      { touch: [128, 96], frames: 6, after: 20 },
      { until: { kind: 'map' }, keys: [], frames: 6, after: 20, max: 3600 },
      { until: { kind: 'battle' }, keys: [['LEFT'], ['RIGHT']], frames: 24, after: 20, max: 5000 },
      { shot: 'fin' },
    ]);
  });

  test('la táctil es la de la consola abierta', () => {
    expect(parseDo(['b', 'touch:300,200'], (p) => (p === 'B' ? [320, 240] : undefined)).actions).toMatchObject([{ touch: [300, 200] }]);
    expect(() => parseDo(['touch:320,0'], () => [320, 240])).toThrow(/320/);
  });

  test('la ventana: el texto puede llevar de todo', () => {
    expect(parseDo(['click:Sí: a/b, ya', 'text', 'js:document.title']).actions).toEqual([{ click: 'Sí: a/b, ya' }, { text: true }, { js: 'document.title' }]);
  });

  test('sin acciones, solo dice cómo está', () => {
    expect(parseDo([])).toEqual({ players: ['A'], actions: [] });
  });

  test('lo mal escrito se dice antes de tocar el juego', () => {
    for (const bad of ['pres:A', 'press:TURBO', 'press:A/x', 'touch:300,0', 'until:mapa', 'click:', 'js:', 'shot:../x', 'A'])
      expect(() => parseDo(['wait:1', bad]), bad).toThrow(bad);
  });
});

describe('parseOpen', () => {
  test('lo mínimo', () => {
    expect(parseOpen(['--rom=j.nds', '--sav=p.sav'], 'C:/x')).toMatchObject({ speed: 5, two: false, enter: true });
  });

  test('con dos copias, la segunda juega a lo mismo si no se dice otra cosa', () => {
    const o = parseOpen(['--rom=j.nds', '--sav=p.sav', '--two'], 'C:/x');
    expect([o.romB, o.savB]).toEqual([o.rom, o.sav]);
    const other = parseOpen(['--rom=j.nds', '--sav=p.sav', '--rom-b=k.nds', '--sav-b=q.sav'], 'C:/x');
    expect(other.two).toBe(true);
    expect(other.romB).toMatch(/k\.nds$/);
  });

  test('la partida de un juego no vale para otro', () => {
    expect(() => parseOpen(['--rom=j.nds', '--sav=p.sav', '--rom-b=k.nds'], 'C:/x')).toThrow(/--sav-b/);
  });

  test('sin partida hay que decir que es a propósito', () => {
    expect(() => parseOpen(['--rom=j.nds'], 'C:/x')).toThrow(/--sav/);
    expect(() => parseOpen(['--sav=p.sav'], 'C:/x')).toThrow(/--rom/);
    expect(() => parseOpen(['--rom=j.nds', '--sav=p.sav', '--new'], 'C:/x')).toThrow(/--new/);
    expect(() => parseOpen(['--rom=j.nds', '--sav=p.sav', '--speed=9'], 'C:/x')).toThrow(/speed/);
    expect(() => parseOpen(['--rom=j.nds', '--sav=p.sav', '--otra'], 'C:/x')).toThrow(/otra/);
  });
});
