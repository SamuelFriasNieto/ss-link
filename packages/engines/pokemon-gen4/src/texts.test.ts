// Lo que escribe el motor sale en el idioma de la sesión (ADR 0075).
import { CapabilityRegistry, type CoreEvents, EventBus, isUnavailable, type Key, type Locale, PortRegistry } from '@ss-link/core';
import { DUO_BATTLE, PARTY, POKEDEX, POSITION, REMATCH, REPEL, STORY } from '@ss-link/family-pokemon';
import { expect, test } from 'vitest';
import { gen4Engine } from './index';
import { dataFor } from './game';
import { storyTables } from './story/tables';
import { texts } from './texts';

function activate(locale: Locale) {
  const capabilities = new CapabilityRegistry(locale);
  const rom = { sha1: '0', header: { title: 'T', gameCode: 'IPGS' }, systemId: 'nds' };
  const match = gen4Engine.identify(rom)!;
  gen4Engine.activate({ rom, match, locale, capabilities, ports: new PortRegistry(), events: new EventBus<CoreEvents>(), memory: () => null }, match);
  return capabilities;
}
const reason = (x: unknown) => (isUnavailable(x) ? x.reason : null);

test('los motivos salen en el idioma de la sesión', () => {
  const [es, en] = [activate('es'), activate('en')];
  for (const key of [REPEL, REMATCH, DUO_BATTLE] as Key<unknown>[]) {
    const [spanish, english] = [reason(es.get(key)) ?? '', reason(en.get(key)) ?? ''];
    expect([spanish, english], key.id).not.toContain('');
    expect(english, key.id).not.toBe(spanish);
  }
  const read = (c: CapabilityRegistry) => {
    const [party, position, dex] = [c.get(PARTY), c.get(POSITION), c.get(POKEDEX)];
    if (isUnavailable(party) || isUnavailable(position) || isUnavailable(dex)) throw new Error('tienen que estar');
    const story = c.get(STORY);
    return [isUnavailable(story) ? null : reason(story.run()), reason(party.read()), reason(position.read()), reason(dex.caught())];
  };
  expect(read(es)).toEqual([
    'En esta versión del juego no se puede escribir en la partida',
    'No hay memoria del juego',
    'No hay memoria del juego',
    'No se encuentra la Pokédex en la partida',
  ]);
  expect(read(en)).toEqual([texts.en.cannotWriteSave, texts.en.noMemory, texts.en.noMemory, texts.en.noDex]);
});

test.each([
  ['soul-silver', 'gym-falkner', 'Falkner', 'Zephyr Badge', 'TM51'],
  ['platinum', 'gym-roark', 'Roark', 'Coal Badge', 'TM76'],
  ['diamond', 'gym-roark', 'Roark', 'Coal Badge', 'TM76'],
] as const)('los jefes de %s, en inglés; lo demás de ellos no cambia', (game, key, name, badge, tm) => {
  const [es, en] = [storyTables(dataFor(game), texts.es)!, storyTables(dataFor(game), texts.en)!];
  expect(en.bosses.find((b) => b.key === key)).toMatchObject({ name, badge: { name: badge }, tm: { name: tm } });
  const withoutNames = (x: unknown) => JSON.stringify(x, (k, v) => (k === 'name' || k === 'place' ? undefined : v));
  expect(withoutNames(en.bosses)).toBe(withoutNames(es.bosses));
});

test.each([
  ['soul-silver', 'gym-falkner', 'Albert', 'Badge Zéphyr', 'CT51'],
  ['platinum', 'gym-roark', 'Pierrick', 'Badge Charbon', 'CT76'],
] as const)('los jefes de %s, en francés', (game, key, name, badge, tm) => {
  expect(storyTables(dataFor(game), texts.fr)!.bosses.find((b) => b.key === key)).toMatchObject({ name, badge: { name: badge }, tm: { name: tm } });
});
