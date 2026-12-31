import { unavailable } from '@ss-link/core';
import { describe, expect, test } from 'vitest';
import type { GameText, NameKind } from './capabilities';
import { gameNames, type NamesMsg, serveNames } from './names';

describe('gameNames', () => {
  test('sin lista de la ROM, usa las de la app', () => {
    const n = gameNames();
    expect(n.move(33)).toBe('Placaje');
    expect(n.move(235)).toBe('Fotosíntesis');
  });

  test('en francés, los de la app también lo están, y los de la ROM siguen mandando', () => {
    const n = gameNames({ moves: ['', 'Écras’Face'] }, 'fr');
    expect([n.move(1), n.move(33), n.ability(65), n.item(234), n.item(571, 5)]).toEqual(['Écras’Face', 'Charge', 'Engrais', 'Restes', 'Jolie Plume']);
    expect(n.move(999)).toBe('#999');
  });

  test('con lista de la ROM, usa el nombre de la ROM', () => {
    const moves = Array.from({ length: 300 }, () => '');
    moves[235] = 'Síntesis';
    expect(gameNames({ moves }).move(235)).toBe('Síntesis');
  });

  test('un nombre vacío o fuera de la lista cae al de la app', () => {
    const moves = ['', ''];
    const n = gameNames({ moves });
    expect(n.move(1)).toBe(gameNames().move(1));
    expect(n.move(33)).toBe('Placaje');
  });

  test('un número desconocido en los dos sitios es #número', () => {
    expect(gameNames({ moves: [], abilities: [] }).move(999)).toBe('#999');
    expect(gameNames().ability(999)).toBe('#999');
  });

  test('el objeto 0 y los desconocidos son null', () => {
    expect(gameNames().item(0)).toBeNull();
    expect(gameNames().item(99999)).toBeNull();
  });

  test('el texto 0 de la ROM no se usa como nombre', () => {
    const n = gameNames({ moves: ['-----'], abilities: ['-----'], items: ['-----'] });
    expect(n.move(0)).toBe('#0');
    expect(n.ability(0)).toBe('#0');
    expect(n.item(0)).toBeNull();
  });

  test('los objetos de la ROM mandan sobre los de la app', () => {
    const items = ['', 'Master Ball'];
    expect(gameNames({ items }).item(1)).toBe('Master Ball');
  });

  // 137 es una carta en la 4.ª generación y otra en la 5.ª: la lista de la ROM propia puede ser de cualquiera de las dos.
  test('el objeto de un Pokémon de la 5.ª generación, con su nombre en ella aunque la ROM le dé otro', () => {
    const items = Array.from({ length: 537 }, (_, i) => `ROM ${i}`);
    const n = gameNames({ items });
    expect(n.item(137)).toBe('ROM 137');
    expect(n.item(137, 5)).toBe('Carta Inicial');
    expect(n.item(234, 5)).toBe('ROM 234');
    expect(n.item(571, 5)).toBe('Pluma Bella');
    expect(n.item(571)).toBeNull();
    expect(n.item(116, 5)).toBe('HidroROM'); // en la 4.ª no se usa, y la ROM lo llena con un relleno
  });

  test('con una ROM de la 5.ª, los suyos mandan, y el de un Pokémon de la 4.ª sale con su nombre en ella', () => {
    const items = Array.from({ length: 627 }, (_, i) => `ROM ${i}`);
    const n = gameNames({ items, generation: 5 });
    expect(n.item(137, 5)).toBe('ROM 137');
    expect(n.item(137, 4)).toBe(gameNames().item(137, 4));
    expect(n.item(234, 4)).toBe('ROM 234');
    expect(n.item(116, 4)).toBeNull(); // en la 4.ª no es nada
    expect(n.item(571, 5)).toBe('ROM 571');
  });

  test('sin decir de qué generación es, un objeto es del juego de la ROM', () => {
    expect(gameNames({ generation: 5 }).item(137)).toBe('Carta Inicial');
    expect(gameNames().item(137)).toBe(gameNames().item(137, 4));
  });
});

describe('serveNames', () => {
  const run = async (text: Parameters<typeof serveNames>[0]) => {
    const posted: NamesMsg[] = [];
    await serveNames(text, (m) => void posted.push(m));
    return posted;
  };

  test('contesta las tres listas', async () => {
    const text: GameText = { names: async (k: NameKind) => [k] };
    expect(await run(text)).toEqual([{ t: 'names', moves: ['move'], abilities: ['ability'], items: ['item'] }]);
  });

  test('dice de qué generación es la ROM si no es de la 4.ª', async () => {
    const names = async () => null;
    expect(await run({ names, generation: 5 })).toEqual([{ t: 'names', moves: null, abilities: null, items: null, generation: 5 }]);
  });

  test('lo que rechaza o da null va como null', async () => {
    const text: GameText = {
      names: (k) => (k === 'move' ? Promise.reject(new Error('x')) : k === 'ability' ? Promise.resolve(null) : Promise.resolve(['a'])),
    };
    expect(await run(text)).toEqual([{ t: 'names', moves: null, abilities: null, items: ['a'] }]);
  });

  test('si names lanza de forma síncrona, también contesta null', async () => {
    const text = {
      names: () => {
        throw new Error('x');
      },
    } as unknown as GameText;
    expect(await run(text)).toEqual([{ t: 'names', moves: null, abilities: null, items: null }]);
  });

  test('sin el juego, las tres son null', async () => {
    expect(await run(unavailable('no hay'))).toEqual([{ t: 'names', moves: null, abilities: null, items: null }]);
  });
});
