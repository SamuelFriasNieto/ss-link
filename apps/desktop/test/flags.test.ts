import { expect, test } from 'vitest';
import { FLAGS, flagsFor } from '../src/flags';
import { pluginsFor, romExtensions } from '../src/plugins';
import { texts } from '../src/texts';

test('en desarrollo está todo encendido; en la versión publicada, lo que diga la lista', () => {
  expect(Object.values(flagsFor({ release: false })).every((on) => on)).toBe(true);
  expect(flagsFor({ release: true })).toEqual(FLAGS);
});

const games = (gen3: boolean) => pluginsFor({ gen3 }).engines.flatMap((e) => e.games.map((g) => g.id));

test('sin gen3 no hay Pokémon Esmeralda ni Game Boy Advance, y lo demás sigue', () => {
  expect(games(true)).toContain('emerald');
  expect(games(false)).toEqual(games(true).filter((id) => id !== 'emerald'));
  expect(romExtensions(pluginsFor({ gen3: false }))).toEqual(['nds', '3ds', 'cci']);
});

test('el selector de archivos nombra solo las consolas que están', () => {
  const names = (gen3: boolean) => pluginsFor({ gen3 }).systems.map((s) => s.name);
  expect(texts.es.library.rom(names(true))).toBe('ROM de Nintendo DS, Nintendo 3DS o Game Boy Advance');
  expect(texts.es.library.rom(names(false))).toBe('ROM de Nintendo DS o Nintendo 3DS');
  expect(texts.en.library.rom(names(false))).toBe('Nintendo DS or Nintendo 3DS ROM');
  expect(texts['pt-BR'].library.rom(names(false))).toBe('ROM de Nintendo DS ou Nintendo 3DS');
  expect(texts.fr.library.rom(names(false))).toBe('ROM Nintendo DS ou Nintendo 3DS');
});
